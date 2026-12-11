import { resolve } from "node:path";

import type { GlossaryChange } from "../glossary/apply-glossary-change";
import { createUnreadableError, GlossaryError } from "../glossary/glossary-error";
import { hasGlossaryExtension } from "../glossary/has-glossary-extension";
import { invalidExtensionError } from "./glossary-file-errors";
import { inspectWriteTarget } from "./glossary-file-system";
import { createInitialGlossary, replaceExisting, type SaveOptions } from "./write-glossary-file";

const pendingSaves = new Map<string, Promise<void>>();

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

export const saveGlossaryChange = async (
  path: string,
  change: GlossaryChange,
  options: SaveOptions = {},
): Promise<void> => {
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
