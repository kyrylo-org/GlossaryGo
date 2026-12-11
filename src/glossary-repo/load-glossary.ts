import type { FileHandle } from "node:fs/promises";

import { parseGlossarySource } from "../glossary/glossary";
import { createUnreadableError } from "../glossary/glossary-error";
import { throwIfGlossaryLoadCancelled } from "../glossary/glossary-load-cancellation";
import type { Term } from "../glossary/glossary-types";
import { hasGlossaryExtension } from "../glossary/has-glossary-extension";
import { invalidExtensionError, toGlossaryFileError } from "./glossary-file-errors";
import { glossaryFileSystem } from "./glossary-file-system";
import { decodeGlossaryBytes, readGlossaryBytes } from "./read-glossary-bytes";

export const loadGlossarySource = async (path: string, signal?: AbortSignal): Promise<string> => {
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

export const loadGlossary = async (path: string, signal?: AbortSignal): Promise<readonly Term[]> =>
  parseGlossarySource(await loadGlossarySource(path, signal));
