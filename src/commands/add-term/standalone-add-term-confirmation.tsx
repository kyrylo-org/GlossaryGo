import { Action, ActionPanel, Detail, Icon } from "@raycast/api";
import type { ReactElement } from "react";

import { closeCommand } from "../../utils/run-action";
import type { Term } from "../../glossary/glossary-types";
import { renderPlainTextAsMarkdown } from "../../utils/render-plain-text-as-markdown";

type StandaloneAddTermConfirmationProps = Readonly<{
  onAddAnother: () => void;
  savedTerm: Term;
}>;

export const StandaloneAddTermConfirmation = ({
  onAddAnother,
  savedTerm,
}: StandaloneAddTermConfirmationProps): ReactElement => {
  const markdown = [
    "# Term Added",
    "",
    "## Term",
    renderPlainTextAsMarkdown(savedTerm.term),
    "",
    "## Definition",
    renderPlainTextAsMarkdown(savedTerm.definition),
  ].join("\n");

  return (
    <Detail
      actions={
        <ActionPanel>
          <Action title="Add Another Term" icon={Icon.Plus} onAction={onAddAnother} />
          <Action title="Done" icon={Icon.Checkmark} onAction={closeCommand} />
        </ActionPanel>
      }
      markdown={markdown}
      navigationTitle="Term Added"
    />
  );
};
