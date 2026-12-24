import { Action, ActionPanel, AI, Alert, confirmAlert, Detail, environment, Form } from "@raycast/api";
import { useEffect, useRef, useState, type Dispatch, type ReactElement, type SetStateAction } from "react";

import { runAskGlossary, type AskGlossaryAi, type RunAskGlossaryOptions } from "./ask-glossary-logic";
import { getGlossaryTarget } from "../../glossary-repo/get-glossary-target";
import { glossaryRepo } from "../../glossary-repo/glossary-repo";
import { renderPlainTextAsMarkdown } from "../../utils/render-plain-text-as-markdown";

const disclosureMessage =
  "If processing proceeds, your question and every term and definition in the Glossary are sent to Raycast AI. Glossaries over the 32 KiB context limit are refused and not sent.";

export type AskGlossaryCommandDependencies = Pick<RunAskGlossaryOptions, "askAi" | "canAccessAi" | "loadTerms"> &
  Readonly<{ confirmDisclosure: () => Promise<boolean> }>;

type View =
  | Readonly<{ status: "question" }>
  | Readonly<{ answer: string; status: "loading" | "answered" }>
  | Readonly<{ message: string; question: string; status: "failure" }>;

type AskRequest = Readonly<{
  dependencies: AskGlossaryCommandDependencies;
  question: string;
  setError: (message: string) => void;
  setView: Dispatch<SetStateAction<View>>;
}>;

const requestAnswer = async (
  { dependencies, question, setView }: AskRequest,
  signal: AbortSignal,
  isCurrent: () => boolean,
): Promise<void> => {
  setView({ answer: "", status: "loading" });
  const outcome = await runAskGlossary({
    askAi: dependencies.askAi,
    canAccessAi: dependencies.canAccessAi,
    loadTerms: dependencies.loadTerms,
    onData: (chunk) => {
      if (isCurrent() && !signal.aborted) {
        setView((current) =>
          current.status === "loading" ? { answer: current.answer + chunk, status: "loading" } : current,
        );
      }
    },
    question,
    signal,
  });
  if (signal.aborted) {
    return;
  }
  if (outcome.status === "answered") {
    setView({ answer: outcome.answer, status: "answered" });
  } else if (outcome.status === "failed") {
    setView({ message: outcome.message, question, status: "failure" });
  }
};

const useAskRequest = (request: AskRequest): Readonly<{ askQuestion: () => Promise<void>; cancel: () => void }> => {
  const { dependencies, question, setError, setView } = request;
  const acknowledged = useRef(false);
  const activeController = useRef<AbortController | null>(null);

  useEffect(() => (): void => activeController.current?.abort(), []);

  const cancel = (): void => {
    activeController.current?.abort();
    activeController.current = null;
  };

  const askQuestion = async (): Promise<void> => {
    if (activeController.current) {
      return;
    }
    if (question.trim().length === 0) {
      setError("Enter a question.");
      return;
    }
    const controller = new AbortController();
    activeController.current = controller;
    setError("");
    try {
      if (!acknowledged.current) {
        if (!(await dependencies.confirmDisclosure()) || controller.signal.aborted) {
          return;
        }
        acknowledged.current = true;
      }
      await requestAnswer(request, controller.signal, () => activeController.current === controller);
    } catch {
      if (!controller.signal.aborted) {
        setError(
          acknowledged.current ? "Could not ask Raycast AI. Try again." : "Could not confirm sharing. Try again.",
        );
        setView({ status: "question" });
      }
    } finally {
      if (activeController.current === controller) {
        activeController.current = null;
      }
    }
  };

  return { askQuestion, cancel };
};

type QuestionFormProps = Readonly<{
  askQuestion: () => Promise<void>;
  error: string;
  onChange: (value: string) => void;
  question: string;
}>;

const QuestionForm = ({ askQuestion, error, onChange, question }: QuestionFormProps): ReactElement => {
  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Ask Glossary" onSubmit={() => askQuestion()} />
        </ActionPanel>
      }
    >
      <Form.TextArea id="question" title="Question" value={question} error={error} onChange={onChange} />
      <Form.Description text={`${disclosureMessage} Opening this command alone sends nothing.`} />
    </Form>
  );
};

export const AskGlossaryCommand = ({
  dependencies,
}: Readonly<{ dependencies: AskGlossaryCommandDependencies }>): ReactElement => {
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [view, setView] = useState<View>({ status: "question" });
  const { askQuestion, cancel } = useAskRequest({ dependencies, question, setError, setView });

  const changeQuestion = (value: string): void => {
    setQuestion(value);
    setError("");
  };

  const returnToQuestion = (value: string): void => {
    cancel();
    changeQuestion(value);
    setView({ status: "question" });
  };

  if (view.status !== "question") {
    return (
      <Detail
        isLoading={view.status === "loading"}
        markdown={view.status === "failure" ? view.message : renderPlainTextAsMarkdown(view.answer)}
        navigationTitle="Ask Glossary"
        actions={
          <ActionPanel>
            {view.status === "failure" ? (
              <Action title="Edit Question" onAction={() => returnToQuestion(view.question)} />
            ) : null}
            <Action title="Ask Another Question" onAction={() => returnToQuestion("")} />
          </ActionPanel>
        }
      />
    );
  }

  return <QuestionForm askQuestion={askQuestion} error={error} onChange={changeQuestion} question={question} />;
};

const askAi: AskGlossaryAi = async (prompt, { onData, signal }) => {
  const stream = AI.ask(prompt, { creativity: "none", signal });
  stream.on("data", onData);
  return stream;
};

export default function Command(): ReactElement {
  return (
    <AskGlossaryCommand
      dependencies={{
        askAi,
        canAccessAi: () => environment.canAccess(AI),
        confirmDisclosure: () =>
          confirmAlert({
            dismissAction: { style: Alert.ActionStyle.Cancel, title: "Cancel" },
            message: disclosureMessage,
            primaryAction: { title: "Send to Raycast AI" },
            title: "Send to Raycast AI?",
          }),
        loadTerms: async () => glossaryRepo(await getGlossaryTarget()).load(),
      }}
    />
  );
}
