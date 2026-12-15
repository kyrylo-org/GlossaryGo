import { expect, test } from "vitest";

import { termFromValues, validateTermField } from "./term-form-logic";

test("trims the name and preserves the definition exactly", () => {
  const definition = "  First line\nSecond line  ";
  expect(termFromValues({ definition, term: "  API  " })).toEqual({ definition, term: "API" });
});

test.each([
  ["term", "Term must contain non-whitespace text."],
  ["definition", "Definition must contain non-whitespace text."],
] as const)("validates %s using non-whitespace text", (field, message) => {
  expect(validateTermField(field, " \n ")).toBe(message);
  expect(validateTermField(field, " valid ")).toBeNull();
});
