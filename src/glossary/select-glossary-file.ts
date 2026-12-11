import { LocalStorage } from "@raycast/api";

import { glossaryRepository } from "./glossary-repository";

const selectedFileKey = "selected-glossary-file";

export const getSelectedGlossaryFile = (): Promise<string | undefined> => LocalStorage.getItem<string>(selectedFileKey);

export const selectGlossaryFile = async (path: string, signal?: AbortSignal): Promise<void> => {
  await glossaryRepository({ path }).load(signal);
  await LocalStorage.setItem(selectedFileKey, path);
};
