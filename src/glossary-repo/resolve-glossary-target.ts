import { statSync } from "node:fs";
import { join } from "node:path";

import type { GlossaryTarget } from "../glossary/glossary-target";
import { hasGlossaryExtension } from "../glossary/has-glossary-extension";

export const resolveGlossaryTarget = (supportPath: string, glossaryLocation?: string): GlossaryTarget => {
  if (!glossaryLocation) {
    return { createParent: true, path: join(supportPath, "glossary.yaml") };
  }
  try {
    return {
      createParent: false,
      path: statSync(glossaryLocation).isDirectory() ? join(glossaryLocation, "glossary.yaml") : glossaryLocation,
    };
  } catch {
    return {
      createParent: false,
      path: hasGlossaryExtension(glossaryLocation) ? glossaryLocation : join(glossaryLocation, "glossary.yaml"),
    };
  }
};
