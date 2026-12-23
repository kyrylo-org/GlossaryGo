import { statSync } from "node:fs";
import { dirname } from "node:path";

import { hasFileSystemCode } from "./glossary-file-errors";

export const hasGlossaryExtension = (path: string): boolean => path.endsWith(".yaml") || path.endsWith(".yml");

export const isExistingGlossaryFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

export const resolveRevealGlossaryPath = (glossaryFile: string): string => {
  let revealPath = glossaryFile;
  for (;;) {
    try {
      statSync(revealPath);
      return revealPath;
    } catch (error: unknown) {
      const parent = dirname(revealPath);
      if (!hasFileSystemCode(error, "ENOENT") || parent === revealPath) {
        throw error;
      }
      revealPath = parent;
    }
  }
};
