import { afterEach, expect, test, vi } from "vitest";
import { createTemporaryPath, removeTemporaryDirectories, writeGlossary } from "../test/glossary-test-utils";
import { loadGlossary } from "./load-glossary";
import { saveGlossaryChange } from "./save-glossary-change";
import { glossaryFileSystem } from "./glossary-file-system";

const api = { definition: "Interface", term: "API" };
const addAdr = { term: { definition: "Decision record", term: "ADR" }, type: "add" } as const;
const addHttp = { term: { definition: "Transfer protocol", term: "HTTP" }, type: "add" } as const;
const apiSource = "terms:\n  - term: API\n    definition: Interface\n";

afterEach(async () => {
  vi.restoreAllMocks();
  await removeTemporaryDirectories();
});

test.each([
  ["an existing", (): Promise<string> => writeGlossary("terms: []\n")],
  ["a missing", (): Promise<string> => createTemporaryPath("missing.yaml")],
])("retains additions submitted concurrently to %s glossary", async (_label, createPath) => {
  const path = await createPath();

  await Promise.all([saveGlossaryChange(path, addAdr), saveGlossaryChange(path, addHttp)]);

  await expect(loadGlossary(path)).resolves.toEqual([addAdr.term, addHttp.term]);
});

test("rejects a queued delete whose selected snapshot was edited", async () => {
  const path = await writeGlossary(apiSource);
  const updated = { definition: "Updated interface", term: "API" };
  const edit = saveGlossaryChange(path, { original: api, term: updated, type: "edit" });
  const deletion = saveGlossaryChange(path, { original: api, type: "delete" });

  await expect(edit).resolves.toBeUndefined();
  await expect(deletion).rejects.toEqual(expect.objectContaining({ code: "stale-term" }));
  await expect(loadGlossary(path)).resolves.toEqual([updated]);
});

test("rejects a queued edit whose selected snapshot was deleted", async () => {
  const path = await writeGlossary(apiSource);
  const deletion = saveGlossaryChange(path, { original: api, type: "delete" });
  const edit = saveGlossaryChange(path, {
    original: api,
    term: { definition: "Updated interface", term: "API" },
    type: "edit",
  });

  await expect(deletion).resolves.toBeUndefined();
  await expect(edit).rejects.toEqual(expect.objectContaining({ code: "stale-term" }));
  await expect(loadGlossary(path)).resolves.toEqual([]);
});

test("continues with the next queued save after a failed save", async () => {
  const path = await writeGlossary("terms: []\n");
  vi.spyOn(glossaryFileSystem, "write").mockRejectedValueOnce(new Error("ENOSPC: first save fails"));
  const first = saveGlossaryChange(path, addAdr);
  const second = saveGlossaryChange(path, addHttp);

  await expect(first).rejects.toEqual(expect.objectContaining({ code: "unwritable" }));
  await expect(second).resolves.toBeUndefined();
  await expect(loadGlossary(path)).resolves.toEqual([addHttp.term]);
});
