import { LocalStorage, getPreferenceValues } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { getGlossaryTarget } from "./get-glossary-target";
import { removeTemporaryDirectories, writeGlossary } from "../glossary/glossary-test-utils";
import { selectGlossaryFile } from "./select-glossary-file";

beforeEach(async () => {
  await LocalStorage.clear();
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: "/legacy/glossary.yaml" });
});
afterEach(removeTemporaryDirectories);

describe("effective Glossary File selection", () => {
  test("retains the configured glossary until an existing file is explicitly activated", async () => {
    expect(await getGlossaryTarget()).toEqual({
      createParent: false,
      path: "/legacy/glossary.yaml",
      source: "preference",
    });
    const path = await writeGlossary("terms: []\n", "vocabulary.yml");
    await selectGlossaryFile(path);
    expect(await getGlossaryTarget()).toEqual({ createParent: false, path, source: "selected" });
  });

  test("uses the configured glossary again once the preference changes after a selection", async () => {
    await selectGlossaryFile(await writeGlossary("terms: []\n", "vocabulary.yml"));
    vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: "/changed/glossary.yaml" });
    expect(await getGlossaryTarget()).toEqual({
      createParent: false,
      path: "/changed/glossary.yaml",
      source: "preference",
    });
  });
});
