import { LineCounter } from "yaml";

import { captureEntryIdentities } from "./entry-identity";
import { parseGlossaryTerms } from "./glossary-schema";
import type { ParsedGlossaryDocument, Term } from "./glossary-types";
import { parseGlossaryDocument, rejectUnsupportedYaml } from "./glossary-yaml";

type ValidatedGlossarySource = Readonly<{
  document: ParsedGlossaryDocument;
  terms: readonly Term[];
}>;

export const parseValidatedGlossarySource = (source: string): ValidatedGlossarySource => {
  const lineCounter = new LineCounter();
  const document = parseGlossaryDocument(source, lineCounter);
  rejectUnsupportedYaml(source, document, lineCounter);
  const terms = parseGlossaryTerms(document, lineCounter);
  captureEntryIdentities(source, terms);
  return Object.freeze({ document, terms });
};
