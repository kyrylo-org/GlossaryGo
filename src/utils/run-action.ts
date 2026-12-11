import { showFailureToast } from "@raycast/utils";

export const runAction = (action: () => Promise<unknown>, title: string, message = "Try again."): void => {
  const run = async (): Promise<void> => {
    try {
      await action();
    } catch {
      // Raycast also uses the first argument for Copy Logs and Report Error.
      await showFailureToast(message, { title });
    }
  };
  run().catch(() => null);
};
