import { showFailureToast } from "@raycast/utils";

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
