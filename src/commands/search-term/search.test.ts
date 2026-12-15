import { describe, expect, test } from "vitest";

import type { Term } from "../../glossary/glossary-types";
import { resolveRecentTerms } from "./recent-terms";
import { prepareTermsForSearch, searchPreparedTerms } from "./search";

const search = (terms: readonly Term[], query: string, history: readonly Term[] = []): readonly Term[] =>
  searchPreparedTerms(prepareTermsForSearch(terms), query, resolveRecentTerms(history, terms));

const term = (name: string, definition = `${name} definition`): Term => {
  return { definition, term: name };
};

describe("search query behavior", () => {
  test("an empty query returns every alphabetical glossary term", () => {
    const terms = [term("Zulu"), term("echo"), term("Delta"), term("charlie"), term("Bravo"), term("alpha")];

    expect(search(terms, "")).toEqual([
      term("alpha"),
      term("Bravo"),
      term("charlie"),
      term("Delta"),
      term("echo"),
      term("Zulu"),
    ]);
  });

  test("trims the query and matches ordinary, mixed-case, and multiword prefixes", () => {
    const terms = [term("Application Programming Interface"), term("API"), term("Architecture")];

    expect(search(terms, "  application proG  ")).toEqual([term("Application Programming Interface")]);
  });

  test("never searches definition content", () => {
    const terms = [term("ADR", "Application Programming Interface")];

    expect(search(terms, "Application")).toEqual([]);
  });
});

describe("fuzzy name search", () => {
  test.each(["  KuBeRnEtS ", "kbrnts", "kubernwtes", "kubernetse", "kubernetess"])(
    "finds Kubernetes for %s",
    (query) => {
      const kubernetes = term("Kubernetes");
      const terms = [term("Cluster", "Kubernetes"), kubernetes];
      expect(search(terms, query)).toEqual([kubernetes]);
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
    const result = search(terms, "api", [terms[0]]);
    expect(result).toEqual([
      first,
      second,
      term("API A"),
      term("API Z"),
      term("xAPI"),
      term("AbPI"),
      term("AxPI"),
      term("A long PI"),
    ]);
    expect(result[0]).toBe(first);
    expect(result[1]).toBe(second);
  });

  test("keeps accents significant in partial and mistyped names", () => {
    const terms = [term("café"), term("cafe"), term("cafe\u0301")];
    expect(search(terms, "CE\u0301")).toEqual([terms[0], terms[2]]);
    expect(search(terms, "cafe")).toEqual([terms[1]]);
  });
});

describe("search Unicode and complete results", () => {
  test("is accent-sensitive while matching canonically equivalent Unicode", () => {
    const terms = [term("eclair"), term("éclair")];

    expect(search(terms, "e")).toEqual([term("eclair")]);
    expect(search(terms, "e\u0301c")).toEqual([term("éclair")]);
  });

  test("handles Unicode case variants without treating accents as case", () => {
    expect(search([term("ΟΣ")], "οσ")).toEqual([term("ΟΣ")]);
    expect(search([term("Istanbul"), term("İstanbul")], "i")).toEqual([term("Istanbul")]);
  });

  test("matches normalized code-point prefixes inside multi-code-point graphemes", () => {
    expect(search([term("👩‍💻 Developer")], "👩")).toEqual([term("👩‍💻 Developer")]);
    expect(search([term("क्षत्र")], "क")).toEqual([term("क्षत्र")]);
  });

  test("returns every prefix match instead of truncating to five", () => {
    const all = ["A07", "A06", "A05", "A04", "A03", "A02", "A01"].map((name) => term(name));
    const alphabetical = [...all].reverse();

    expect(search(all, "a")).toEqual(alphabetical);
  });

  test("treats a whitespace-only query as empty", () => {
    expect(search([term("Beta"), term("Alpha")], " \t ")).toEqual([term("Alpha"), term("Beta")]);
  });
});

describe("recent terms", () => {
  test("uses current definitions in the recent-first portion", () => {
    expect(search([term("Alpha"), term("Zulu", "Updated")], "", [term("Zulu")])).toEqual([
      term("Zulu", "Updated"),
      term("Alpha"),
    ]);
  });

  test("places every current recent term before the remaining alphabetical glossary", () => {
    const all = ["A07", "A06", "A05", "A04", "A03", "A02", "A01"].map((name) => term(name));

    expect(search(all, " ", [term("A07"), term("A02"), term("Deleted")])).toEqual([
      term("A07"),
      term("A02"),
      term("A01"),
      term("A03"),
      term("A04"),
      term("A05"),
      term("A06"),
    ]);
  });

  test("falls back alphabetically when all history entries are stale", () => {
    expect(search([term("Zulu"), term("Alpha")], "", [term("Deleted")])).toEqual([term("Alpha"), term("Zulu")]);
  });

  test("does not duplicate equivalent current recent names", () => {
    expect(search([term("Résumé"), term("Zulu")], "", [term("résumé"), term("RÉSUMÉ"), term("Zulu")])).toEqual([
      term("Résumé"),
      term("Zulu"),
    ]);
  });

  test("keeps typed prefix matches alphabetical regardless of history", () => {
    expect(search([term("API"), term("ADR"), term("Zulu")], "a", [term("Zulu"), term("API")])).toEqual([
      term("ADR"),
      term("API"),
    ]);
  });
});

test("keeps every sibling visible when an identical entry is recent", () => {
  const first = term("API", "Same");
  const second = term("API", "Same");
  const entries = [first, second, term("Alpha")];
  const result = search(entries, "", [second]);
  expect(result).toHaveLength(3);
  expect(result[0]).toBe(second);
  expect(result.filter((entry) => entry.term === "API")).toHaveLength(2);
});

describe("prepared search across glossary sizes", () => {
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

  test.each([10, 500, 1_000])(
    "preserves duplicate identity and ranking across queries with %i loaded terms",
    (count) => {
      const recent = term("Zulu");
      const first = term("Kubernetes", "Same");
      const second = term("Kubernetes", "Same");
      const accented = term("café");
      const api = term("API");
      const controls = [first, second, recent, accented, term("Cluster", "zzqx"), api, term("AxPI")];
      const terms = [...asciiTerms(count - controls.length), ...controls];
      const prepared = prepareTermsForSearch(terms);

      expect(searchPreparedTerms(prepared, " ", [recent])[0]).toBe(recent);
      expect(searchPreparedTerms(prepared, "api")[0]).toBe(api);
      expect(searchPreparedTerms(prepared, "zzqx")).toEqual([]);
      expect(searchPreparedTerms(prepared, "cE\u0301")).toEqual([accented]);
      const partial = searchPreparedTerms(prepared, "kbrnts");
      expect(partial).toHaveLength(2);
      expect(partial[0]).toBe(first);
      expect(partial[1]).toBe(second);
    },
  );

  test("keeps canonical Unicode matches in source order", () => {
    const accents = [term("éclair", "NFC"), term("e\u0301clair", "NFD")];
    const prepared = prepareTermsForSearch([...asciiTerms(500), ...accents]);
    expect(searchPreparedTerms(prepared, "e")).toEqual([]);
    for (const query of ["é", "e\u0301c", "ÉC"]) {
      expect(searchPreparedTerms(prepared, query)).toEqual(accents);
    }
  });
});
