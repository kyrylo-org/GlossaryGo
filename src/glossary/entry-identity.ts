import { createHash } from "node:crypto";

import { areNormalizedTermsEquivalent, normalizeTermName } from "./term-matching";
import type { Term } from "../utils/types";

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

// Metadata never enters YAML or the public two-field Term value.
export const captureEntryIdentities = (source: string, terms: readonly Term[]): void => {
  const fingerprint = createHash("sha256").update(source).digest("hex");
  const ordered = terms
    .map((entry, index) => ({ entry, index, normalizedTerm: normalizeTermName(entry.term) }))
    .sort((left, right) => collator.compare(left.normalizedTerm, right.normalizedTerm));
  for (let start = 0; start < ordered.length;) {
    let end = start + 1;
    while (
      end < ordered.length &&
      areNormalizedTermsEquivalent(ordered[start].normalizedTerm, ordered[end].normalizedTerm)
    ) {
      end += 1;
    }
    const group = ordered.slice(start, end);
    const definitionCounts = new Map<string, number>();
    for (const { entry } of group) {
      definitionCounts.set(entry.definition, (definitionCounts.get(entry.definition) ?? 0) + 1);
    }
    for (const { entry, index, normalizedTerm } of group) {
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
    }
    start = end;
  }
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
