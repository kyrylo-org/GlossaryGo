import { isMap, isNode, isScalar, type LineCounter, type YAMLMap } from "yaml";

import { createLocatedError } from "./glossary-error";
import type { EntryPairs, SourceRange } from "./glossary-types";

export const getNodeRange = (node: unknown, fallbackNode: unknown): SourceRange => {
  if (isNode(node)) {
    return node.range;
  }
  if (isNode(fallbackNode)) {
    return fallbackNode.range;
  }
  return null;
};

const isEntryFieldName = (value: unknown): boolean => value === "term" || value === "definition";

const validateEntryFields = (entry: YAMLMap<unknown, unknown>, message: string, lineCounter: LineCounter): void => {
  const invalidPair = entry.items.find((pair) => !isScalar(pair.key) || !isEntryFieldName(pair.key.value));
  if (invalidPair) {
    const invalidFieldRange = isScalar(invalidPair.key) ? invalidPair.key.range : null;
    throw createLocatedError("invalid-schema", message, lineCounter, invalidFieldRange ?? entry.range);
  }

  const fieldNames = new Set(entry.items.flatMap((pair) => (isScalar(pair.key) ? [pair.key.value] : [])));
  if (entry.items.length !== 2 || !fieldNames.has("term") || !fieldNames.has("definition")) {
    throw createLocatedError("invalid-schema", message, lineCounter, entry.range);
  }
};

export const getEntryPairs = (
  entry: unknown,
  index: number,
  lineCounter: LineCounter,
  sequenceRange: SourceRange,
): EntryPairs => {
  const message = `Entry ${index + 1} must contain exactly the term and definition fields`;
  if (!isMap(entry)) {
    throw createLocatedError("invalid-schema", message, lineCounter, isNode(entry) ? entry.range : sequenceRange);
  }

  validateEntryFields(entry, message, lineCounter);
  const termPair = entry.items.find((pair) => isScalar(pair.key) && pair.key.value === "term");
  const definitionPair = entry.items.find((pair) => isScalar(pair.key) && pair.key.value === "definition");
  if (!termPair || !definitionPair) {
    throw createLocatedError("invalid-schema", message, lineCounter, entry.range);
  }

  return { definitionPair, termPair };
};
