import type { FileHandle } from "node:fs/promises";
import { TextDecoder } from "node:util";

import { MAXIMUM_GLOSSARY_BYTES } from "../constants";
import { GlossaryError } from "../glossary/glossary-error";
import { throwIfGlossaryLoadCancelled } from "../glossary/glossary-load-cancellation";

const readChunkBytes = 64 * 1024;

export const readGlossaryBytes = async (handle: FileHandle, size: bigint, signal?: AbortSignal): Promise<Buffer> => {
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

export const decodeGlossaryBytes = (bytes: Buffer): string => {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new GlossaryError("invalid-encoding", "The glossary file must use valid UTF-8.");
  }
};
