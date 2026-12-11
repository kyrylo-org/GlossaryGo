import { Action, ActionPanel, Icon, Keyboard } from "@raycast/api";
import type { ReactElement } from "react";

import { OpenGlossaryFileAction } from "../../components/open-glossary-file-action";
import { RevealGlossaryFileAction } from "../../components/reveal-glossary-file-action";
import { TermForm } from "../../components/term-form";
import type { Term } from "../../glossary/glossary-types";
import { openSelectionWithFeedback } from "../../utils/open-glossary-selection";
import { runAction } from "../../utils/run-action";

export const ReloadAction = ({ onReload }: Readonly<{ onReload: () => Promise<void> }>): ReactElement => {
  return (
    <Action
      title="Reload Glossary"
      shortcut={Keyboard.Shortcut.Common.Refresh}
      icon={Icon.ArrowClockwise}
      onAction={() => runAction(onReload, "Failed to Reload Glossary")}
    />
  );
};

export const SelectGlossaryAction = (): ReactElement => {
  return <Action title="Select Glossary File" icon={Icon.Gear} onAction={openSelectionWithFeedback} />;
};

export const RecoveryActions = ({
  glossaryFile,
  openWithAvailable,
  onReload,
}: Readonly<{ glossaryFile: string; openWithAvailable: boolean; onReload: () => Promise<void> }>): ReactElement => {
  return (
    <ActionPanel>
      <ReloadAction onReload={onReload} />
      <RevealGlossaryFileAction glossaryFile={glossaryFile} />
      <OpenGlossaryFileAction glossaryFile={glossaryFile} isAvailable={openWithAvailable} />
      <SelectGlossaryAction />
    </ActionPanel>
  );
};

export type AddTermActionProps = Readonly<{
  createParent: boolean;
  glossaryFile: string;
  openWithAvailable: boolean;
  initialTerm: string;
  onSaved: (term: Term) => Promise<void>;
}>;

export const AddTermAction = ({
  createParent,
  glossaryFile,
  openWithAvailable,
  initialTerm,
  onSaved,
}: AddTermActionProps): ReactElement => {
  return (
    <Action.Push
      title="Add Term"
      shortcut={Keyboard.Shortcut.Common.New}
      icon={Icon.Plus}
      target={
        <TermForm
          createParent={createParent}
          glossaryFile={glossaryFile}
          openWithAvailable={openWithAvailable}
          initialTerm={initialTerm}
          mode="add"
          onSaved={onSaved}
        />
      }
    />
  );
};

export type SearchActionsProps = AddTermActionProps &
  Readonly<{
    formatDefinition: (definition: string) => string;
    isRecent: boolean;
    onTermUsed: (term: Term) => void;
    onDeleteReload: () => Promise<void>;
    onEditConflictReload: () => Promise<void>;
    onReload: () => Promise<void>;
  }>;

export const EmptyGlossaryActions = (props: SearchActionsProps): ReactElement => {
  return (
    <ActionPanel>
      <AddTermAction {...props} />
      <ActionPanel.Section>
        <ReloadAction onReload={props.onReload} />
        <RevealGlossaryFileAction glossaryFile={props.glossaryFile} />
        <OpenGlossaryFileAction glossaryFile={props.glossaryFile} isAvailable={props.openWithAvailable} />
        <SelectGlossaryAction />
      </ActionPanel.Section>
    </ActionPanel>
  );
};

export const NoMatchActions = (props: SearchActionsProps): ReactElement => {
  return (
    <ActionPanel>
      <AddTermAction {...props} />
      <ActionPanel.Section>
        <ReloadAction onReload={props.onReload} />
        <RevealGlossaryFileAction glossaryFile={props.glossaryFile} />
        <OpenGlossaryFileAction glossaryFile={props.glossaryFile} isAvailable={props.openWithAvailable} />
      </ActionPanel.Section>
    </ActionPanel>
  );
};
