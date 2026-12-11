// @vitest-environment jsdom
/// <reference lib="dom" />

import { readFile, stat, unlink, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import {
  LocalStorage,
  getApplications,
  getPreferenceValues,
  launchCommand,
  open,
  showInFinder,
  showToast,
} from "@raycast/api";
import type * as RaycastUtils from "@raycast/utils";
import { showFailureToast } from "@raycast/utils";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import manifest from "../../../package.json";
import { createTemporaryPath, removeTemporaryDirectories, writeGlossary } from "../../glossary/glossary-test-utils";
import { selectGlossaryFile } from "../../glossary-repo/select-glossary-file";
import OpenWith from "./open-with";
import { environment } from "../../test/raycast-api-stub";

vi.mock("@raycast/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof RaycastUtils>()),
  showFailureToast: vi.fn<() => Promise<void>>().mockResolvedValue(),
}));

const textEdit = { bundleId: "com.apple.TextEdit", name: "TextEdit", path: "/System/Applications/TextEdit.app" };
const code = {
  bundleId: "com.microsoft.VSCode",
  name: "Visual Studio Code",
  path: "/Applications/Visual Studio Code.app",
};
const originalSupportPath = environment.supportPath;
const malformed = "terms: [broken\n";

beforeEach(async () => {
  vi.clearAllMocks();
  await LocalStorage.clear();
  vi.mocked(getPreferenceValues).mockReturnValue({});
  vi.mocked(getApplications).mockResolvedValue([code, textEdit]);
});

afterEach(async () => {
  cleanup();
  environment.supportPath = originalSupportPath;
  await removeTemporaryDirectories();
});

const click = async (name: string): Promise<void> => {
  fireEvent.click(await screen.findByRole("button", { name }));
};

test("registers a standalone Open With view", () => {
  expect(manifest.commands).toContainEqual(
    expect.objectContaining({ mode: "view", name: "open-with", title: "Open with" }),
  );
});

test.each([
  { filename: "glossary.yaml", source: "support" },
  { filename: "glossary.yaml", source: "directory" },
  { filename: "legacy.yaml", source: "legacy" },
  { filename: "My glossary.yml", source: "active" },
])("opens and reveals the exact malformed $source file without editing it", async ({ filename, source }) => {
  const path = await writeGlossary("terms: []\n", filename);
  if (source === "active") {
    await selectGlossaryFile(path);
    vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: await writeGlossary("terms: []\n") });
  } else if (source === "support") {
    environment.supportPath = dirname(path);
  } else {
    vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: source === "directory" ? dirname(path) : path });
  }
  await writeFile(path, malformed);
  const before = await stat(path);
  vi.mocked(LocalStorage.setItem).mockClear();
  render(<OpenWith />);
  await screen.findByRole("heading", { name: path });
  await click("Open in TextEdit");
  await waitFor(() => expect(open).toHaveBeenCalledExactlyOnceWith(path, "com.apple.TextEdit"));
  await click("Open in Visual Studio Code");
  await waitFor(() => expect(open).toHaveBeenNthCalledWith(2, path, "com.microsoft.VSCode"));
  await click("Reveal in Finder");
  await waitFor(() => expect(showInFinder).toHaveBeenCalledExactlyOnceWith(path));
  expect(open).toHaveBeenCalledTimes(2);
  expect(LocalStorage.setItem).not.toHaveBeenCalled();
  expect(await readFile(path, "utf8")).toBe(malformed);
  expect((await stat(path)).mtimeMs).toBe(before.mtimeMs);
});

test("offers selection for a missing file without creating it or revealing the folder", async () => {
  const path = await createTemporaryPath("missing.yaml");
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: path });
  render(<OpenWith />);
  await screen.findByText(/Glossary File Is Unavailable/u);
  await click("Select Glossary File");
  expect(launchCommand).toHaveBeenCalledWith(expect.objectContaining({ name: "create-glossary-file" }));
  expect(open).not.toHaveBeenCalled();
  expect(showInFinder).not.toHaveBeenCalled();
  await expect(stat(path)).rejects.toMatchObject({ code: "ENOENT" });
});

test.each(["Open in TextEdit", "Reveal in Finder"])("rechecks a deleted file before %s", async (action) => {
  const path = await writeGlossary(malformed);
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: path });
  render(<OpenWith />);
  const button = await screen.findByRole("button", { name: action });
  await unlink(path);
  fireEvent.click(button);
  await waitFor(() =>
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Glossary File Is Unavailable" })),
  );
  expect(open).not.toHaveBeenCalled();
  expect(showInFinder).not.toHaveBeenCalled();
  await expect(stat(path)).rejects.toMatchObject({ code: "ENOENT" });
});

test.each([textEdit, code])("reports an unavailable $name and ignores a same-named application", async (editor) => {
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: await writeGlossary(malformed) });
  vi.mocked(getApplications).mockResolvedValue([{ ...editor, bundleId: "example.wrong" }]);
  render(<OpenWith />);
  await click(`Open in ${editor.name}`);
  await waitFor(() =>
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ title: `${editor.name} Is Unavailable` })),
  );
  expect(open).not.toHaveBeenCalled();
});

test.each([
  { action: "Open in TextEdit", operation: open, title: "Could Not Open in TextEdit" },
  { action: "Open in Visual Studio Code", operation: open, title: "Could Not Open in Visual Studio Code" },
  { action: "Reveal in Finder", operation: showInFinder, title: "Could Not Reveal in Finder" },
])("sanitizes failures from $action", async ({ action, operation, title }) => {
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: await writeGlossary(malformed) });
  vi.mocked(operation).mockRejectedValueOnce(new Error("Private file and definition"));
  render(<OpenWith />);
  await click(action);
  await waitFor(() =>
    expect(showFailureToast).toHaveBeenCalledExactlyOnceWith("Check file access and try again.", { title }),
  );
});

test("never opens the fallback when the active selection cannot be read", async () => {
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: await writeGlossary(malformed) });
  vi.mocked(LocalStorage.getItem).mockRejectedValueOnce(new Error("Storage unavailable"));
  render(<OpenWith />);
  await screen.findByRole("button", { name: "Retry" });
  expect(screen.queryAllByRole("article")).toHaveLength(0);
  expect(open).not.toHaveBeenCalled();
  expect(showInFinder).not.toHaveBeenCalled();
});
