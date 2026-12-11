import { getNormalizedTermName } from "../../glossary/entry-identity";
import {
  areNormalizedTermsEquivalent,
  normalizeTermName,
  normalizedTermStartsWith,
} from "../../glossary/term-matching";
import type { Term } from "../../utils/types";

import { resolveRecentTerms } from "./recent-terms";

export type SearchResult = Readonly<{
  terms: readonly Term[];
  totalMatchCount: number;
}>;

type SearchName = Readonly<{ ascii: boolean; value: string }>;
type IndexedTerm = Readonly<{ name: SearchName; term: Term }>;

export type PreparedTermsForSearch = Readonly<{
  alphabetical: readonly Term[];
  indexed: readonly IndexedTerm[] | null;
  terms: readonly Term[];
}>;

const termCollator = new Intl.Collator([], { sensitivity: "accent", usage: "sort" });
const compareNames = (left: Term, right: Term): number => termCollator.compare(left.term, right.term);
const ASCII_ONLY = /^[\u0020-\u007E]*$/u;
export const PREPARED_PREFIX_SEARCH_THRESHOLD = 500;

const searchName = (normalized: string): SearchName => {
  const ascii = ASCII_ONLY.test(normalized);
  return { ascii, value: ascii ? normalized.toLowerCase() : normalized };
};

const indexTerm = (term: Term): IndexedTerm => ({ name: searchName(getNormalizedTermName(term)), term });

export const prepareTermsForSearch = (terms: readonly Term[]): PreparedTermsForSearch => {
  // Fuzzy matches can start anywhere. Cache folded names for large glossaries instead of sorting by prefix.
  const indexed = terms.length > PREPARED_PREFIX_SEARCH_THRESHOLD ? Object.freeze(terms.map(indexTerm)) : null;
  return Object.freeze({ alphabetical: Object.freeze(terms.toSorted(compareNames)), indexed, terms });
};

const result = (terms: Term[]): SearchResult =>
  Object.freeze({ terms: Object.freeze(terms), totalMatchCount: terms.length });

const blankSearch = (terms: readonly Term[], alphabetical: readonly Term[], history: readonly Term[]): SearchResult => {
  const recent = resolveRecentTerms(history, terms);
  const recentEntries = new Set(recent);
  return result([...recent, ...alphabetical.filter((entry) => !recentEntries.has(entry))]);
};

// Missing letters already match in order. Allow one extra, replaced, or transposed letter in a longer ASCII query.
const isSingleTypo = (name: string, query: string): boolean => {
  if (query.length < 4 || query.length < name.length || query.length > name.length + 1) {
    return false;
  }
  let index = 0;
  while (index < name.length && name[index] === query[index]) {
    index += 1;
  }
  if (query.length > name.length) {
    return name.slice(index) === query.slice(index + 1);
  }
  return (
    name.slice(index + 1) === query.slice(index + 1) ||
    (name[index] === query[index + 1] &&
      name[index + 1] === query[index] &&
      name.slice(index + 2) === query.slice(index + 2))
  );
};

const fuzzyPenalty = (name: string, letters: readonly string[], ascii: boolean): number | null => {
  if (letters.length < 2 || letters.length > name.length) {
    return null;
  }
  let matched = 0;
  let penalty = 0;
  for (const letter of name) {
    if (ascii ? letter === letters[matched] : areNormalizedTermsEquivalent(letter, letters[matched])) {
      matched += 1;
      if (matched === letters.length) {
        return penalty;
      }
    } else {
      // Prefer adjacent letters over equally early hits with gaps inside the match.
      penalty += matched === 0 ? 1 : 2;
    }
  }
  return null;
};

const rankName = (name: SearchName, query: SearchName, letters: readonly string[]): number | null => {
  const ascii = name.ascii && query.ascii;
  if (ascii ? name.value === query.value : areNormalizedTermsEquivalent(name.value, query.value)) {
    return 0;
  }
  if (ascii ? name.value.startsWith(query.value) : normalizedTermStartsWith(name.value, query.value)) {
    return 1;
  }
  if (ascii && isSingleTypo(name.value, query.value)) {
    return 2;
  }
  const penalty = fuzzyPenalty(name.value, letters, ascii);
  return penalty === null ? null : 2 + penalty;
};

const rankedSearch = (indexed: readonly IndexedTerm[], normalizedQuery: string): SearchResult => {
  const query = searchName(normalizedQuery);
  const letters = [...query.value];
  const matches: Array<{ rank: number; term: Term }> = [];
  for (const { name, term } of indexed) {
    const rank = rankName(name, query, letters);
    if (rank !== null) {
      matches.push({ rank, term });
    }
  }
  matches.sort((left, right) => left.rank - right.rank || compareNames(left.term, right.term));
  return result(matches.map(({ term }) => term));
};

export const searchPreparedTerms = (
  prepared: PreparedTermsForSearch,
  query: string,
  history: readonly Term[] = [],
): SearchResult => {
  const normalizedQuery = normalizeTermName(query.trim());
  if (normalizedQuery.length === 0) {
    return blankSearch(prepared.terms, prepared.alphabetical, history);
  }
  return rankedSearch(prepared.indexed ?? prepared.terms.map(indexTerm), normalizedQuery);
};

export const searchTerms = (terms: readonly Term[], query: string, history: readonly Term[] = []): SearchResult => {
  const normalizedQuery = normalizeTermName(query.trim());
  if (normalizedQuery.length === 0) {
    return blankSearch(terms, terms.toSorted(compareNames), history);
  }
  return rankedSearch(terms.map(indexTerm), normalizedQuery);
};
