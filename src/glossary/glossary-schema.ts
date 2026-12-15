import { isMap, isNode, isScalar, isSeq, type LineCounter } from "yaml";

import { createLocatedError, type GlossaryError, type GlossaryErrorCode } from "./glossary-error";
import type { ParsedGlossaryDocument, Term } from "./glossary-types";

type Path = ReadonlyArray<string | number>;
type Fail = (code: GlossaryErrorCode, message: string, path: Path, key?: string) => GlossaryError;

const ROOT_MESSAGE = "The glossary root must contain exactly one terms sequence";
const ROOT_FIELDS: ReadonlySet<string> = new Set(["terms"]);
const ENTRY_FIELDS: ReadonlySet<string> = new Set(["term", "definition"]);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string => typeof value === "string" && value.length > 0;

const createFail =
  (document: ParsedGlossaryDocument, lineCounter: LineCounter): Fail =>
  (code, message, path, key) => {
    const node = document.getIn(path, true);
    const keyNode =
      typeof key === "string" && isMap(node)
        ? node.items.find((pair) => isScalar(pair.key) && pair.key.value === key)?.key
        : null;
    const target = keyNode ?? node;
    return createLocatedError(code, message, lineCounter, isNode(target) ? target.range : null);
  };

const getExactFields = (
  value: unknown,
  fields: ReadonlySet<string>,
  path: Path,
  message: string,
  fail: Fail,
): Record<string, unknown> => {
  if (!isRecord(value)) {
    throw fail("invalid-schema", message, path);
  }
  const keys = Object.keys(value);
  const unknownKey = keys.find((key) => !fields.has(key));
  if (typeof unknownKey === "string") {
    throw fail("invalid-schema", message, path, unknownKey);
  }
  if (keys.length !== fields.size) {
    throw fail("invalid-schema", message, path);
  }
  return value;
};

const parseEntry = (value: unknown, index: number, fail: Fail): Term => {
  const path = ["terms", index];
  const entryName = `Entry ${index + 1}`;
  const { definition, term } = getExactFields(
    value,
    ENTRY_FIELDS,
    path,
    `${entryName} must contain exactly the term and definition fields`,
    fail,
  );
  if (!isNonEmptyString(term) || term.trim() !== term) {
    throw fail("invalid-schema", `${entryName} term must be a non-empty string without surrounding whitespace`, [
      ...path,
      "term",
    ]);
  }
  if (!isNonEmptyString(definition)) {
    throw fail("invalid-schema", `${entryName} definition must be a non-empty string`, [...path, "definition"]);
  }
  return Object.freeze({ definition, term });
};

export const parseGlossaryTerms = (document: ParsedGlossaryDocument, lineCounter: LineCounter): readonly Term[] => {
  const fail = createFail(document, lineCounter);
  const root: unknown = document.toJS();
  const { terms } = getExactFields(root, ROOT_FIELDS, [], ROOT_MESSAGE, fail);
  if (!Array.isArray(terms)) {
    throw fail("invalid-schema", ROOT_MESSAGE, ["terms"]);
  }
  const termsNode = document.get("terms", true);
  if (isSeq(termsNode) && termsNode.flow === true && terms.length > 0) {
    throw fail(
      "unsupported-yaml",
      "The glossary terms must be a block list with one `- term:` entry per item, not [ ... ]",
      ["terms"],
    );
  }
  return Object.freeze(terms.map((entry: unknown, index) => parseEntry(entry, index, fail)));
};
