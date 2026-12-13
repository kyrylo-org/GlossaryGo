import { buildAskGlossaryPrompt } from "./ask-glossary-context";
import { GlossaryError } from "../../glossary/glossary-error";
import type { Term } from "../../glossary/glossary-types";

export type AskGlossaryAi = (
  prompt: string,
  options: Readonly<{ onData: (chunk: string) => void; signal: AbortSignal }>,
) => Promise<string>;

export type AskGlossaryOutcome =
  | Readonly<{ answer: string; status: "answered" }>
  | Readonly<{ status: "cancelled" }>
  | Readonly<{
      kind: "access" | "ai" | "context" | "glossary" | "question";
      message: string;
      status: "failed";
    }>;

export type RunAskGlossaryOptions = Readonly<{
  askAi: AskGlossaryAi;
  canAccessAi: () => boolean;
  loadTerms: () => Promise<readonly Term[]>;
  onData: (chunk: string) => void;
  question: string;
  signal: AbortSignal;
}>;

export const MAX_ASK_QUESTION_CHARACTERS = 2_000;

const failureMessages = {
  access: "Raycast AI access is unavailable. Check Raycast AI settings and try again.",
  ai: "Raycast AI could not answer this question. Try again.",
  context: "The glossary context exceeds the 32 KiB limit. Reduce the glossary size and try again.",
  emptyGlossary: "The glossary is empty. Add terms before asking a question.",
  emptyQuestion: "Enter a question.",
  questionTooLong: `Questions must be ${MAX_ASK_QUESTION_CHARACTERS.toLocaleString("en-US")} characters or fewer.`,
  unknownGlossary: "The glossary could not be loaded. Try again.",
} as const;

const failed = (kind: "access" | "ai" | "context" | "glossary" | "question", message: string): AskGlossaryOutcome => ({
  kind,
  message,
  status: "failed",
});

export const runAskGlossary = async (options: RunAskGlossaryOptions): Promise<AskGlossaryOutcome> => {
  if (options.signal.aborted) {
    return { status: "cancelled" };
  }

  const question = options.question.trim();
  if (question.length === 0) {
    return failed("question", failureMessages.emptyQuestion);
  }
  if (question.length > MAX_ASK_QUESTION_CHARACTERS) {
    return failed("question", failureMessages.questionTooLong);
  }

  if (!options.canAccessAi()) {
    return failed("access", failureMessages.access);
  }

  let terms: readonly Term[];
  try {
    terms = await options.loadTerms();
  } catch (error: unknown) {
    if (options.signal.aborted) {
      return { status: "cancelled" };
    }

    return failed("glossary", error instanceof GlossaryError ? error.message : failureMessages.unknownGlossary);
  }

  if (options.signal.aborted) {
    return { status: "cancelled" };
  }

  const promptResult = buildAskGlossaryPrompt(question, terms);
  if (promptResult.status === "rejected") {
    return promptResult.reason === "empty-glossary"
      ? failed("glossary", failureMessages.emptyGlossary)
      : failed("context", failureMessages.context);
  }

  try {
    const answer = await options.askAi(promptResult.prompt, {
      onData: options.onData,
      signal: options.signal,
    });
    return options.signal.aborted ? { status: "cancelled" } : { answer, status: "answered" };
  } catch {
    return options.signal.aborted ? { status: "cancelled" } : failed("ai", failureMessages.ai);
  }
};
