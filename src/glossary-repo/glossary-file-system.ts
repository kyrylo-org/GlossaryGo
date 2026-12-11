import { constants } from "node:fs";
import { access, chmod, lstat, mkdir, open, rename, unlink, type FileHandle } from "node:fs/promises";

import {
  createFileChangedError,
  createUnsupportedWriteTargetError,
  createUnwritableError,
} from "../glossary/glossary-error";
import { toGlossaryFileError } from "./glossary-file-errors";
import {
  metadataMatches,
  toMetadata,
  type GlossaryFileMetadata,
  type GlossaryFileSnapshot,
} from "./glossary-file-snapshot";
import { decodeGlossaryBytes, readGlossaryBytes } from "./read-glossary-bytes";

const fileOperations = {
  checkWriteAccess: async (path: string): Promise<void> => access(path, constants.W_OK),
  chmod,
  close: async (handle: FileHandle): Promise<void> => handle.close(),
  createDirectory: async (path: string): Promise<void> => mkdir(path, { mode: 0o700 }),
  createExclusive: async (path: string): Promise<FileHandle> => open(path, "wx", 0o600),
  flush: async (handle: FileHandle): Promise<void> => handle.sync(),
  open: async (path: string): Promise<FileHandle> => open(path, "r"),
  remove: unlink,
  rename,
  write: async (handle: FileHandle, source: string): Promise<void> => handle.writeFile(source, "utf8"),
};

export const inspectWriteTarget = async (path: string): Promise<GlossaryFileMetadata> => {
  try {
    const stats = await lstat(path, { bigint: true });
    if (!stats.isFile() || stats.isSymbolicLink() || stats.nlink !== 1n) {
      throw createUnsupportedWriteTargetError();
    }
    if ((stats.mode & 0o222n) === 0n) {
      throw createUnwritableError();
    }
    try {
      await fileOperations.checkWriteAccess(path);
    } catch {
      throw createUnwritableError();
    }
    return toMetadata(stats);
  } catch (error: unknown) {
    throw toGlossaryFileError(error);
  }
};

const readSnapshot = async (path: string): Promise<GlossaryFileSnapshot> => {
  const inspectedMetadata = await inspectWriteTarget(path);
  let handle: FileHandle | undefined;
  try {
    handle = await open(path, "r");
    const beforeRead = toMetadata(await handle.stat({ bigint: true }));
    if (!metadataMatches(inspectedMetadata, beforeRead)) {
      throw createFileChangedError();
    }
    const bytes = await readGlossaryBytes(handle, beforeRead.size);
    const afterRead = toMetadata(await handle.stat({ bigint: true }));
    if (!metadataMatches(beforeRead, afterRead)) {
      throw createFileChangedError();
    }
    return { bytes, metadata: afterRead, source: decodeGlossaryBytes(bytes) };
  } catch (error: unknown) {
    throw toGlossaryFileError(error);
  } finally {
    await handle?.close().catch(() => null);
  }
};

// Exported so tests can inject individual file-system failures.
export const glossaryFileSystem = Object.assign(fileOperations, { readSnapshot });
