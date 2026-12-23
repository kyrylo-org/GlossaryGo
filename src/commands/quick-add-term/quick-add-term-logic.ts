import { saveErrorMessage } from "../../glossary/glossary-error";
import type { GlossaryRepo } from "../../glossary-repo/glossary-repo";
import type { Term } from "../../glossary/glossary-types";
import { termFromValues, validateTermField } from "../../components/term-form-logic";

export type QuickAddTermArguments = Term;

export type QuickAddTermFailure = Readonly<{
  kind: "save" | "validation";
  message: string;
}>;

type QuickAddTermOptions = Readonly<{
  arguments: QuickAddTermArguments;
  glossary: Pick<GlossaryRepo, "add">;
  onFailure: (failure: QuickAddTermFailure) => Promise<void>;
  onSuccess: () => Promise<void>;
}>;

export const runQuickAddTerm = async (options: QuickAddTermOptions): Promise<boolean> => {
  const { term, definition } = options.arguments;
  const message = validateTermField("term", term) ?? validateTermField("definition", definition);
  if (message) {
    await options.onFailure({ kind: "validation", message });
    return false;
  }

  try {
    await options.glossary.add(termFromValues(options.arguments));
  } catch (error: unknown) {
    await options.onFailure({
      kind: "save",
      message: saveErrorMessage(error),
    });
    return false;
  }

  await options.onSuccess().catch(() => null);
  return true;
};
