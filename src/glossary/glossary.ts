import { parseValidatedGlossarySource } from "./validated-glossary-source";
import type { Term } from "./glossary-types";

export const parseGlossarySource = (source: string): readonly Term[] => {
  if (source.length === 0) {
    return Object.freeze([]);
  }
  return parseValidatedGlossarySource(source).terms;
};

export { GlossaryError } from "./glossary-error";
export type { GlossaryErrorCode } from "./glossary-error";
export { loadGlossary, loadGlossarySource } from "./glossary-repository";
