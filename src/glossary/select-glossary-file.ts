import { LocalStorage } from "@raycast/api";

import { glossaryRepo } from "../glossary-repo/glossary-repo";

const selectedFileKey = "selected-glossary-file";

export const getSelectedGlossaryFile = (): Promise<string | undefined> => LocalStorage.getItem<string>(selectedFileKey);

export const selectGlossaryFile = async (path: string, signal?: AbortSignal): Promise<void> => {
  await glossaryRepo({ path }).load(signal);
  await LocalStorage.setItem(selectedFileKey, path);
};
