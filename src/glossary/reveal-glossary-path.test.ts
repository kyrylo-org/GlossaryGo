import { afterEach, describe, expect, test } from "vitest";
import { dirname } from "node:path";

import { createTemporaryPath, removeTemporaryDirectories, writeGlossary } from "./glossary-test-utils";
import { glossaryRepo } from "../glossary-repo/glossary-repo";

afterEach(removeTemporaryDirectories);

describe("glossaryRepo revealPath", () => {
  test("reveals an existing glossary file", async () => {
    const path = await writeGlossary("terms: []\n");

    expect(glossaryRepo({ path }).revealPath()).toBe(path);
  });

  test("reveals the nearest existing ancestor before first creation", async () => {
    const path = await createTemporaryPath("support/glossary.yaml");

    expect(glossaryRepo({ path }).revealPath()).toBe(dirname(dirname(path)));
  });
});
