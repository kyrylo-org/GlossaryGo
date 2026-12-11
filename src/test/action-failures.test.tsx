// @vitest-environment jsdom
/// <reference lib="dom" />

import { mocks } from "../commands/search-term/search-term-test-session";
import { LaunchType, launchCommand } from "@raycast/api";
import { showFailureToast } from "@raycast/utils";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import AddTerm from "../commands/add-term/add-term";
import QuickAddTerm from "../commands/quick-add-term/quick-add-term";
import SearchTerm from "../commands/search-term/search-term";
import { raycastApiMocks } from "./raycast-api-stub";

const privateError = new Error("Private definition in /Users/private/glossary.yaml");

test.each([
  { action: "Copy Definition", title: "Definition could not be copied" },
  { action: "Copy Term", title: "Term could not be copied" },
  { action: "Reveal Glossary in Finder", title: "Could Not Reveal Glossary" },
])("keeps private errors out of $action feedback and logs", async ({ action, title }) => {
  const operation = action === "Reveal Glossary in Finder" ? raycastApiMocks.showInFinder : raycastApiMocks.copy;
  operation.mockRejectedValueOnce(privateError);
  render(<SearchTerm />);
  const row = within(await screen.findByRole("article", { name: "Alpha" }));
  fireEvent.click(row.getByRole("button", { name: action }));
  await waitFor(() => expect(showFailureToast).toHaveBeenCalledExactlyOnceWith("Try again.", { title }));
});

const triggerSelection = async (command: string): Promise<void> => {
  if (command === "Search Term") {
    mocks.load.mockRejectedValueOnce(privateError);
    render(<SearchTerm />);
    fireEvent.click(await screen.findByRole("button", { name: "Select Glossary File" }));
    return;
  }

  mocks.save.mockRejectedValueOnce(privateError);
  const values = { definition: "First", term: "Alpha" };
  if (command === "Add Term") {
    render(<AddTerm />);
    fireEvent.change(await screen.findByTestId("term"), { target: { value: values.term } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: values.definition } });
    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
  } else {
    await QuickAddTerm({ arguments: values, launchType: LaunchType.UserInitiated });
  }

  await waitFor(() => expect(raycastApiMocks.showToast).toHaveBeenCalledOnce());
  const toast = raycastApiMocks.showToast.mock.calls[0][0] as { primaryAction: { onAction: () => void } };
  toast.primaryAction.onAction();
};

test.each(["Search Term", "Add Term", "Quick Add Term"])(
  "%s explains how to recover when file selection cannot launch",
  async (command) => {
    vi.mocked(launchCommand).mockRejectedValueOnce(privateError);
    await triggerSelection(command);
    expect(launchCommand).toHaveBeenCalledExactlyOnceWith({
      name: "create-glossary-file",
      type: LaunchType.UserInitiated,
    });
    await waitFor(() =>
      expect(showFailureToast).toHaveBeenCalledExactlyOnceWith(
        "Open Raycast root search and run Select Glossary File manually.",
        { title: "Could Not Open File Selection" },
      ),
    );
  },
);
