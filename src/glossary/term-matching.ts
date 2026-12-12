const searchCollator = new Intl.Collator("und", { sensitivity: "accent", usage: "search" });

export const normalizeTermName = (value: string): string => {
  return value.normalize("NFC");
};

export const compareNormalizedTerms = (left: string, right: string): number => searchCollator.compare(left, right);

export const areNormalizedTermsEquivalent = (left: string, right: string): boolean => {
  return compareNormalizedTerms(left, right) === 0;
};

export const areTermsEquivalent = (left: string, right: string): boolean => {
  return areNormalizedTermsEquivalent(normalizeTermName(left), normalizeTermName(right));
};

export const normalizedTermStartsWith = (normalizedTerm: string, normalizedQuery: string): boolean => {
  const characters = [...normalizedTerm];
  return (
    normalizedQuery.length === 0 ||
    characters.some(
      (_, index) => searchCollator.compare(characters.slice(0, index + 1).join(""), normalizedQuery) === 0,
    )
  );
};
