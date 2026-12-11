import { randomUUID } from "node:crypto";
import type { FileHandle } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import { applyGlossaryChange, type GlossaryChange } from "../glossary/apply-glossary-change";
import {
  createFileChangedError,
  createMissingError,
  createMissingParentError,
  createUnreadableError,
  createUnwritableError,
  GlossaryError,
} from "../glossary/glossary-error";
import { hasFileSystemCode } from "../glossary/has-file-system-code";
import { snapshotMatches, type GlossaryFileSnapshot } from "./glossary-file-snapshot";
import { glossaryFileSystem } from "./glossary-file-system";

const emptyGlossarySource = "terms: []\n";

export type SaveOptions = Readonly<{
  createParent?: boolean;
}>;

const createTemporaryPath = (path: string): string => join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`);

const closeAndRemoveTemporary = async (handle: FileHandle | null, temporaryPath: string | null): Promise<void> => {
  if (handle !== null) {
    await glossaryFileSystem.close(handle).catch(() => null);
  }
  if (temporaryPath !== null) {
    await glossaryFileSystem.remove(temporaryPath).catch(() => null);
  }
};

const writeAndClose = async (handle: FileHandle, source: string): Promise<void> => {
  await glossaryFileSystem.write(handle, source);
  await glossaryFileSystem.flush(handle);
  await glossaryFileSystem.close(handle);
};

export const replaceExisting = async (path: string, change: GlossaryChange): Promise<void> => {
  let original: GlossaryFileSnapshot;
  try {
    original = await glossaryFileSystem.readSnapshot(path);
  } catch (error: unknown) {
    throw error instanceof GlossaryError ? error : createUnreadableError();
  }
  const source = original.bytes.byteLength === 0 && change.type === "add" ? emptyGlossarySource : original.source;
  const candidate = applyGlossaryChange(source, change);
  if (candidate === original.source) {
    return;
  }

  let handle: FileHandle | null = null;
  let temporaryPath: string | null = null;
  try {
    const attemptedTemporaryPath = createTemporaryPath(path);
    handle = await glossaryFileSystem.createExclusive(attemptedTemporaryPath);
    temporaryPath = attemptedTemporaryPath;
    await writeAndClose(handle, candidate);
    handle = null;
    await glossaryFileSystem.chmod(temporaryPath, Number(original.metadata.mode & 0o777n));

    let current: GlossaryFileSnapshot;
    try {
      current = await glossaryFileSystem.readSnapshot(path);
    } catch {
      throw createFileChangedError();
    }
    if (!snapshotMatches(original, current)) {
      throw createFileChangedError();
    }

    await glossaryFileSystem.rename(temporaryPath, path);
    temporaryPath = null;
  } catch (error: unknown) {
    await closeAndRemoveTemporary(handle, temporaryPath);
    throw error instanceof GlossaryError ? error : createUnwritableError();
  }
};

const createParentDirectory = async (path: string): Promise<void> => {
  try {
    await glossaryFileSystem.createDirectory(dirname(path));
  } catch (error: unknown) {
    if (!hasFileSystemCode(error, "EEXIST")) {
      throw createUnwritableError();
    }
  }
};

export const createInitialGlossary = async (
  path: string,
  change: GlossaryChange,
  options: SaveOptions,
): Promise<void> => {
  if (change.type !== "add") {
    throw createMissingError();
  }
  const candidate = applyGlossaryChange(emptyGlossarySource, change);
  if (options.createParent === true) {
    await createParentDirectory(path);
  }

  let created = false;
  let handle: FileHandle | null = null;
  try {
    handle = await glossaryFileSystem.createExclusive(path);
    created = true;
    await writeAndClose(handle, candidate);
    handle = null;
  } catch (error: unknown) {
    await closeAndRemoveTemporary(handle, created ? path : null);
    if (hasFileSystemCode(error, "ENOENT") || hasFileSystemCode(error, "ENOTDIR")) {
      throw createMissingParentError();
    }
    throw createUnwritableError();
  }
};
