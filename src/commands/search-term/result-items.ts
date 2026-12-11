import { getEntryIdentity } from "../../glossary/entry-identity";
import { areTermsEquivalent } from "../../glossary/term-matching";
import type { Term } from "../../glossary/glossary-types";

const fallbackTermCollator = new Intl.Collator("und", { sensitivity: "accent", usage: "search" });

export const getEquivalentCounts = (terms: readonly Term[]): readonly number[] => {
  if (terms.every((term) => getEntryIdentity(term))) {
    return terms.map((term) => getEntryIdentity(term)?.equivalentCount ?? 1);
  }

  const equivalentCounts = new Array<number>(terms.length).fill(1);
  const sortedIndexes = terms
    .map((_, index) => index)
    .sort((left, right) =>
      fallbackTermCollator.compare(terms[left].term.normalize("NFC"), terms[right].term.normalize("NFC")),
    );
  for (let start = 0; start < sortedIndexes.length;) {
    let end = start + 1;
    while (
      end < sortedIndexes.length &&
      areTermsEquivalent(terms[sortedIndexes[start]].term, terms[sortedIndexes[end]].term)
    ) {
      end += 1;
    }
    for (let index = start; index < end; index += 1) {
      equivalentCounts[sortedIndexes[index]] = end - start;
    }
    start = end;
  }
  return equivalentCounts;
};

export const getResultSubtitle = (term: Term, equivalentCount: number, index: number): string => {
  const identity = getEntryIdentity(term);
  if (equivalentCount < 2) {
    return "";
  }
  const preview = term.definition.replaceAll(/\s+/gu, " ").trim().slice(0, 100);
  return `Entry ${(identity?.index ?? index) + 1} · ${preview}`;
};

export const getResultId = (term: Term, index: number): string => getEntryIdentity(term)?.id ?? `${index}`;
