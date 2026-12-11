import { Action, ActionPanel, Alert, confirmAlert, Detail, Icon, Keyboard, showToast, Toast } from "@raycast/api";
import { useRef, type ReactElement } from "react";

import { OpenGlossaryFileAction } from "../../components/open-glossary-file-action";
import { RevealGlossaryFileAction } from "../../components/reveal-glossary-file-action";
import { TermForm } from "../../components/term-form";
import { glossaryRepo } from "../../glossary-repo/glossary-repo";
import type { Term } from "../../glossary/glossary-types";
import { runAction } from "../../utils/run-action";
import { copyWithFeedback } from "./copy-with-feedback";
import { runDeleteTerm } from "./delete-term-logic";
import { AddTermAction, ReloadAction, type SearchActionsProps } from "./search-actions";

type EditTermActionProps = Readonly<{
  glossaryFile: string;
  openWithAvailable: boolean;
  onReload: () => Promise<void>;
  onSaved: (term: Term) => Promise<void>;
  original: Term;
}>;

const EditTermAction = ({
  glossaryFile,
  openWithAvailable,
  onReload,
  onSaved,
  original,
}: EditTermActionProps): ReactElement => {
  return (
    <Action.Push
      title="Edit Term"
      shortcut={Keyboard.Shortcut.Common.Edit}
      icon={Icon.Pencil}
      target={
        <TermForm
          glossaryFile={glossaryFile}
          openWithAvailable={openWithAvailable}
          mode="edit"
          onReload={onReload}
          onSaved={onSaved}
          original={original}
        />
      }
    />
  );
};

type DeletionLock = { current: boolean };

type DeleteTermActionProps = Readonly<{
  glossaryFile: string;
  onReload: () => Promise<void>;
  term: Term;
}>;

const confirmDelete = async (term: Term): Promise<boolean> => {
  return confirmAlert({
    dismissAction: { style: Alert.ActionStyle.Cancel, title: "Cancel" },
    message: `Delete “${term.term}” from this glossary? This cannot be undone.`,
    primaryAction: { style: Alert.ActionStyle.Destructive, title: "Delete" },
    title: "Delete Term?",
  });
};

const showDeleteFailure = async (message: string): Promise<void> => {
  await showToast({ message, style: Toast.Style.Failure, title: "Could Not Delete Term" });
};

const showDeleteSuccess = async (): Promise<void> => {
  await showToast({ style: Toast.Style.Success, title: "Term Deleted" });
};

const DeleteTermAction = ({ glossaryFile, onReload, term }: DeleteTermActionProps): ReactElement => {
  const deleting: DeletionLock = useRef(false);
  return (
    <Action
      title="Delete Term"
      shortcut={{ key: "x", modifiers: ["ctrl"] }}
      icon={Icon.Trash}
      style={Action.Style.Destructive}
      onAction={() =>
        runAction(
          () =>
            runDeleteTerm({
              confirmDelete,
              deleting,
              glossary: glossaryRepo({ path: glossaryFile }),
              onDeleteFailure: showDeleteFailure,
              onDeleteSuccess: showDeleteSuccess,
              original: term,
              reload: onReload,
            }),
          "Failed to Delete Term",
        )
      }
    />
  );
};

type TermActionsProps = SearchActionsProps & Readonly<{ term: Term }>;

type CopyTermActionsProps = Readonly<{ onTermUsed: (term: Term) => void; term: Term }>;

const CopyTermActions = ({ onTermUsed, term }: CopyTermActionsProps): ReactElement => {
  return (
    <>
      <Action
        title="Copy Definition"
        icon={Icon.Clipboard}
        onAction={() => copyWithFeedback(term.definition, "Definition", () => onTermUsed(term))}
      />
      <Action
        title="Copy Term"
        icon={Icon.Clipboard}
        onAction={() => copyWithFeedback(term.term, "Term", () => onTermUsed(term))}
      />
    </>
  );
};

const FullDefinition = ({
  formatDefinition,
  glossaryFile,
  openWithAvailable,
  onTermUsed,
  term,
}: CopyTermActionsProps &
  Readonly<{
    formatDefinition: (definition: string) => string;
    glossaryFile: string;
    openWithAvailable: boolean;
  }>): ReactElement => {
  return (
    <Detail
      navigationTitle={term.term}
      markdown={formatDefinition(term.definition)}
      actions={
        <ActionPanel>
          <CopyTermActions onTermUsed={onTermUsed} term={term} />
          <RevealGlossaryFileAction glossaryFile={glossaryFile} />
          <OpenGlossaryFileAction glossaryFile={glossaryFile} isAvailable={openWithAvailable} />
        </ActionPanel>
      }
    />
  );
};

export const TermActions = ({ term, ...props }: TermActionsProps): ReactElement => {
  return (
    <ActionPanel>
      <CopyTermActions onTermUsed={props.onTermUsed} term={term} />
      <Action.Push
        title="View Full Definition"
        shortcut={{ key: "v", modifiers: ["cmd", "shift"] }}
        icon={Icon.Document}
        target={
          <FullDefinition
            formatDefinition={props.formatDefinition}
            glossaryFile={props.glossaryFile}
            openWithAvailable={props.openWithAvailable}
            onTermUsed={props.onTermUsed}
            term={term}
          />
        }
      />
      <ActionPanel.Section>
        <AddTermAction {...props} />
        <EditTermAction
          glossaryFile={props.glossaryFile}
          openWithAvailable={props.openWithAvailable}
          onReload={props.onEditConflictReload}
          onSaved={props.onSaved}
          original={term}
        />
        <DeleteTermAction glossaryFile={props.glossaryFile} onReload={props.onDeleteReload} term={term} />
        <ReloadAction onReload={props.onReload} />
        <RevealGlossaryFileAction glossaryFile={props.glossaryFile} />
        <OpenGlossaryFileAction glossaryFile={props.glossaryFile} isAvailable={props.openWithAvailable} />
      </ActionPanel.Section>
    </ActionPanel>
  );
};
