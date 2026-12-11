import { Clipboard, showToast, Toast } from "@raycast/api";

import { runAction } from "../../utils/run-action";

export const copyWithFeedback = (content: string, label: "Definition" | "Term", onCopied: () => void): void => {
  runAction(async () => {
    await Clipboard.copy(content);
    onCopied();
    await showToast({ style: Toast.Style.Success, title: `${label} copied` }).catch(() => null);
  }, `${label} could not be copied`);
};
