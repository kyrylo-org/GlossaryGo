import { isMap, isNode, isScalar, isSeq, type LineCounter, type ParsedNode, type YAMLSeq } from "yaml";

import { parseGlossaryEntry } from "./glossary-entry";
import { createInvalidRootError, createLocatedError } from "./glossary-error";
import type { ParsedGlossaryDocument, Term } from "./glossary-types";

const getTermsSequence = (contents: ParsedNode | null, lineCounter: LineCounter): YAMLSeq<unknown> => {
  if (!isMap(contents)) {
    throw createInvalidRootError(lineCounter, contents?.range);
  }

  const invalidRootPair = contents.items.find((pair) => !isScalar(pair.key) || pair.key.value !== "terms");
  if (invalidRootPair) {
    throw createInvalidRootError(
      lineCounter,
      isScalar(invalidRootPair.key) ? invalidRootPair.key.range : contents.range,
    );
  }

  if (contents.items.length !== 1) {
    throw createInvalidRootError(lineCounter, contents.range);
  }

  const termsPair = contents.items[0];
  if (!isScalar(termsPair.key) || termsPair.key.value !== "terms") {
    throw createInvalidRootError(lineCounter, isScalar(termsPair.key) ? termsPair.key.range : contents.range);
  }

  if (!isSeq(termsPair.value)) {
    throw createInvalidRootError(lineCounter, isNode(termsPair.value) ? termsPair.value.range : termsPair.key.range);
  }

  if (termsPair.value.flow === true && termsPair.value.items.length > 0) {
    throw createLocatedError(
      "unsupported-yaml",
      "The glossary terms must be a block list with one `- term:` entry per item, not [ ... ]",
      lineCounter,
      termsPair.value.range,
    );
  }

  return termsPair.value;
};

export const parseGlossaryTerms = (document: ParsedGlossaryDocument, lineCounter: LineCounter): readonly Term[] => {
  const termsSequence = getTermsSequence(document.contents, lineCounter);
  return Object.freeze(
    termsSequence.items.map((entry, index) => parseGlossaryEntry(entry, index, lineCounter, termsSequence.range)),
  );
};
