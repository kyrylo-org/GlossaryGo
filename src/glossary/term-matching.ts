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
  if (normalizedQuery.length === 0) {
    return true;
  }
  let prefix = "";
  for (const character of normalizedTerm) {
    prefix += character;
    if (areNormalizedTermsEquivalent(prefix, normalizedQuery)) {
      return true;
    }
  }
  return false;
};
