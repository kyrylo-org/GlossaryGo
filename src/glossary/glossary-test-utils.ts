import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { GlossaryChange } from "./apply-glossary-change";
import { glossaryRepository } from "./glossary-repository";
import type { Term } from "./glossary-types";

const temporaryDirectories: string[] = [];

export const createTemporaryPath = async (filename: string): Promise<string> => {
  const directory = await mkdtemp(join(tmpdir(), "glossarygo-"));
  temporaryDirectories.push(directory);
  return join(directory, filename);
};

export const writeGlossary = async (contents: string | Uint8Array, filename = "glossary.yaml"): Promise<string> => {
  const path = await createTemporaryPath(filename);
  await writeFile(path, contents);
  return path;
};

export const removeTemporaryDirectories = async (): Promise<void> => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { force: true, recursive: true })));
};

export const loadGlossary = async (path: string, signal?: AbortSignal): Promise<readonly Term[]> =>
  glossaryRepository({ path }).load(signal);

export const saveGlossaryChange = async (
  path: string,
  change: GlossaryChange,
  options: Readonly<{ createParent?: boolean }> = {},
): Promise<void> => {
  const glossary = glossaryRepository({ path, ...options });
  switch (change.type) {
    case "add": {
      return glossary.add(change.term);
    }
    case "edit": {
      return glossary.edit(change.original, change.term);
    }
    case "delete": {
      return glossary.delete(change.original);
    }
  }
};
