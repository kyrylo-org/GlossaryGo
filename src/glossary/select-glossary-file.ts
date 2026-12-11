import { LocalStorage } from "@raycast/api";

import { loadGlossary } from "./glossary";

const selectedFileKey = "selected-glossary-file";

export const getSelectedGlossaryFile = (): Promise<string | undefined> => LocalStorage.getItem<string>(selectedFileKey);

export const selectGlossaryFile = async (path: string, signal?: AbortSignal): Promise<void> => {
  await loadGlossary(path, signal);
  await LocalStorage.setItem(selectedFileKey, path);
};
