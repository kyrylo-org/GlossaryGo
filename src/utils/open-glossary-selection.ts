import { launchCommand, LaunchType } from "@raycast/api";

import { runAction } from "./run-action";

export const openGlossarySelection = (): Promise<void> =>
  launchCommand({ name: "create-glossary-file", type: LaunchType.UserInitiated });

export const openSelectionWithFeedback = (): void =>
  runAction(
    openGlossarySelection,
    "Could Not Open File Selection",
    "Open Raycast root search and run Select Glossary File manually.",
  );
