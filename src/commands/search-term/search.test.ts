import { describe, expect, test } from "vitest";

import type { Term } from "../../glossary/glossary-types";
import { prepareTermsForSearch, searchPreparedTerms, searchTerms } from "./search";

const term = (name: string, definition = `${name} definition`): Term => {
  return { definition, term: name };
};

describe("searchTerms query behavior", () => {
  test("an empty query returns every alphabetical glossary term", () => {
    const terms = [term("Zulu"), term("echo"), term("Delta"), term("charlie"), term("Bravo"), term("alpha")];

    expect(searchTerms(terms, "")).toEqual({
      terms: [term("alpha"), term("Bravo"), term("charlie"), term("Delta"), term("echo"), term("Zulu")],
      totalMatchCount: 6,
    });
  });

  test("trims the query and matches ordinary, mixed-case, and multiword prefixes", () => {
    const terms = [term("Application Programming Interface"), term("API"), term("Architecture")];

    expect(searchTerms(terms, "  application proG  ")).toEqual({
      terms: [term("Application Programming Interface")],
      totalMatchCount: 1,
    });
  });

  test("never searches definition content", () => {
    const terms = [term("ADR", "Application Programming Interface")];

    expect(searchTerms(terms, "Application")).toEqual({ terms: [], totalMatchCount: 0 });
  });
});

describe("fuzzy name search", () => {
  test.each(["  KuBeRnEtS ", "kbrnts", "kubernwtes", "kubernetse", "kubernetess"])(
    "finds Kubernetes for %s",
    (query) => {
      const kubernetes = term("Kubernetes");
      const terms = [term("Cluster", "Kubernetes"), kubernetes];
      expect(searchTerms(terms, query)).toEqual({ terms: [kubernetes], totalMatchCount: 1 });
    },
  );

  test("ranks exact names, prefixes, then tighter fuzzy hits with alphabetical ties", () => {
    const first = term("API", "First");
    const second = term("API", "Second");
    const terms = [
      term("A long PI"),
      term("AxPI"),
      term("API Z"),
      first,
      term("AbPI"),
      second,
      term("API A"),
      term("xAPI"),
    ];
    const result = searchTerms(terms, "api", [terms[0]]);
    expect(result).toEqual({
      terms: [first, second, term("API A"), term("API Z"), term("xAPI"), term("AbPI"), term("AxPI"), term("A long PI")],
      totalMatchCount: 8,
    });
    expect(result.terms[0]).toBe(first);
    expect(result.terms[1]).toBe(second);
  });

  test("keeps accents significant in partial and mistyped names", () => {
    const terms = [term("café"), term("cafe"), term("cafe\u0301")];
    expect(searchTerms(terms, "CE\u0301")).toEqual({ terms: [terms[0], terms[2]], totalMatchCount: 2 });
    expect(searchTerms(terms, "cafe")).toEqual({ terms: [terms[1]], totalMatchCount: 1 });
  });
});

describe("searchTerms Unicode and complete results", () => {
  test("is accent-sensitive while matching canonically equivalent Unicode", () => {
    const terms = [term("eclair"), term("éclair")];

    expect(searchTerms(terms, "e")).toEqual({ terms: [term("eclair")], totalMatchCount: 1 });
    expect(searchTerms(terms, "e\u0301c")).toEqual({ terms: [term("éclair")], totalMatchCount: 1 });
  });

  test("handles Unicode case variants without treating accents as case", () => {
    expect(searchTerms([term("ΟΣ")], "οσ")).toEqual({ terms: [term("ΟΣ")], totalMatchCount: 1 });
    expect(searchTerms([term("Istanbul"), term("İstanbul")], "i")).toEqual({
      terms: [term("Istanbul")],
      totalMatchCount: 1,
    });
  });

  test("matches normalized code-point prefixes inside multi-code-point graphemes", () => {
    expect(searchTerms([term("👩‍💻 Developer")], "👩")).toEqual({
      terms: [term("👩‍💻 Developer")],
      totalMatchCount: 1,
    });
    expect(searchTerms([term("क्षत्र")], "क")).toEqual({ terms: [term("क्षत्र")], totalMatchCount: 1 });
  });

  test("returns every prefix match instead of truncating to five", () => {
    const all = ["A07", "A06", "A05", "A04", "A03", "A02", "A01"].map((name) => term(name));
    const alphabetical = [...all].reverse();

    expect(searchTerms(all, "a")).toEqual({ terms: alphabetical, totalMatchCount: 7 });
  });

  test("treats a whitespace-only query as empty", () => {
    expect(searchTerms([term("Beta"), term("Alpha")], " \t ")).toEqual({
      terms: [term("Alpha"), term("Beta")],
      totalMatchCount: 2,
    });
  });
});

describe("recent terms", () => {
  test("uses current definitions in the recent-first portion", () => {
    expect(searchTerms([term("Alpha"), term("Zulu", "Updated")], "", [term("Zulu")])).toEqual({
      terms: [term("Zulu", "Updated"), term("Alpha")],
      totalMatchCount: 2,
    });
  });

  test("places every current recent term before the remaining alphabetical glossary", () => {
    const all = ["A07", "A06", "A05", "A04", "A03", "A02", "A01"].map((name) => term(name));

    expect(searchTerms(all, " ", [term("A07"), term("A02"), term("Deleted")])).toEqual({
      terms: [term("A07"), term("A02"), term("A01"), term("A03"), term("A04"), term("A05"), term("A06")],
      totalMatchCount: 7,
    });
  });

  test("falls back alphabetically when all history entries are stale", () => {
    expect(searchTerms([term("Zulu"), term("Alpha")], "", [term("Deleted")])).toEqual({
      terms: [term("Alpha"), term("Zulu")],
      totalMatchCount: 2,
    });
  });

  test("does not duplicate equivalent current recent names", () => {
    expect(searchTerms([term("Résumé"), term("Zulu")], "", [term("résumé"), term("RÉSUMÉ"), term("Zulu")])).toEqual({
      terms: [term("Résumé"), term("Zulu")],
      totalMatchCount: 2,
    });
  });

  test("keeps typed prefix matches alphabetical regardless of history", () => {
    expect(searchTerms([term("API"), term("ADR"), term("Zulu")], "a", [term("Zulu"), term("API")])).toEqual({
      terms: [term("ADR"), term("API")],
      totalMatchCount: 2,
    });
  });
});

test("keeps every sibling visible when an identical entry is recent", () => {
  const first = term("API", "Same");
  const second = term("API", "Same");
  const entries = [first, second, term("Alpha")];
  const result = searchTerms(entries, "", [second]);
  expect(result.totalMatchCount).toBe(3);
  expect(result.terms[0]).toBe(second);
  expect(result.terms.filter((entry) => entry.term === "API")).toHaveLength(2);
});

describe("prepared search parity", () => {
  const asciiTerms = (count: number): readonly Term[] => {
    return Array.from({ length: count }, (_, index) => {
      const padded = index.toString().padStart(3, "0");
      let name = `Zulu-${padded}`;
      if (index % 3 === 0) {
        name = `Architecture-${padded}`;
      } else if (index % 3 === 1) {
        name = `API-${padded}`;
      }
      return term(name, `Synthetic definition ${padded}`);
    });
  };

  test.each([499, 500, 501])("keeps results identical at %i loaded terms", (count) => {
    const recent = term("Zulu");
    const first = term("Kubernetes", "Same");
    const second = term("Kubernetes", "Same");
    const controls = [first, second, recent, term("café"), term("Cluster", "zzqx"), term("API"), term("AxPI")];
    const terms = [...asciiTerms(count - controls.length), ...controls];
    const prepared = prepareTermsForSearch(terms);

    for (const query of [" ", "a", "api", "api-", "architecture-4", "cE\u0301", "KuBeRnEtS", "kbrnts", "zzqx"]) {
      const result = searchPreparedTerms(prepared, query, [recent]);
      expect(result).toEqual(searchTerms(terms, query, [recent]));
    }
    expect(searchPreparedTerms(prepared, " ", [recent]).terms[0]).toBe(recent);
    expect(searchPreparedTerms(prepared, "zzqx")).toEqual({ terms: [], totalMatchCount: 0 });
    const partial = searchPreparedTerms(prepared, "kbrnts");
    expect(partial.totalMatchCount).toBe(2);
    expect(partial.terms[0]).toBe(first);
    expect(partial.terms[1]).toBe(second);
  });

  test("keeps ICU Unicode matching and ordering when a large glossary contains a non-ASCII name", () => {
    const terms = [...asciiTerms(499), term("éclair", "NFC"), term("e\u0301clair", "NFD")];
    const prepared = prepareTermsForSearch(terms);

    for (const query of ["e", "é", "e\u0301c", "ÉC"]) {
      expect(searchPreparedTerms(prepared, query)).toEqual(searchTerms(terms, query));
    }
  });
});
