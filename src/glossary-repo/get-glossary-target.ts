import { environment, getPreferenceValues } from "@raycast/api";

import { resolveGlossaryTarget } from "./resolve-glossary-target";
import type { GlossaryTarget } from "../glossary/glossary-target";

import { getSelectedGlossaryFile } from "./select-glossary-file";

type GlossaryPreferences = Readonly<{
  glossaryFile?: string;
}>;

export type EffectiveGlossaryTarget = GlossaryTarget & Readonly<{ source: "selected" | "preference" | "default" }>;

export const getGlossaryTarget = async (): Promise<EffectiveGlossaryTarget> => {
  const selectedPath = await getSelectedGlossaryFile();
  if (selectedPath) {
    return { createParent: false, path: selectedPath, source: "selected" };
  }
  const { glossaryFile } = getPreferenceValues<GlossaryPreferences>();
  return {
    ...resolveGlossaryTarget(environment.supportPath, glossaryFile),
    source: glossaryFile ? "preference" : "default",
  };
};
