import { afterEach, expect, test, vi } from "vitest";
import { chmod, link, mkdir, readFile, readdir, rename, stat, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import {
  createFileChangedError,
  createMissingError,
  createMissingParentError,
  createUnreadableError,
  createUnsupportedWriteTargetError,
  createUnwritableError,
  GlossaryError,
} from "./glossary-error";
import type { GlossaryFileSnapshot } from "../glossary-repo/glossary-file-snapshot";
import {
  createTemporaryPath,
  loadGlossary,
  removeTemporaryDirectories,
  saveGlossaryChange,
  writeGlossary,
} from "./glossary-test-utils";
import { glossaryFileSystem } from "../glossary-repo/glossary-file-system";

const api = { definition: "Interface", term: "API" };
const addApi = { term: api, type: "add" } as const;
const addAdr = { term: { definition: "Decision record", term: "ADR" }, type: "add" } as const;
const addHttp = { term: { definition: "Transfer protocol", term: "HTTP" }, type: "add" } as const;
const apiSource = "terms:\n  - term: API\n    definition: Interface\n";

afterEach(async () => {
  vi.restoreAllMocks();
  await removeTemporaryDirectories();
});

const expectUntouched = async (path: string, original: Buffer, directory = ["glossary.yaml"]): Promise<void> => {
  await expect(readFile(path)).resolves.toEqual(original);
  await expect(readdir(dirname(path))).resolves.toEqual(directory);
};

const mockSecondSnapshot = (
  replace: (path: string, readSnapshot: typeof glossaryFileSystem.readSnapshot) => Promise<GlossaryFileSnapshot>,
): void => {
  const { readSnapshot } = glossaryFileSystem;
  vi.spyOn(glossaryFileSystem, "readSnapshot")
    .mockImplementationOnce(readSnapshot)
    .mockImplementationOnce(async (path) => replace(path, readSnapshot));
};

test("saves to a custom .yml file", async () => {
  const path = await writeGlossary("terms: []\n", "vocabulary.yml");
  await saveGlossaryChange(path, addApi);
  await expect(loadGlossary(path)).resolves.toEqual([api]);
});

test("sorts added and existing terms and leaves no temporary file", async () => {
  const path = await writeGlossary(apiSource);

  await saveGlossaryChange(path, addAdr);

  await expect(loadGlossary(path)).resolves.toEqual([addAdr.term, api]);
  await expect(readdir(dirname(path))).resolves.toEqual(["glossary.yaml"]);
});

test("initializes an existing zero-byte glossary", async () => {
  const path = await writeGlossary("");
  await saveGlossaryChange(path, addApi);
  await expect(loadGlossary(path)).resolves.toEqual([api]);
});

test("creates a missing glossary with private permissions", async () => {
  const path = await createTemporaryPath("missing.yaml");
  await saveGlossaryChange(path, addApi);
  await expect(loadGlossary(path)).resolves.toEqual([api]);
  expect((await stat(path)).mode & 0o777).toBe(0o600);
});

test("creates the default support directory with private permissions", async () => {
  const path = await createTemporaryPath("support/glossary.yaml");
  await saveGlossaryChange(path, addApi, { createParent: true });
  await expect(loadGlossary(path)).resolves.toEqual([api]);
  expect((await stat(dirname(path))).mode & 0o777).toBe(0o700);
});

test("edits a selected term and preserves ordinary permission bits", async () => {
  const path = await writeGlossary(apiSource);
  await chmod(path, 0o640);
  const term = { definition: "Hypertext Transfer Protocol", term: "HTTP" };

  await saveGlossaryChange(path, { original: api, term, type: "edit" });

  await expect(loadGlossary(path)).resolves.toEqual([term]);
  expect((await stat(path)).mode & 0o777).toBe(0o640);
});

test("deletes the last term without unlinking the file, then rejects a repeat as stale", async () => {
  const path = await writeGlossary(apiSource);

  await saveGlossaryChange(path, { original: api, type: "delete" });

  await expect(loadGlossary(path)).resolves.toEqual([]);
  await expect(stat(path)).resolves.toEqual(expect.objectContaining({ nlink: 1 }));
  await expect(readdir(dirname(path))).resolves.toEqual(["glossary.yaml"]);
  await expect(saveGlossaryChange(path, { original: api, type: "delete" })).rejects.toEqual(
    expect.objectContaining({ code: "stale-term" }),
  );
});

test.each(["", "\uFEFF"])("skips replacement for an unchanged edit with source prefix %j", async (prefix) => {
  const source = `${prefix}${apiSource}  - term: HTTP\n    definition: Protocol\n`;
  const path = await writeGlossary(source);
  const before = await stat(path);

  await saveGlossaryChange(path, { original: (await loadGlossary(path))[0], term: api, type: "edit" });

  expect((await stat(path)).ino).toBe(before.ino);
  await expect(readFile(path, "utf8")).resolves.toBe(source);
});

test("retains a source BOM through additions, edits, and deletions", async () => {
  const path = await writeGlossary(`\uFEFF${apiSource}`);
  const expectBom = async (): Promise<void> => expect((await readFile(path, "utf8")).startsWith("\uFEFF")).toBe(true);

  await saveGlossaryChange(path, addHttp);
  await expectBom();
  const original = (await loadGlossary(path))[1];
  await saveGlossaryChange(path, { original, term: { definition: "Updated", term: "HTTP" }, type: "edit" });
  await expectBom();
  await saveGlossaryChange(path, { original: (await loadGlossary(path))[1], type: "delete" });
  await expectBom();
  await expect(loadGlossary(path)).resolves.toEqual([api]);
});

test("rejects a wrong extension without changing the file", async () => {
  const path = await writeGlossary("terms: []\n", "glossary.txt");
  const original = await readFile(path);

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(
    new GlossaryError("invalid-extension", "Choose a file with the .yaml or .yml extension."),
  );
  await expect(readFile(path)).resolves.toEqual(original);
});

test("rejects a symbolic-link target without changing its source file", async () => {
  const sourcePath = await writeGlossary("terms: []\n", "source.yaml");
  const path = await createTemporaryPath("glossary.yaml");
  await symlink(sourcePath, path);
  const original = await readFile(sourcePath);

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnsupportedWriteTargetError());
  await expect(readFile(sourcePath)).resolves.toEqual(original);
});

test("rejects a multiply linked target without changing either link", async () => {
  const path = await writeGlossary("terms: []\n");
  const linkedPath = join(dirname(path), "linked.yaml");
  await link(path, linkedPath);
  const original = await readFile(path);

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnsupportedWriteTargetError());
  await expect(readFile(path)).resolves.toEqual(original);
  await expect(readFile(linkedPath)).resolves.toEqual(original);
});

test("rejects a directory as an unsupported replacement target", async () => {
  const path = await createTemporaryPath("directory.yaml");
  await mkdir(path);

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnsupportedWriteTargetError());
});

test.skipIf(process.platform === "win32")("rejects a target without write permission", async () => {
  const path = await writeGlossary("terms: []\n");
  await chmod(path, 0o444);

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnwritableError());
});

test.skipIf(process.platform === "win32")("rejects a target when effective write access is denied", async () => {
  const path = await writeGlossary("terms: []\n");
  const original = await readFile(path);
  await chmod(path, 0o460);
  vi.spyOn(glossaryFileSystem, "checkWriteAccess").mockRejectedValue(
    Object.assign(new Error("EACCES: effective access denied"), { code: "EACCES" }),
  );

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnwritableError());
  await expect(readFile(path)).resolves.toEqual(original);
});

test("does not create a missing custom parent directory", async () => {
  const path = await createTemporaryPath("custom/glossary.yaml");

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createMissingParentError());
  await expect(stat(path)).rejects.toEqual(expect.objectContaining({ code: "ENOENT" }));
});

test("does not create a missing glossary for edit or delete", async () => {
  const path = await createTemporaryPath("missing.yaml");

  await expect(saveGlossaryChange(path, { original: api, term: api, type: "edit" })).rejects.toEqual(
    createMissingError(),
  );
  await expect(saveGlossaryChange(path, { original: api, type: "delete" })).rejects.toEqual(createMissingError());
  await expect(stat(path)).rejects.toEqual(expect.objectContaining({ code: "ENOENT" }));
});

test.each([
  ["invalid YAML", Buffer.from("terms: [}\n"), "invalid-yaml"],
  ["multiple YAML documents", Buffer.from("terms: []\n---\nterms: []\n"), "multiple-documents"],
  ["invalid UTF-8", Buffer.from([0x74, 0x65, 0x72, 0x6d, 0x73, 0x3a, 0x20, 0xff]), "invalid-encoding"],
  ["an oversized file", Buffer.alloc(5 * 1024 * 1024 + 1, 0x20), "too-large"],
  [
    "a candidate beyond the size limit",
    Buffer.from(
      `# ${"x".repeat(5 * 1024 * 1024 - Buffer.byteLength("# \nterms:\n  - definition: Interface\n    term: API\n") + 1)}\nterms: []\n`,
    ),
    "too-large",
  ],
])("rejects %s without changing the source bytes", async (_label, source, code) => {
  const path = await writeGlossary(source);

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(expect.objectContaining({ code }));
  await expectUntouched(path, source);
});

test.each(["write", "flush", "close", "rename"] as const)(
  "keeps the original and cleans only its temporary file when %s fails",
  async (operation) => {
    const path = await writeGlossary(
      "terms:\n  - term: Zulu\n    definition: Last\n  - term: Alpha\n    definition: First\n",
    );
    const original = await readFile(path);
    await writeFile(join(dirname(path), "keep.txt"), "keep");
    vi.spyOn(glossaryFileSystem, operation).mockRejectedValueOnce(new Error("EIO: hidden detail and Secret Term"));

    await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnwritableError());
    await expectUntouched(path, original, ["glossary.yaml", "keep.txt"]);
  },
);

test("does not obscure a write failure when temporary cleanup also fails", async () => {
  const path = await writeGlossary("terms: []\n");
  vi.spyOn(glossaryFileSystem, "write").mockRejectedValueOnce(new Error("ENOSPC: original failure"));
  vi.spyOn(glossaryFileSystem, "remove").mockRejectedValueOnce(new Error("EACCES: cleanup failure"));

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnwritableError());
});

test("removes a new glossary when its first write fails", async () => {
  const path = await createTemporaryPath("missing.yaml");
  vi.spyOn(glossaryFileSystem, "write").mockRejectedValueOnce(new Error("ENOSPC: private term data"));

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnwritableError());
  await expect(stat(path)).rejects.toEqual(expect.objectContaining({ code: "ENOENT" }));
});

test("hides raw read failures at the writer boundary", async () => {
  const path = await writeGlossary("terms: []\n");
  vi.spyOn(glossaryFileSystem, "readSnapshot").mockRejectedValueOnce(new Error("EIO: hidden detail and Secret Term"));

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnreadableError());
});

test("does not remove a pre-existing path when exclusive creation reports EEXIST", async () => {
  const path = await writeGlossary("terms: []\n");
  const preExistingBytes = Buffer.from("unrelated file bytes");
  let attemptedPath = "";
  vi.spyOn(glossaryFileSystem, "createExclusive").mockImplementation(async (temporaryPath) => {
    attemptedPath = temporaryPath;
    await writeFile(temporaryPath, preExistingBytes);
    throw Object.assign(new Error("EEXIST: temporary path already exists"), { code: "EEXIST" });
  });

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createUnwritableError());
  await expect(readFile(attemptedPath)).resolves.toEqual(preExistingBytes);
});

test.each([
  [
    "a stripped UTF-8 byte-order mark",
    Buffer.from("\uFEFFterms: []\n"),
    (snapshot: GlossaryFileSnapshot): GlossaryFileSnapshot => ({ ...snapshot, bytes: snapshot.bytes.subarray(3) }),
  ],
  [
    "changed identity metadata with matching bytes",
    Buffer.from("terms: []\n"),
    (snapshot: GlossaryFileSnapshot): GlossaryFileSnapshot => ({
      ...snapshot,
      metadata: { ...snapshot.metadata, inode: snapshot.metadata.inode + 1n },
    }),
  ],
])("rejects %s", async (_label, source, change) => {
  const path = await writeGlossary(source);
  mockSecondSnapshot(async (targetPath, readSnapshot) => change(await readSnapshot(targetPath)));

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createFileChangedError());
  await expectUntouched(path, source);
});

test("does not overwrite a file replaced by an external writer", async () => {
  const path = await writeGlossary("terms: []\n");
  const externalSource = Buffer.from("terms:\n  - term: External\n    definition: External change\n");
  mockSecondSnapshot(async (targetPath, readSnapshot) => {
    const replacementPath = join(dirname(targetPath), "external.yaml");
    await writeFile(replacementPath, externalSource);
    await rename(replacementPath, targetPath);
    return readSnapshot(targetPath);
  });

  await expect(saveGlossaryChange(path, addApi)).rejects.toEqual(createFileChangedError());
  await expectUntouched(path, externalSource);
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
