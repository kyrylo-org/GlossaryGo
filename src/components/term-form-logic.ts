import type { Term } from "../glossary/glossary-types";

const validationMessages = {
  definition: "Definition must contain non-whitespace text.",
  term: "Term must contain non-whitespace text.",
};

export const validateTermField = (field: keyof Term, value: string): string | null =>
  value.trim().length === 0 ? validationMessages[field] : null;

export const termFromValues = ({ definition, term }: Term): Term => ({ definition, term: term.trim() });
