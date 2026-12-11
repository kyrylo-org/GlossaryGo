import type { Term } from "../glossary/glossary-types";
import { isExistingGlossaryFile, resolveRevealGlossaryPath } from "./glossary-paths";
import { loadGlossary, loadGlossarySource } from "./load-glossary";
import { saveGlossaryChange } from "./save-glossary-change";
import type { SaveOptions } from "./write-glossary-file";

export type GlossaryLocation = SaveOptions & Readonly<{ path: string }>;

export type GlossaryRepo = Readonly<{
  add: (term: Term) => Promise<void>;
  delete: (original: Term) => Promise<void>;
  edit: (original: Term, term: Term) => Promise<void>;
  exists: () => boolean;
  load: (signal?: AbortSignal) => Promise<readonly Term[]>;
  loadSource: (signal?: AbortSignal) => Promise<string>;
  path: string;
  revealPath: () => string;
}>;

export const glossaryRepo = ({ createParent = false, path }: GlossaryLocation): GlossaryRepo => ({
  add: async (term) => saveGlossaryChange(path, { term, type: "add" }, { createParent }),
  delete: async (original) => saveGlossaryChange(path, { original, type: "delete" }),
  edit: async (original, term) => saveGlossaryChange(path, { original, term, type: "edit" }),
  exists: () => isExistingGlossaryFile(path),
  load: async (signal) => loadGlossary(path, signal),
  loadSource: async (signal) => loadGlossarySource(path, signal),
  path,
  revealPath: () => resolveRevealGlossaryPath(path),
});
