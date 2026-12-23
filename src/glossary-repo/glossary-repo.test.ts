import { afterEach, expect, test } from "vitest";

import { createTemporaryPath, removeTemporaryDirectories } from "../test/glossary-test-utils";
import { glossaryRepo } from "./glossary-repo";

afterEach(removeTemporaryDirectories);

test("binds all operations to the chosen file and creates its parent on add", async () => {
  const path = await createTemporaryPath("support/glossary.yaml");
  const glossary = glossaryRepo({ createParent: true, path });
  const original = { definition: "Interface", term: "API" };
  const updated = { ...original, definition: "Application programming interface" };

  await glossary.add(original);
  await expect(glossary.load()).resolves.toEqual([original]);
  await glossary.edit(original, updated);
  await expect(glossary.loadSource()).resolves.toContain(updated.definition);
  await glossary.delete(updated);
  await expect(glossaryRepo({ path }).load()).resolves.toEqual([]);
});

test("passes load cancellation through the repository", async () => {
  const glossary = glossaryRepo({ path: await createTemporaryPath("missing.yaml") });
  const signal = AbortSignal.abort();
  await expect(glossary.load(signal)).rejects.toMatchObject({ name: "AbortError" });
  await expect(glossary.loadSource(signal)).rejects.toMatchObject({ name: "AbortError" });
});
