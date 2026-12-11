// @vitest-environment jsdom
/// <reference lib="dom" />

import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { LaunchType, LocalStorage, getPreferenceValues, launchCommand } from "@raycast/api";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import AddTerm from "../commands/add-term/add-term";
import QuickAddTerm from "../commands/quick-add-term/quick-add-term";
import RevealGlossary from "../commands/reveal-glossary-file/reveal-glossary-file";
import SearchTerm from "../commands/search-term/search-term";
import { loadGlossary } from "../glossary/glossary";
import { createTemporaryPath, removeTemporaryDirectories, writeGlossary } from "../glossary/glossary-test-utils";
import { selectGlossaryFile } from "../glossary/select-glossary-file";
import { environment, raycastApiMocks } from "./raycast-api-stub";

const originalSupportPath = environment.supportPath;

beforeEach(async () => {
  vi.clearAllMocks();
  await LocalStorage.clear();
});
afterEach(async () => {
  cleanup();
  environment.supportPath = originalSupportPath;
  await removeTemporaryDirectories();
});

test("Add Term creates the default glossary only when the first entry is saved", async () => {
  vi.mocked(getPreferenceValues).mockReturnValue({});
  environment.supportPath = await createTemporaryPath("support");
  const path = join(environment.supportPath, "glossary.yaml");
  render(<AddTerm />);
  fireEvent.change(await screen.findByTestId("term"), { target: { value: "Alpha" } });
  fireEvent.change(screen.getByTestId("definition"), { target: { value: "First" } });
  await expect(readFile(path)).rejects.toMatchObject({ code: "ENOENT" });

  fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
  await screen.findByRole("heading", { name: "Term Added" });
  await expect(loadGlossary(path)).resolves.toEqual([{ definition: "First", term: "Alpha" }]);
  expect(LocalStorage.setItem).not.toHaveBeenCalled();
});

describe("selected Glossary File across commands", () => {
  test.each(["team-notes.yaml", "vocabulary.yml"])(
    "uses the exact %s path for search, adds, and file actions",
    async (filename) => {
      const legacy = await writeGlossary("terms: []\n", "legacy.yaml");
      vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: legacy });
      const path = await writeGlossary("terms:\n  - term: Alpha\n    definition: First\n", filename);
      await selectGlossaryFile(path);
      render(<SearchTerm />);
      const row = within(await screen.findByRole("article", { name: "Alpha" }));
      expect(row.getByRole("button", { name: "Open Glossary With…" }).dataset.path).toBe(path);
      cleanup();

      render(<AddTerm />);
      fireEvent.change(await screen.findByTestId("term"), { target: { value: "Bravo" } });
      fireEvent.change(screen.getByTestId("definition"), { target: { value: "Second" } });
      fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
      await screen.findByRole("heading", { name: "Term Added" });
      cleanup();

      await QuickAddTerm({ arguments: { definition: "Third", term: "Charlie" }, launchType: LaunchType.UserInitiated });
      await RevealGlossary();
      expect(raycastApiMocks.showInFinder).toHaveBeenCalledWith(path);
      await expect(loadGlossary(path)).resolves.toEqual([
        { definition: "First", term: "Alpha" },
        { definition: "Second", term: "Bravo" },
        { definition: "Third", term: "Charlie" },
      ]);
      expect(await readFile(legacy, "utf8")).toBe("terms: []\n");
    },
  );
});

describe("selection storage recovery", () => {
  test("Quick Add reports selection read failure without writing to the fallback", async () => {
    const fallback = await writeGlossary("terms: []\n", "legacy.yaml");
    vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: fallback });
    vi.mocked(LocalStorage.getItem).mockRejectedValueOnce(new Error("Storage unavailable"));
    await QuickAddTerm({ arguments: { definition: "First", term: "Alpha" }, launchType: LaunchType.UserInitiated });
    expect(raycastApiMocks.showToast).toHaveBeenCalledWith(
      expect.objectContaining({
        message: "Could not read the active Glossary File. Retry or use Select Glossary File.",
        title: "Could Not Add Term",
      }),
    );
    expect(await readFile(fallback, "utf8")).toBe("terms: []\n");
  });
});

describe("Search Term selection recovery", () => {
  test.each(["Error", "AbortError"])(
    "retries the selected path without a fallback after a storage %s",
    async (name) => {
      const path = await writeGlossary("terms:\n  - term: Selected\n    definition: Current file\n", "vocabulary.yml");
      await selectGlossaryFile(path);
      const failure = new Error("Storage unavailable");
      failure.name = name;
      vi.mocked(LocalStorage.getItem).mockRejectedValueOnce(failure);
      render(<SearchTerm />);
      await screen.findByText(/Could Not Read Glossary Selection/u);
      expect(screen.queryAllByRole("article")).toHaveLength(0);
      expect(raycastApiMocks.showToast).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole("button", { name: "Retry" }));
      expect(await screen.findByRole("article", { name: "Selected" })).toBeTruthy();
    },
  );
});

test("Add Term hides the old file while switching and ignores a late selection read", async () => {
  const first = await writeGlossary("terms: []\n", "first.yaml");
  const last = await writeGlossary("terms: []\n", "last.yaml");
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: first });
  const view = render(<AddTerm />);
  const openWith = { name: "Open Glossary With…" };
  expect((await screen.findByRole("button", openWith)).dataset.path).toBe(first);

  let finishRead!: (value: string) => void;
  // Hold the second lookup until the third file has loaded.
  // eslint-disable-next-line promise/avoid-new
  const pending = new Promise<string>((resolve) => {
    finishRead = resolve;
  });
  vi.mocked(LocalStorage.getItem).mockReturnValueOnce(pending);
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: "/tmp/pending.yaml" });
  view.rerender(<AddTerm />);
  expect(screen.getByText("Loading Glossary File")).toBeTruthy();
  expect(screen.queryByRole("button", { name: "Save Term" })).toBeNull();
  expect(screen.queryByRole("button", openWith)).toBeNull();

  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: last });
  view.rerender(<AddTerm />);
  expect((await screen.findByRole("button", openWith)).dataset.path).toBe(last);
  await act(async () => {
    finishRead(first);
    await pending;
  });
  expect(screen.getByRole("button", openWith).dataset.path).toBe(last);
});

describe("invalid active-file recovery", () => {
  test("opens file selection from Search Term when the selected file becomes invalid", async () => {
    const path = await writeGlossary("terms: []\n", "vocabulary.yml");
    await selectGlossaryFile(path);
    await writeFile(path, "terms: [broken\n");
    render(<SearchTerm />);
    const action = await screen.findByRole("button", { name: "Select Glossary File" });
    fireEvent.click(action);
    expect(launchCommand).toHaveBeenCalledWith({ name: "create-glossary-file", type: LaunchType.UserInitiated });
  });
});
