import { GlossaryError } from "../../glossary/glossary-error";
import type { GlossaryRepository } from "../../glossary/glossary-repository";
import { validateTermForm, type TermFormValues } from "../../components/term-form-logic";

export type QuickAddTermArguments = TermFormValues;

export type QuickAddTermFailure = Readonly<{
  kind: "save" | "validation";
  message: string;
}>;

type QuickAddTermOptions = Readonly<{
  arguments: QuickAddTermArguments;
  glossary: Pick<GlossaryRepository, "add">;
  onFailure: (failure: QuickAddTermFailure) => Promise<void>;
  onSuccess: () => Promise<void>;
}>;

const unknownSaveErrorMessage = "The glossary file could not be saved. Try again.";

export const runQuickAddTerm = async (options: QuickAddTermOptions): Promise<boolean> => {
  const validation = validateTermForm(options.arguments);
  const term = validation.term;
  if (!term) {
    await options.onFailure({
      kind: "validation",
      message: validation.errors.term ?? validation.errors.definition ?? unknownSaveErrorMessage,
    });
    return false;
  }

  try {
    await options.glossary.add(term);
  } catch (error: unknown) {
    await options.onFailure({
      kind: "save",
      message: error instanceof GlossaryError ? error.message : unknownSaveErrorMessage,
    });
    return false;
  }

  await options.onSuccess().catch(() => null);
  return true;
};
