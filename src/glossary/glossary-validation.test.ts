import { describe, expect, test } from "vitest";

import { applyGlossaryChange } from "./apply-glossary-change";
import { parseGlossarySource } from "./glossary";
import { GlossaryError, type GlossaryErrorCode } from "./glossary-error";

const rootError = (line: number) =>
  ["invalid-schema", `The glossary root must contain exactly one terms sequence near line ${line}.`, line] as const;
const entryError = (line: number) =>
  ["invalid-schema", `Entry 1 must contain exactly the term and definition fields near line ${line}.`, line] as const;
const unsupportedError = (line: number) =>
  [
    "unsupported-yaml",
    `The glossary uses an unsupported YAML construct near line ${line}. Please use a YAML 1.2 file.`,
    line,
  ] as const;
const termValueError = [
  "invalid-schema",
  "Entry 1 term must be a non-empty string without surrounding whitespace near line 2.",
  2,
] as const;
const definitionValueError = [
  "invalid-schema",
  "Entry 1 definition must be a non-empty string near line 3.",
  3,
] as const;

const invalidCases: ReadonlyArray<readonly [string, string, readonly [GlossaryErrorCode, string, number]]> = [
  ["an unknown root field before terms", "version: 1\nterms: []\n", rootError(1)],
  ["a sequence root", "- API\n", rootError(1)],
  ["a missing terms field", "version: 1\n", rootError(1)],
  ["an extra root field", "terms: []\nversion: 1\n", rootError(2)],
  ["a non-sequence terms value", "terms: {}\n", rootError(1)],
  ["an invalid root before invalid entries", "version: 1\nterms:\n  - API\n", rootError(1)],
  [
    "a non-empty flow-style terms list",
    "terms: [{ term: API, definition: Interface }]\n",
    [
      "unsupported-yaml",
      "The glossary terms must be a block list with one `- term:` entry per item, not [ ... ] near line 1.",
      1,
    ],
  ],
  [
    "an unknown entry field before required fields",
    "terms:\n  - category: Technical\n    term: API\n    definition: Interface\n",
    entryError(2),
  ],
  ["a non-mapping entry", "terms:\n  - API\n", entryError(2)],
  ["a missing entry field", "terms:\n  - term: API\n", entryError(2)],
  [
    "an extra entry field",
    "terms:\n  - term: API\n    definition: Interface\n    category: Technical\n",
    entryError(4),
  ],
  [
    "an invalid entry before a later duplicate",
    "terms:\n  - term: API\n  - term: API\n    definition: Duplicate\n",
    entryError(2),
  ],
  ["a numeric term", "terms:\n  - term: 42\n    definition: Interface\n", termValueError],
  ["a null term", "terms:\n  - term: \n    definition: Interface\n", termValueError],
  ["an empty term", 'terms:\n  - term: ""\n    definition: Interface\n', termValueError],
  ["a whitespace-padded term", 'terms:\n  - term: " API "\n    definition: Interface\n', termValueError],
  ["a numeric definition", "terms:\n  - term: API\n    definition: 42\n", definitionValueError],
  ["a null definition", "terms:\n  - term: API\n    definition: \n", definitionValueError],
  ["an empty definition", 'terms:\n  - term: API\n    definition: ""\n', definitionValueError],
  [
    "malformed YAML",
    "terms: [}\n",
    ["invalid-yaml", "The glossary contains invalid YAML near line 1. Please use a YAML 1.2 file.", 1],
  ],
  [
    "malformed YAML before an unsupported directive",
    "%YAML 1.2\n---\nterms: [}\n",
    ["invalid-yaml", "The glossary contains invalid YAML near line 3. Please use a YAML 1.2 file.", 3],
  ],
  [
    "more than one YAML document",
    "terms: []\n---\nterms: []\n",
    ["multiple-documents", "The glossary must contain exactly one YAML document near line 2.", 2],
  ],
  [
    "multiple documents before an unsupported anchor",
    "terms: &terms []\n---\nterms: []\n",
    ["multiple-documents", "The glossary must contain exactly one YAML document near line 2.", 2],
  ],
  ["an explicit YAML directive", "%YAML 1.2\n---\nterms: []\n", unsupportedError(1)],
  ["a tag directive", "%TAG !e! tag:example.com,2026:\n---\nterms: []\n", unsupportedError(1)],
  ["an unknown directive", "%FOO bar\n---\nterms: []\n", unsupportedError(1)],
  ["an anchor", "terms: &terms []\n", unsupportedError(1)],
  ["an anchor before an invalid root schema", "terms: &terms {}\n", unsupportedError(1)],
  ["an alias", "terms: *missing\n", unsupportedError(1)],
  [
    "an anchor with an alias",
    "terms:\n  - &shared { term: API, definition: Interface }\n  - *shared\n",
    unsupportedError(2),
  ],
  ["a merge key", "terms:\n  - <<: { term: API }\n    definition: Interface\n", unsupportedError(2)],
  ["an explicit tag", "terms: !!seq []\n", unsupportedError(1)],
  ["a custom tag", "terms: !glossary []\n", unsupportedError(1)],
];

describe("invalid glossary source", () => {
  test.each(invalidCases)("parseGlossarySource rejects %s", (_label, source, [code, message, line]) => {
    expect(() => parseGlossarySource(source)).toThrowError(expect.objectContaining({ code, line, message }));
  });

  test.each(invalidCases)("applyGlossaryChange rejects %s", (_label, source, [code, message, line]) => {
    expect(() =>
      applyGlossaryChange(source, { term: { definition: "Synthetic definition", term: "Synthetic" }, type: "add" }),
    ).toThrowError(expect.objectContaining({ code, line, message }));
  });

  test("never exposes glossary values in a validation error", () => {
    const secret = "DO_NOT_EXPOSE_THIS_VALUE";
    const source = `terms:\n  - term: API\n    definition: Interface\n    ${secret}: ${secret}\n`;

    expect(() => parseGlossarySource(source)).toThrowError(GlossaryError);
    expect(() => parseGlossarySource(source)).not.toThrowError(secret);
  });
});

describe("valid glossary source", () => {
  test("accepts reordered fields and folded multiline definitions", () => {
    const source = "terms:\n  - definition: >-\n      Application Programming\n      Interface\n    term: API\n";

    expect(parseGlossarySource(source)).toEqual([{ definition: "Application Programming Interface", term: "API" }]);
  });

  test("parses an empty glossary", () => {
    expect(parseGlossarySource("terms: []\n")).toEqual([]);
  });

  test("parses a glossary with several thousand entries", () => {
    const source = `terms:\n${Array.from(
      { length: 3_000 },
      (_, index) => `  - term: Term ${String(index).padStart(4, "0")}\n    definition: Definition ${index}\n`,
    ).join("")}`;

    const terms = parseGlossarySource(source);

    expect(terms).toHaveLength(3_000);
    expect(terms.at(-1)).toEqual({ definition: "Definition 2999", term: "Term 2999" });
  });

  test.each([
    ["case-insensitive", "API", "api"],
    ["canonically equivalent", "éclair", "e\u0301clair"],
    ["Unicode case-equivalent", "ΟΣ", "οσ"],
  ])("keeps %s same-name entries independent", (_label, firstTerm, duplicateTerm) => {
    const source = `terms:\n  - term: ${firstTerm}\n    definition: First\n  - term: ${duplicateTerm}\n    definition: Second\n`;

    expect(parseGlossarySource(source)).toEqual([
      { definition: "First", term: firstTerm },
      { definition: "Second", term: duplicateTerm },
    ]);
  });
});
