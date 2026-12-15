import { createHash } from "node:crypto";

import "./glossary";
import { areNormalizedTermsEquivalent, normalizeTermName } from "./term-matching";
import type { Term } from "./glossary-types";

type EntryIdentity = Readonly<{
  id: string;
  index: number;
  normalizedTerm: string;
  source: string;
  equivalentCount: number;
  identicalCount: number;
}>;

const identities = new WeakMap<Term, EntryIdentity>();
const collator = new Intl.Collator("und", { sensitivity: "accent", usage: "search" });

type OrderedEntry = Readonly<{ entry: Term; index: number; normalizedTerm: string }>;

const groupEquivalentEntries = (ordered: readonly OrderedEntry[]): OrderedEntry[][] =>
  ordered.reduce<OrderedEntry[][]>((groups, item) => {
    const currentGroup = groups.at(-1);
    if (currentGroup && areNormalizedTermsEquivalent(currentGroup[0].normalizedTerm, item.normalizedTerm)) {
      currentGroup.push(item);
    } else {
      groups.push([item]);
    }
    return groups;
  }, []);

const countDefinitions = (group: readonly OrderedEntry[]): Map<string, number> =>
  group.reduce(
    (counts, { entry }) => counts.set(entry.definition, (counts.get(entry.definition) ?? 0) + 1),
    new Map<string, number>(),
  );

export const captureEntryIdentities = (source: string, terms: readonly Term[]): void => {
  const fingerprint = createHash("sha256").update(source).digest("hex");
  const ordered = terms
    .map((entry, index) => ({ entry, index, normalizedTerm: normalizeTermName(entry.term) }))
    .sort((left, right) => collator.compare(left.normalizedTerm, right.normalizedTerm));
  groupEquivalentEntries(ordered).forEach((group) => {
    const definitionCounts = countDefinitions(group);
    group.forEach(({ entry, index, normalizedTerm }) => {
      identities.set(
        entry,
        Object.freeze({
          equivalentCount: group.length,
          id: `${fingerprint}:${index}`,
          identicalCount: definitionCounts.get(entry.definition) ?? 0,
          index,
          normalizedTerm,
          source,
        }),
      );
    });
  });
};

export const getEntryIdentity = (entry: Term): EntryIdentity | undefined => identities.get(entry);

export const getNormalizedTermName = (entry: Term): string => {
  return identities.get(entry)?.normalizedTerm ?? normalizeTermName(entry.term);
};

export const resolveSelectedIndex = (source: string, terms: readonly Term[], original: Term): number => {
  const identity = identities.get(original);
  if (identity) {
    return identity.source === source ? identity.index : -1;
  }
  const matches = terms.flatMap((entry, index) =>
    entry.term === original.term && entry.definition === original.definition ? [index] : [],
  );
  return matches.length === 1 ? matches[0] : -1;
};

export const captureSelectedTerm = (entry: Term): Term => {
  const captured = Object.freeze({ definition: entry.definition, term: entry.term });
  const identity = identities.get(entry);
  if (identity) {
    identities.set(captured, identity);
  }
  return captured;
};
