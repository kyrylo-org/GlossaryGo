import { LocalStorage, getPreferenceValues } from "@raycast/api";

import { glossaryRepo } from "./glossary-repo";

const selectedFileKey = "selected-glossary-file";
const preferenceAtSelectionKey = "glossary-file-preference-at-selection";

const configuredGlossaryFile = (): string => getPreferenceValues<{ glossaryFile?: string }>().glossaryFile ?? "";

// Changing the Glossary File preference after selecting a file makes the preference win.
export const getSelectedGlossaryFile = async (): Promise<string | undefined> => {
  const [path, preferenceAtSelection] = await Promise.all([
    LocalStorage.getItem<string>(selectedFileKey),
    LocalStorage.getItem<string>(preferenceAtSelectionKey),
  ]);
  if ((preferenceAtSelection ?? "") !== configuredGlossaryFile()) {
    return;
  }
  return path;
};

export const selectGlossaryFile = async (path: string, signal?: AbortSignal): Promise<void> => {
  await glossaryRepo({ path }).load(signal);
  await LocalStorage.setItem(preferenceAtSelectionKey, configuredGlossaryFile());
  await LocalStorage.setItem(selectedFileKey, path);
};
