import {
  Action,
  ActionPanel,
  closeMainWindow,
  Detail,
  Form,
  getFrontmostApplication,
  getSelectedFinderItems,
  Icon,
} from "@raycast/api";
import { useEffect, useRef, useState, type ReactElement } from "react";

import { isExistingGlossaryFile } from "../../glossary-repo/glossary-paths";
import { glossaryRepo } from "../../glossary-repo/glossary-repo";
import { GlossaryError } from "../../glossary/glossary-error";
import { selectGlossaryFile } from "../../glossary-repo/select-glossary-file";
import { renderPlainTextAsMarkdown } from "../../utils/render-plain-text-as-markdown";
import { runAction } from "../../utils/run-action";

const selectionError = (error: unknown): string =>
  error instanceof GlossaryError
    ? `${error.message} Choose another existing YAML glossary file or repair this file and select it again.`
    : "Could not activate this file. Your active glossary is unchanged. Try again.";

const closeCommand = (): void => {
  closeMainWindow().catch(() => null);
};

type Selection = Readonly<{ error?: string; path: string }> &
  (
    | Readonly<{ status: "idle" | "checking" | "selected" }>
    | Readonly<{ status: "ready" | "activating"; termCount: number }>
  );

// eslint-disable-next-line max-lines-per-function
export default function Command(): ReactElement {
  const [selection, setSelection] = useState<Selection>({ path: "", status: "idle" });
  const { error, path, status } = selection;
  const pending = useRef<AbortController | null>(null);
  const activating = useRef(false);

  useEffect(() => (): void => pending.current?.abort(), []);

  const beginSelection = (candidate: string): AbortSignal => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    setSelection({ path: candidate, status: "checking" });
    return controller.signal;
  };

  const chooseFile = (paths: string[]): void => {
    if (activating.current) {
      return;
    }
    const candidate = paths[0];
    if (!candidate) {
      pending.current?.abort();
      setSelection({ path: "", status: "idle" });
      return;
    }
    const signal = beginSelection(candidate);
    glossaryRepo({ path: candidate })
      .load(signal)
      .then((terms) => {
        if (!signal.aborted) {
          setSelection({ path: candidate, status: "ready", termCount: terms.length });
        }
        return null;
      })
      .catch((failure: unknown) => {
        if (!signal.aborted) {
          setSelection({ error: selectionError(failure), path: candidate, status: "idle" });
        }
      });
  };

  const chooseFromFinder = async (): Promise<void> => {
    if (activating.current) {
      return;
    }
    const signal = beginSelection("");
    const app = await getFrontmostApplication().catch(() => null);
    const items =
      app?.bundleId === "com.apple.finder" && !signal.aborted ? await getSelectedFinderItems().catch(() => null) : null;
    if (signal.aborted) {
      return;
    }
    let message: string;
    if (!items) {
      message = "Open this command from Finder with one file selected, or choose a file manually.";
    } else if (items.length !== 1) {
      message = "Select exactly one file in Finder and try again.";
    } else if (isExistingGlossaryFile(items[0].path)) {
      chooseFile([items[0].path]);
      return;
    } else {
      message = "Select a regular file in Finder. Folders and inaccessible items cannot be used.";
    }
    setSelection({ error: message, path: "", status: "idle" });
  };

  const activate = async (): Promise<void> => {
    if (status === "checking" || activating.current) {
      return;
    }
    if (selection.status !== "ready") {
      setSelection({ error: "Select a valid existing .yaml or .yml glossary file first.", path, status: "idle" });
      return;
    }
    const controller = new AbortController();
    pending.current = controller;
    activating.current = true;
    setSelection({ path, status: "activating", termCount: selection.termCount });
    try {
      await selectGlossaryFile(path, controller.signal);
      if (!controller.signal.aborted) {
        setSelection({ path, status: "selected" });
      }
    } catch (failure: unknown) {
      if (!controller.signal.aborted) {
        const message = selectionError(failure);
        setSelection(
          failure instanceof GlossaryError
            ? { error: message, path, status: "idle" }
            : { ...selection, error: message },
        );
      }
    } finally {
      activating.current = false;
    }
  };

  if (status === "selected") {
    return (
      <Detail
        actions={
          <ActionPanel>
            <Action title="Done" icon={Icon.Checkmark} onAction={closeCommand} />
          </ActionPanel>
        }
        markdown={`# Glossary File Selected\n\n${renderPlainTextAsMarkdown(path)}\n\nSearch Term, Add Term, Quick Add Term, Ask Glossary, and file actions will use this file the next time they open.`}
        navigationTitle="Glossary File Selected"
      />
    );
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Use This Glossary" icon={Icon.Document} onSubmit={activate} />
          <Action
            title="Use Finder Selection"
            icon={Icon.Finder}
            onAction={() => runAction(chooseFromFinder, "Could Not Read Finder Selection")}
          />
        </ActionPanel>
      }
      enableDrafts={false}
      isLoading={status === "checking" || status === "activating"}
      navigationTitle="Select Glossary File"
    >
      <Form.FilePicker
        id="glossary-file"
        title="Glossary File"
        canChooseFiles
        canChooseDirectories={false}
        allowMultipleSelection={false}
        value={path ? [path] : []}
        error={error}
        onChange={chooseFile}
      />
      <Form.Description text="Select an existing .yaml or .yml file with any filename. The file is validated locally and is never changed during selection." />
      <Form.Description
        text={
          "termCount" in selection
            ? `Valid glossary: ${selection.termCount} term${selection.termCount === 1 ? "" : "s"}. Choose Use This Glossary to activate it.`
            : "Your active glossary stays unchanged until you choose Use This Glossary."
        }
      />
    </Form>
  );
}
