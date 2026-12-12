import { isMap, isScalar, isSeq, type Node as YamlNode, type YAMLSeq } from "yaml";

import { MAXIMUM_GLOSSARY_BYTES } from "../constants";
import type { Term } from "./glossary-types";
import { GlossaryError } from "./glossary-error";
import { resolveSelectedIndex } from "./entry-identity";
import { compareTermNames } from "./term-name-order";
import { parseValidatedGlossarySource } from "./validated-glossary-source";

export type GlossaryChange =
  | Readonly<{ term: Term; type: "add" }>
  | Readonly<{ original: Term; term: Term; type: "edit" }>
  | Readonly<{ original: Term; type: "delete" }>;

const normalizeTerm = (term: Term): Term => {
  const normalizedTerm = { definition: term.definition, term: term.term.trim() };
  if (normalizedTerm.term.length === 0 || normalizedTerm.definition.trim().length === 0) {
    throw new GlossaryError("invalid-schema", "Term and definition must contain non-whitespace text.");
  }
  return normalizedTerm;
};

const sortTermsSequence = (sequence: YAMLSeq<YamlNode>, terms: readonly Term[]): void => {
  sequence.items = sequence.items
    .map((node, index) => ({ name: terms[index].term, node }))
    .sort((left, right) => compareTermNames(left.name, right.name))
    .map(({ node }) => node);
};

const countInterstitialBlankLines = (source: string): number => {
  const lines = source.split(/\r\n|\r|\n/);
  return lines.slice(0, -1).filter((line) => /^[\t ]*$/.test(line)).length;
};

const countEmbeddedCommentBlankLines = (commentBefore: string): number =>
  countInterstitialBlankLines(commentBefore) + (/(?:\r\n|\r|\n)[\t ]*$/.test(commentBefore) ? 1 : 0);

type AdjacentEntry = Readonly<{ entry: YamlNode; index: number; previous: YamlNode }>;

const adjacentEntries = (sequence: YAMLSeq<YamlNode>): readonly AdjacentEntry[] =>
  sequence.items.slice(1).map((entry, offset) => ({ entry, index: offset + 1, previous: sequence.items[offset] }));

const getGapInsertionOffset = (interstitial: string, previousEnd: number): number => {
  const firstLineBreak = interstitial.match(/\r\n|\r|\n/);
  return typeof firstLineBreak?.index === "number"
    ? previousEnd + firstLineBreak.index + firstLineBreak[0].length
    : previousEnd;
};

type SourceEdit = Readonly<{ end: number; start: number; text: string }>;
type EntryGap = Readonly<{
  embeddedCommentBlankLines: number;
  externalBlankLines: number;
}>;

const applySourceEdits = (source: string, edits: readonly SourceEdit[]): string => {
  const sortedEdits = [...edits].sort((left, right) => left.start - right.start);
  const keptSegmentStarts = [0, ...sortedEdits.map(({ end }) => end)];
  return [
    ...sortedEdits.map((edit, index) => `${source.slice(keptSegmentStarts[index], edit.start)}${edit.text}`),
    source.slice(keptSegmentStarts[sortedEdits.length]),
  ].join("");
};

const EMPTY_ENTRY_GAP: EntryGap = {
  embeddedCommentBlankLines: 0,
  externalBlankLines: 0,
};

const measureEntryGap = (source: string, sequence: YAMLSeq<YamlNode>, index: number): EntryGap | undefined => {
  const previous = sequence.items[index - 1];
  const entry = sequence.items[index];
  const previousEnd = previous?.range?.[2];
  const entryStart = entry?.range?.[0];
  if (!previous || !entry || typeof previousEnd !== "number" || typeof entryStart !== "number") {
    return;
  }

  const interstitial = source.slice(previousEnd, entryStart);
  const interstitialLines = interstitial.split(/\r\n|\r|\n/).slice(0, -1);
  const firstAttachedCommentIndex = interstitialLines.findIndex((line) => /^[\t ]*#/.test(line));
  const hasAttachedCommentMarker = firstAttachedCommentIndex !== -1;
  const totalBlankLines = countInterstitialBlankLines(interstitial);
  const externalBlankLines = hasAttachedCommentMarker
    ? interstitialLines.slice(0, firstAttachedCommentIndex).filter((line) => /^[\t ]*$/.test(line)).length
    : totalBlankLines;
  return {
    embeddedCommentBlankLines: totalBlankLines - externalBlankLines,
    externalBlankLines,
  };
};

const captureEntryGaps = (source: string, sequence: YAMLSeq<YamlNode>): Map<object, EntryGap> =>
  new Map(
    adjacentEntries(sequence).flatMap(({ entry, index }) => {
      const gap = measureEntryGap(source, sequence, index);
      return gap ? [[entry, gap] as const] : [];
    }),
  );

const separateTerms = (
  sequence: YAMLSeq<YamlNode>,
  originalEntryGaps: ReadonlyMap<object, EntryGap>,
): readonly EntryGap[] => {
  const firstEntry = sequence.items[0];
  const firstEntryGap = firstEntry && originalEntryGaps.get(firstEntry);
  const displacedFirstExternalGap = firstEntryGap?.externalBlankLines ?? 0;
  if (firstEntry && firstEntryGap) {
    firstEntry.spaceBefore = false;
  }
  return sequence.items.slice(1).map((entry, index) => {
    const originalGap = originalEntryGaps.get(entry) ?? {
      ...EMPTY_ENTRY_GAP,
      embeddedCommentBlankLines: countEmbeddedCommentBlankLines(entry.commentBefore ?? ""),
    };
    const preservedExternalGap = Math.max(originalGap.externalBlankLines, index === 0 ? displacedFirstExternalGap : 0);
    const requiredExternalGap =
      preservedExternalGap === 0 && originalGap.embeddedCommentBlankLines === 0 ? 1 : preservedExternalGap;
    entry.spaceBefore = requiredExternalGap > 0;
    return {
      embeddedCommentBlankLines: originalGap.embeddedCommentBlankLines,
      externalBlankLines: requiredExternalGap,
    };
  });
};

const restoreLargerEntryGaps = (source: string, requiredEntryGaps: readonly EntryGap[]): string => {
  if (requiredEntryGaps.every(({ externalBlankLines }) => externalBlankLines <= 1)) {
    return source;
  }
  const { document } = parseValidatedGlossarySource(source);
  const sequence = document.get("terms", true);
  if (!isSeq<YamlNode>(sequence)) {
    throw new GlossaryError("invalid-schema", "The glossary terms field must be a sequence.");
  }
  const gapInsertions = adjacentEntries(sequence).flatMap(({ entry, index, previous }): SourceEdit[] => {
    const previousEnd = previous.range?.[2];
    const entryStart = entry.range?.[0];
    if (typeof previousEnd !== "number" || typeof entryStart !== "number") {
      return [];
    }
    const actualExternalBlankLines = measureEntryGap(source, sequence, index)?.externalBlankLines ?? 0;
    const missingGapCount = requiredEntryGaps[index - 1].externalBlankLines - actualExternalBlankLines;
    const offset = getGapInsertionOffset(source.slice(previousEnd, entryStart), previousEnd);
    return missingGapCount > 0 ? [{ end: offset, start: offset, text: "\n".repeat(missingGapCount) }] : [];
  });
  return applySourceEdits(source, gapInsertions);
};

const transferDeletedEntryExternalGap = (
  sequence: YAMLSeq<YamlNode>,
  index: number,
  originalEntryGaps: Map<object, EntryGap>,
): void => {
  const removedEntry = sequence.items[index];
  const followingEntry = sequence.items[index + 1];
  if (index > 0 && removedEntry && followingEntry) {
    const removedGap = originalEntryGaps.get(removedEntry) ?? EMPTY_ENTRY_GAP;
    const followingGap = originalEntryGaps.get(followingEntry) ?? EMPTY_ENTRY_GAP;
    originalEntryGaps.set(followingEntry, {
      embeddedCommentBlankLines: followingGap.embeddedCommentBlankLines,
      externalBlankLines: Math.max(removedGap.externalBlankLines, followingGap.externalBlankLines),
    });
  }
};

const applyExistingEntryChange = (
  source: string,
  terms: readonly Term[],
  sequence: YAMLSeq<YamlNode>,
  change: Exclude<GlossaryChange, Readonly<{ term: Term; type: "add" }>>,
  originalEntryGaps: Map<object, EntryGap>,
): boolean => {
  const index = resolveSelectedIndex(source, terms, change.original);
  if (
    index === -1 ||
    terms[index].term !== change.original.term ||
    terms[index].definition !== change.original.definition
  ) {
    throw new GlossaryError(
      "stale-term",
      "The selected term changed or was removed. Reload the glossary and try again.",
    );
  }
  if (change.type === "delete") {
    transferDeletedEntryExternalGap(sequence, index, originalEntryGaps);
    sequence.delete(index);
    return true;
  }

  const entry = sequence.items[index];
  const normalizedTerm = normalizeTerm(change.term);
  if (normalizedTerm.term === terms[index].term && normalizedTerm.definition === terms[index].definition) {
    return false;
  }
  if (!isMap(entry)) {
    throw new GlossaryError("invalid-schema", "The selected term must have string fields.");
  }
  const termScalar = entry.get("term", true);
  const definitionScalar = entry.get("definition", true);
  if (!isScalar(termScalar) || !isScalar(definitionScalar)) {
    throw new GlossaryError("invalid-schema", "The selected term must have string fields.");
  }
  termScalar.value = normalizedTerm.term;
  definitionScalar.value = normalizedTerm.definition;
  return true;
};

export const applyGlossaryChange = (source: string, change: GlossaryChange): string => {
  const { document, terms } = parseValidatedGlossarySource(source);
  const sequence = document.get("terms", true);
  if (!isSeq<YamlNode>(sequence)) {
    throw new GlossaryError("invalid-schema", "The glossary terms field must be a sequence.");
  }
  const originalEntryGaps = captureEntryGaps(source, sequence);

  if (change.type === "add") {
    const term = normalizeTerm(change.term);
    if (sequence.items.length === 0) {
      sequence.flow = false;
    }
    document.addIn(["terms"], document.createNode(term));
    sortTermsSequence(sequence, [...terms, term]);
  } else {
    const changed = applyExistingEntryChange(source, terms, sequence, change, originalEntryGaps);
    if (!changed) {
      return source;
    }
  }

  const requiredEntryGaps = separateTerms(sequence, originalEntryGaps);
  const serializedSource = restoreLargerEntryGaps(document.toString(), requiredEntryGaps);
  const nextSource = `${source.startsWith("\uFEFF") ? "\uFEFF" : ""}${serializedSource}`;
  if (Buffer.byteLength(nextSource, "utf8") > MAXIMUM_GLOSSARY_BYTES) {
    throw new GlossaryError("too-large", "The glossary file is larger than 5 MiB.");
  }
  parseValidatedGlossarySource(nextSource);
  return nextSource;
};
