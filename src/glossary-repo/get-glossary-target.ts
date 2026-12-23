import { environment } from "@raycast/api";

import { resolveGlossaryTarget } from "./resolve-glossary-target";
import type { GlossaryTarget } from "../glossary/glossary-target";
import { getSelectedGlossaryFile, readGlossaryFilePreference } from "./select-glossary-file";

export type EffectiveGlossaryTarget = GlossaryTarget & Readonly<{ source: "selected" | "preference" | "default" }>;

export const getGlossaryTarget = async (): Promise<EffectiveGlossaryTarget> => {
  const selectedPath = await getSelectedGlossaryFile();
  if (selectedPath) {
    return { createParent: false, path: selectedPath, source: "selected" };
  }
  const glossaryFile = readGlossaryFilePreference();
  return {
    ...resolveGlossaryTarget(environment.supportPath, glossaryFile),
    source: glossaryFile ? "preference" : "default",
  };
};
