import { LocalStorage, getPreferenceValues } from "@raycast/api";

import { throwIfGlossaryLoadCancelled } from "../glossary/glossary-load-cancellation";
import { glossaryRepo } from "./glossary-repo";
import { hasGlossaryExtension } from "./has-glossary-extension";

const selectionKey = "glossary-file-selection";
export const readGlossaryFilePreference = (): string | undefined =>
  getPreferenceValues<{ glossaryFile?: string }>().glossaryFile;

const configuredGlossaryFile = (): string => readGlossaryFilePreference() ?? "";

type Selection = Readonly<{ path: string | undefined; preference: string }>;

const parseSelection = (stored: LocalStorage.Value): Selection => {
  let selection: unknown;
  try {
    selection = typeof stored === "string" ? JSON.parse(stored) : null;
  } catch {
    throw new Error("Invalid Glossary File selection");
  }
  if (
    !selection ||
    typeof selection !== "object" ||
    !("version" in selection) ||
    selection.version !== 1 ||
    !("path" in selection) ||
    typeof selection.path !== "string" ||
    !hasGlossaryExtension(selection.path) ||
    !("preference" in selection) ||
    typeof selection.preference !== "string"
  ) {
    throw new Error("Invalid Glossary File selection");
  }
  return { path: selection.path, preference: selection.preference };
};

const readLegacySelection = async (): Promise<Selection> => {
  const [path, preference] = await Promise.all([
    LocalStorage.getItem<string>("selected-glossary-file"),
    LocalStorage.getItem<string>("glossary-file-preference-at-selection"),
  ]);
  return { path, preference: preference ?? "" };
};

export const getSelectedGlossaryFile = async (): Promise<string | undefined> => {
  const stored = await LocalStorage.getItem(selectionKey);
  const selection = typeof stored === "undefined" ? await readLegacySelection() : parseSelection(stored);
  if (selection.preference === configuredGlossaryFile()) {
    return selection.path;
  }
};

export const selectGlossaryFile = async (path: string, signal?: AbortSignal): Promise<void> => {
  await glossaryRepo({ path }).load(signal);
  throwIfGlossaryLoadCancelled(signal);
  await LocalStorage.setItem(selectionKey, JSON.stringify({ path, preference: configuredGlossaryFile(), version: 1 }));
};
