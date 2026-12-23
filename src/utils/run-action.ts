import { closeMainWindow } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";

export const closeCommand = (): void => {
  closeMainWindow().catch(() => null);
};

export const runAction = (action: () => Promise<unknown>, title: string, message = "Try again."): void => {
  const run = async (): Promise<void> => {
    try {
      await action();
    } catch {
      await showFailureToast(message, { title });
    }
  };
  run().catch(() => null);
};
