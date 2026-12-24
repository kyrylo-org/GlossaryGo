import { createMissingError, createUnreadableError, GlossaryError } from "../glossary/glossary-error";
import { isGlossaryLoadCancelledError } from "../glossary/glossary-load-cancellation";

export const hasFileSystemCode = (error: unknown, code: string): boolean => {
  return error instanceof Error && "code" in error && error.code === code;
};

export const invalidExtensionError = (): GlossaryError =>
  new GlossaryError("invalid-extension", "Choose a file with the .yaml or .yml extension.");

export const toGlossaryFileError = (error: unknown): unknown => {
  if (error instanceof GlossaryError || isGlossaryLoadCancelledError(error)) {
    return error;
  }
  return hasFileSystemCode(error, "ENOENT") ? createMissingError() : createUnreadableError();
};
