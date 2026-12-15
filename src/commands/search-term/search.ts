import { getNormalizedTermName } from "../../glossary/entry-identity";
import {
  areNormalizedTermsEquivalent,
  normalizeTermName,
  normalizedTermStartsWith,
} from "../../glossary/term-matching";
import type { Term } from "../../glossary/glossary-types";

type SearchName = Readonly<{ ascii: boolean; value: string }>;
type IndexedTerm = Readonly<{ name: SearchName; term: Term }>;

type PreparedTermsForSearch = Readonly<{
  alphabetical: readonly Term[];
  indexed: readonly IndexedTerm[];
}>;

const termCollator = new Intl.Collator([], { sensitivity: "accent", usage: "sort" });
const compareNames = (left: Term, right: Term): number => termCollator.compare(left.term, right.term);
const ASCII_ONLY = /^[\u0020-\u007E]*$/u;

const searchName = (normalized: string): SearchName => {
  const ascii = ASCII_ONLY.test(normalized);
  return { ascii, value: ascii ? normalized.toLowerCase() : normalized };
};

const indexTerm = (term: Term): IndexedTerm => ({ name: searchName(getNormalizedTermName(term)), term });

export const prepareTermsForSearch = (terms: readonly Term[]): PreparedTermsForSearch => ({
  alphabetical: Object.freeze(terms.toSorted(compareNames)),
  indexed: Object.freeze(terms.map(indexTerm)),
});

const recentFirst = (alphabetical: readonly Term[], recent: readonly Term[]): readonly Term[] => {
  if (recent.length === 0) {
    return alphabetical;
  }
  const recentEntries = new Set(recent);
  return Object.freeze([...recent, ...alphabetical.filter((entry) => !recentEntries.has(entry))]);
};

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

const rankedSearch = (indexed: readonly IndexedTerm[], normalizedQuery: string): readonly Term[] => {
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
  return Object.freeze(matches.map(({ term }) => term));
};

export const searchPreparedTerms = (
  prepared: PreparedTermsForSearch,
  query: string,
  recentTerms: readonly Term[] = [],
): readonly Term[] => {
  const normalizedQuery = normalizeTermName(query.trim());
  return normalizedQuery.length === 0
    ? recentFirst(prepared.alphabetical, recentTerms)
    : rankedSearch(prepared.indexed, normalizedQuery);
};
