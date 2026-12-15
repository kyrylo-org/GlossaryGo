import { Action, ActionPanel, AI, Alert, confirmAlert, Detail, environment, Form } from "@raycast/api";
import { useEffect, useRef, useState, type ReactElement } from "react";

import { runAskGlossary, type AskGlossaryAi } from "./ask-glossary-logic";
import { getGlossaryTarget } from "../../glossary-repo/get-glossary-target";
import { glossaryRepo } from "../../glossary-repo/glossary-repo";
import { renderPlainTextAsMarkdown } from "../../utils/render-plain-text-as-markdown";
import type { Term } from "../../glossary/glossary-types";

const disclosureMessage =
  "If processing proceeds, your question and every term and definition in the Glossary are sent to Raycast AI. Glossaries over the 32 KiB context limit are refused and not sent.";

export type AskGlossaryCommandDependencies = Readonly<{
  askAi: AskGlossaryAi;
  canAccessAi: () => boolean;
  confirmDisclosure: () => Promise<boolean>;
  loadTerms: () => Promise<readonly Term[]>;
}>;

type View =
  | Readonly<{ status: "question" }>
  | Readonly<{ answer: string; status: "loading" | "answered" }>
  | Readonly<{ message: string; question: string; status: "failure" }>;

export const AskGlossaryCommand = ({
  dependencies,
  // eslint-disable-next-line max-lines-per-function
}: Readonly<{ dependencies: AskGlossaryCommandDependencies }>): ReactElement => {
  const [question, setQuestion] = useState("");
  const [error, setError] = useState("");
  const [view, setView] = useState<View>({ status: "question" });
  const acknowledged = useRef(false);
  const activeController = useRef<AbortController | null>(null);

  useEffect(() => (): void => activeController.current?.abort(), []);

  const returnToQuestion = (value: string): void => {
    activeController.current?.abort();
    activeController.current = null;
    setQuestion(value);
    setError("");
    setView({ status: "question" });
  };

  const requestAnswer = async (signal: AbortSignal): Promise<void> => {
    setView({ answer: "", status: "loading" });
    const outcome = await runAskGlossary({
      askAi: dependencies.askAi,
      canAccessAi: dependencies.canAccessAi,
      loadTerms: dependencies.loadTerms,
      onData: (chunk) => {
        if (activeController.current?.signal === signal && !signal.aborted) {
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
      await requestAnswer(controller.signal);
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

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Ask Glossary" onSubmit={() => askQuestion()} />
        </ActionPanel>
      }
    >
      <Form.TextArea
        id="question"
        title="Question"
        value={question}
        error={error}
        onChange={(value) => {
          setQuestion(value);
          setError("");
        }}
      />
      <Form.Description text={`${disclosureMessage} Opening this command alone sends nothing.`} />
    </Form>
  );
};

export default function Command(): ReactElement {
  const askAi: AskGlossaryAi = async (prompt, { onData, signal }) => {
    const stream = AI.ask(prompt, { creativity: "none", signal });
    stream.on("data", onData);
    return stream;
  };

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
