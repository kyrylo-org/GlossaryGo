import { afterEach, describe, expect, test, vi } from "vitest";

import { prepareTermsForSearch, searchPreparedTerms } from "./search";
import { applyGlossaryChange } from "../../glossary/apply-glossary-change";
import { parseGlossarySource } from "../../glossary/glossary";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Term canonical equivalence across parsing, mutation, and search", () => {
  test("treats NFC and NFD spellings as canonically equivalent", () => {
    const duplicateSource = "terms:\n  - term: café\n    definition: NFC\n  - term: cafe\u0301\n    definition: NFD\n";

    expect(parseGlossarySource(duplicateSource)).toHaveLength(2);
    expect(
      parseGlossarySource(
        applyGlossaryChange("terms:\n  - term: café\n    definition: NFC\n", {
          term: { definition: "NFD", term: "cafe\u0301" },
          type: "add",
        }),
      ),
    ).toHaveLength(2);
    expect(searchPreparedTerms(prepareTermsForSearch([{ definition: "NFC", term: "café" }]), "cafe\u0301")).toEqual([
      { definition: "NFC", term: "café" },
    ]);
  });

  test("normalizes each mixed-Unicode name once while retaining independent sibling search results", () => {
    const normalize = String.prototype.normalize;
    const normalizeSpy = vi.spyOn(String.prototype, "normalize").mockImplementation(function (
      this: string,
      form?: string,
    ): string {
      return normalize.call(this, form);
    });
    const source =
      "terms:\n  - term: café\n    definition: NFC\n  - term: cafe\u0301\n    definition: NFD\n  - term: résumé\n    definition: Accent\n";

    const terms = parseGlossarySource(source);
    const result = searchPreparedTerms(prepareTermsForSearch(terms), "cafe\u0301");

    expect(terms).toEqual([
      { definition: "NFC", term: "café" },
      { definition: "NFD", term: "cafe\u0301" },
      { definition: "Accent", term: "résumé" },
    ]);
    expect(result).toEqual([
      { definition: "NFC", term: "café" },
      { definition: "NFD", term: "cafe\u0301" },
    ]);
    expect(normalizeSpy).toHaveBeenCalledTimes(terms.length + 1);
  });
});

describe("Term case equivalence across parsing, mutation, and search", () => {
  test("treats Greek sigma case variants as equivalent", () => {
    const duplicateSource = "terms:\n  - term: ΟΣ\n    definition: Upper\n  - term: οσ\n    definition: Lower\n";

    expect(parseGlossarySource(duplicateSource)).toHaveLength(2);
    expect(
      parseGlossarySource(
        applyGlossaryChange("terms:\n  - term: ΟΣ\n    definition: Upper\n", {
          term: { definition: "Lower", term: "οσ" },
          type: "add",
        }),
      ),
    ).toHaveLength(2);
    expect(searchPreparedTerms(prepareTermsForSearch([{ definition: "Upper", term: "ΟΣ" }]), "οσ")).toEqual([
      { definition: "Upper", term: "ΟΣ" },
    ]);
  });
});

describe("Term accent sensitivity across parsing, mutation, and search", () => {
  test("keeps accented and unaccented names distinct", () => {
    const source = "terms:\n  - term: cafe\n    definition: Plain\n  - term: café\n    definition: Accented\n";

    expect(parseGlossarySource(source)).toEqual([
      { definition: "Plain", term: "cafe" },
      { definition: "Accented", term: "café" },
    ]);
    const nextSource = applyGlossaryChange("terms:\n  - term: cafe\n    definition: Plain\n", {
      term: { definition: "Accented", term: "café" },
      type: "add",
    });
    expect(parseGlossarySource(nextSource)).toHaveLength(2);
    expect(searchPreparedTerms(prepareTermsForSearch(parseGlossarySource(source)), "cafe")).toEqual([
      { definition: "Plain", term: "cafe" },
    ]);
  });
});
