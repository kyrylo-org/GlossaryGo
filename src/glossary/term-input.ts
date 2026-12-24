import type { Term } from "./glossary-types";

const validationMessages = {
  definition: "Definition must contain non-whitespace text.",
  term: "Term must contain non-whitespace text.",
};

export const validateTermField = (field: keyof Term, value: string): string | null =>
  value.trim().length === 0 ? validationMessages[field] : null;

export const validateTermValues = ({ term, definition }: Term): string | null =>
  validateTermField("term", term) ?? validateTermField("definition", definition);

export const termFromValues = ({ definition, term }: Term): Term => ({ definition, term: term.trim() });
