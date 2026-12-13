import { getEntryIdentity } from "../../glossary/entry-identity";
import type { Term } from "../../glossary/glossary-types";

export type SearchRow = Readonly<{ id: string; subtitle: string; term: Term }>;

export const toSearchRow = (term: Term, index: number): SearchRow => {
  const identity = getEntryIdentity(term);
  if (!identity || identity.equivalentCount < 2) {
    return { id: identity?.id ?? String(index), subtitle: "", term };
  }
  const preview = term.definition.replaceAll(/\s+/gu, " ").trim().slice(0, 100);
  return { id: identity.id, subtitle: `Entry ${identity.index + 1} · ${preview}`, term };
};
