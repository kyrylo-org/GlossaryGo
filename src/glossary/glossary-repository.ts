import { randomUUID } from "node:crypto";
import { constants, statSync, type BigIntStats } from "node:fs";
import { access, chmod, lstat, mkdir, open, rename, unlink, type FileHandle } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { TextDecoder } from "node:util";

import { MAXIMUM_GLOSSARY_BYTES } from "../constants";
import { applyGlossaryChange, type GlossaryChange } from "./apply-glossary-change";
import { parseGlossarySource } from "./glossary";
import {
  createFileChangedError,
  createMissingError,
  createMissingParentError,
  createUnreadableError,
  createUnsupportedWriteTargetError,
  createUnwritableError,
  GlossaryError,
} from "./glossary-error";
import { isGlossaryLoadCancelledError, throwIfGlossaryLoadCancelled } from "./glossary-load-cancellation";
import type { GlossaryTarget } from "./glossary-target";
import type { Term } from "./glossary-types";
import { hasFileSystemCode } from "./has-file-system-code";
import { hasGlossaryExtension } from "./has-glossary-extension";

const readChunkBytes = 64 * 1024;
const emptyGlossarySource = "terms: []\n";
const pendingSaves = new Map<string, Promise<void>>();

type GlossaryFileMetadata = Readonly<{
  changedNanoseconds: bigint;
  device: bigint;
  inode: bigint;
  links: bigint;
  mode: bigint;
  modifiedNanoseconds: bigint;
  size: bigint;
}>;

type GlossaryFileSnapshot = Readonly<{
  bytes: Buffer;
  metadata: GlossaryFileMetadata;
  source: string;
}>;

type SaveOptions = Readonly<{
  createParent?: boolean;
}>;

export type GlossaryLocation = SaveOptions & Readonly<{ path: string }>;

export type GlossaryRepository = Readonly<{
  add: (term: Term) => Promise<void>;
  delete: (original: Term) => Promise<void>;
  edit: (original: Term, term: Term) => Promise<void>;
  exists: () => boolean;
  load: (signal?: AbortSignal) => Promise<readonly Term[]>;
  loadSource: (signal?: AbortSignal) => Promise<string>;
  path: string;
  revealPath: () => string;
}>;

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

const invalidExtensionError = (): GlossaryError =>
  new GlossaryError("invalid-extension", "Choose a file with the .yaml or .yml extension.");

const toGlossaryFileError = (error: unknown): unknown => {
  if (error instanceof GlossaryError || isGlossaryLoadCancelledError(error)) {
    return error;
  }
  return hasFileSystemCode(error, "ENOENT") ? createMissingError() : createUnreadableError();
};

const readGlossaryBytes = async (handle: FileHandle, size: bigint, signal?: AbortSignal): Promise<Buffer> => {
  throwIfGlossaryLoadCancelled(signal);
  if (size > BigInt(MAXIMUM_GLOSSARY_BYTES)) {
    throw new GlossaryError("too-large", "The glossary file is larger than 5 MiB.");
  }

  const chunks: Buffer[] = [];
  let totalBytes = 0;
  while (totalBytes <= MAXIMUM_GLOSSARY_BYTES) {
    throwIfGlossaryLoadCancelled(signal);
    const bytesRemaining = MAXIMUM_GLOSSARY_BYTES + 1 - totalBytes;
    const chunk = Buffer.allocUnsafe(Math.min(readChunkBytes, bytesRemaining));
    const { bytesRead } = await handle.read(chunk, 0, chunk.byteLength, null);
    throwIfGlossaryLoadCancelled(signal);
    if (bytesRead === 0) {
      break;
    }
    chunks.push(chunk.subarray(0, bytesRead));
    totalBytes += bytesRead;
  }

  if (totalBytes > MAXIMUM_GLOSSARY_BYTES) {
    throw new GlossaryError("too-large", "The glossary file is larger than 5 MiB.");
  }

  return Buffer.concat(chunks, totalBytes);
};

const decodeGlossaryBytes = (bytes: Buffer): string => {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new GlossaryError("invalid-encoding", "The glossary file must use valid UTF-8.");
  }
};

const toMetadata = (stats: BigIntStats): GlossaryFileMetadata => ({
  changedNanoseconds: stats.ctimeNs,
  device: stats.dev,
  inode: stats.ino,
  links: stats.nlink,
  mode: stats.mode,
  modifiedNanoseconds: stats.mtimeNs,
  size: stats.size,
});

const metadataMatches = (left: GlossaryFileMetadata, right: GlossaryFileMetadata): boolean =>
  left.changedNanoseconds === right.changedNanoseconds &&
  left.device === right.device &&
  left.inode === right.inode &&
  left.links === right.links &&
  left.mode === right.mode &&
  left.modifiedNanoseconds === right.modifiedNanoseconds &&
  left.size === right.size;

const inspectWriteTarget = async (path: string): Promise<GlossaryFileMetadata> => {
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

const loadGlossarySource = async (path: string, signal?: AbortSignal): Promise<string> => {
  throwIfGlossaryLoadCancelled(signal);
  if (!hasGlossaryExtension(path)) {
    throw invalidExtensionError();
  }

  let handle: FileHandle | undefined;
  let bytes: Buffer;
  try {
    handle = await glossaryFileSystem.open(path);
    const fileStats = await handle.stat();
    if (!fileStats.isFile()) {
      throw createUnreadableError();
    }
    bytes = await readGlossaryBytes(handle, BigInt(fileStats.size), signal);
  } catch (error: unknown) {
    throw toGlossaryFileError(error);
  } finally {
    await handle?.close().catch(() => null);
  }
  const source = decodeGlossaryBytes(bytes);
  throwIfGlossaryLoadCancelled(signal);
  return source;
};

const loadGlossary = async (path: string, signal?: AbortSignal): Promise<readonly Term[]> =>
  parseGlossarySource(await loadGlossarySource(path, signal));

const snapshotMatches = (left: GlossaryFileSnapshot, right: GlossaryFileSnapshot): boolean =>
  metadataMatches(left.metadata, right.metadata) && left.bytes.equals(right.bytes);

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

const replaceExisting = async (path: string, change: GlossaryChange): Promise<void> => {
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

const createInitialGlossary = async (path: string, change: GlossaryChange, options: SaveOptions): Promise<void> => {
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

const saveOnce = async (path: string, change: GlossaryChange, options: SaveOptions): Promise<void> => {
  try {
    await inspectWriteTarget(path);
  } catch (error: unknown) {
    if (error instanceof GlossaryError && error.code === "missing") {
      return createInitialGlossary(path, change, options);
    }
    throw error instanceof GlossaryError ? error : createUnreadableError();
  }
  return replaceExisting(path, change);
};

const saveGlossaryChange = async (path: string, change: GlossaryChange, options: SaveOptions = {}): Promise<void> => {
  if (!hasGlossaryExtension(path)) {
    throw invalidExtensionError();
  }
  const queueKey = resolve(path);
  const previous = pendingSaves.get(queueKey) ?? Promise.resolve();
  const tracked = previous
    .catch(() => null)
    .then(async () => saveOnce(path, change, options))
    .finally(() => {
      if (pendingSaves.get(queueKey) === tracked) {
        pendingSaves.delete(queueKey);
      }
    });
  pendingSaves.set(queueKey, tracked);
  return tracked;
};

const isExistingGlossaryFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

const resolveRevealGlossaryPath = (glossaryFile: string): string => {
  let revealPath = glossaryFile;
  for (;;) {
    try {
      statSync(revealPath);
      return revealPath;
    } catch (error: unknown) {
      const parent = dirname(revealPath);
      if (!hasFileSystemCode(error, "ENOENT") || parent === revealPath) {
        throw error;
      }
      revealPath = parent;
    }
  }
};

export const resolveGlossaryTarget = (supportPath: string, glossaryLocation?: string): GlossaryTarget => {
  if (!glossaryLocation) {
    return { createParent: true, path: join(supportPath, "glossary.yaml") };
  }
  try {
    return {
      createParent: false,
      path: statSync(glossaryLocation).isDirectory() ? join(glossaryLocation, "glossary.yaml") : glossaryLocation,
    };
  } catch {
    return {
      createParent: false,
      path: hasGlossaryExtension(glossaryLocation) ? glossaryLocation : join(glossaryLocation, "glossary.yaml"),
    };
  }
};

export const glossaryRepository = ({ createParent = false, path }: GlossaryLocation): GlossaryRepository => ({
  add: async (term) => saveGlossaryChange(path, { term, type: "add" }, { createParent }),
  delete: async (original) => saveGlossaryChange(path, { original, type: "delete" }),
  edit: async (original, term) => saveGlossaryChange(path, { original, term, type: "edit" }),
  exists: () => isExistingGlossaryFile(path),
  load: async (signal) => loadGlossary(path, signal),
  loadSource: async (signal) => loadGlossarySource(path, signal),
  path,
  revealPath: () => resolveRevealGlossaryPath(path),
});
