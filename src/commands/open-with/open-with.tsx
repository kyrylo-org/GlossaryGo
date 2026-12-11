import { Action, ActionPanel, getApplications, Icon, List, open, showInFinder, showToast, Toast } from "@raycast/api";
import type { ReactElement } from "react";

import { GlossaryTargetView } from "../../components/glossary-target-view";
import { isExistingGlossaryFile } from "../../components/is-existing-glossary-file";
import { openSelectionWithFeedback } from "../../utils/open-glossary-selection";
import { runAction } from "../../utils/run-action";

const destinations = [
  { bundleId: "com.apple.TextEdit", icon: Icon.Pencil, name: "TextEdit" },
  { bundleId: "com.microsoft.VSCode", icon: Icon.CodeBlock, name: "Visual Studio Code" },
  { bundleId: null, icon: Icon.Finder, name: "Finder" },
] as const;
type Destination = (typeof destinations)[number];

const unavailable = "Glossary File Is Unavailable";
const recovery = "Check the file and its permissions or use Select Glossary File.";

const openFile = async (path: string, { bundleId, name }: Destination): Promise<void> => {
  if (bundleId && !(await getApplications()).some((app) => app.bundleId === bundleId)) {
    await showToast({
      message: "Choose another application.",
      style: Toast.Style.Failure,
      title: `${name} Is Unavailable`,
    });
    return;
  }

  // The file may disappear while the list is open. Never substitute its parent folder.
  if (!isExistingGlossaryFile(path)) {
    await showToast({ message: recovery, style: Toast.Style.Failure, title: unavailable });
    return;
  }

  if (bundleId) {
    await open(path, bundleId);
  } else {
    await showInFinder(path);
  }
};

const FileActions = ({ path }: Readonly<{ path: string }>): ReactElement => {
  if (!isExistingGlossaryFile(path)) {
    return (
      <List>
        <List.EmptyView
          title={unavailable}
          description={recovery}
          actions={
            <ActionPanel>
              <Action title="Select Glossary File" onAction={openSelectionWithFeedback} />
            </ActionPanel>
          }
        />
      </List>
    );
  }

  return (
    <List searchBarPlaceholder="Filter actions">
      <List.Section title={path}>
        {destinations.map((destination) => {
          const title = destination.bundleId ? `Open in ${destination.name}` : "Reveal in Finder";
          const onAction = (): void =>
            runAction(() => openFile(path, destination), `Could Not ${title}`, "Check file access and try again.");
          return (
            <List.Item
              key={destination.name}
              title={title}
              icon={destination.icon}
              actions={
                <ActionPanel>
                  <Action title={title} onAction={onAction} icon={destination.icon} />
                </ActionPanel>
              }
            />
          );
        })}
      </List.Section>
    </List>
  );
};

export default function Command(): ReactElement {
  return <GlossaryTargetView>{({ path }) => <FileActions path={path} />}</GlossaryTargetView>;
}
