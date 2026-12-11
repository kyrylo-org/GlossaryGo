import { statSync } from "node:fs";
import { dirname } from "node:path";

import { hasFileSystemCode } from "./has-file-system-code";

export const resolveRevealGlossaryPath = (glossaryFile: string): string => {
  let revealPath = glossaryFile;
  for (;;) {
    try {
      statSync(revealPath);
      return revealPath;
    } catch (error: unknown) {
      if (!hasFileSystemCode(error, "ENOENT")) {
        throw error;
      }
      const parent = dirname(revealPath);
      if (parent === revealPath) {
        throw error;
      }
      revealPath = parent;
    }
  }
};
