import { launchCommand, LaunchType, type Toast } from "@raycast/api";

import { runAction } from "./run-action";

export const openGlossarySelection = (): Promise<void> =>
  launchCommand({ name: "create-glossary-file", type: LaunchType.UserInitiated });

export const selectionFailure = {
  message: "Open Raycast root search and run Select Glossary File manually.",
  title: "Could Not Open File Selection",
} as const;

export const openSelectionWithFeedback = (): void =>
  runAction(openGlossarySelection, selectionFailure.title, selectionFailure.message);

export const selectGlossaryFileAction = (): Toast.ActionOptions => ({
  onAction: openSelectionWithFeedback,
  title: "Select Glossary File",
});
