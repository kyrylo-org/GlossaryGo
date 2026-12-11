// @vitest-environment jsdom
/// <reference lib="dom" />

import { mkdir, open, writeFile, type FileHandle } from "node:fs/promises";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { getFrontmostApplication, getSelectedFinderItems, LocalStorage } from "@raycast/api";

import { commands } from "../../../package.json";
import { glossaryReadFileSystem } from "../../glossary/glossary-file";
import Command from "./create-glossary-file";
import { getSelectedGlossaryFile, selectGlossaryFile } from "../../glossary/select-glossary-file";
import { createTemporaryPath, removeTemporaryDirectories, writeGlossary } from "../../glossary/glossary-test-utils";

beforeEach(async () => {
  vi.clearAllMocks();
  vi.mocked(getSelectedFinderItems).mockReset().mockResolvedValue([]);
  await LocalStorage.clear();
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await removeTemporaryDirectories();
});

describe("Select Glossary File command", () => {
  test("keeps existing aliases pointed at the selector and omits standalone creation from root search", () => {
    expect(commands).toContainEqual(
      expect.objectContaining({ mode: "view", name: "create-glossary-file", title: "Select Glossary File" }),
    );
    expect(commands.map(({ title }) => title)).not.toContain("Create Glossary File");
  });

  test.each(["team-notes.yaml", "vocabulary.yml"])("validates and explicitly activates %s", async (filename) => {
    const path = await writeGlossary("terms:\n  - term: Alpha\n    definition: First\n", filename);
    render(<Command />);
    fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: path } });
    expect(await screen.findByText("Valid glossary: 1 term. Choose Use This Glossary to activate it.")).toBeTruthy();
    await expect(getSelectedGlossaryFile()).resolves.toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Use This Glossary" }));
    expect(await screen.findByRole("heading", { name: "Glossary File Selected" })).toBeTruthy();
    await expect(getSelectedGlossaryFile()).resolves.toBe(path);
    expect(LocalStorage.setItem).toHaveBeenCalledExactlyOnceWith("selected-glossary-file", path);
  });
});

describe("Glossary selection recovery", () => {
  test("canceling a picked file retains the active glossary", async () => {
    const active = await writeGlossary("terms: []\n", "active.yaml");
    await selectGlossaryFile(active);
    const candidate = await writeGlossary("terms: []\n", "candidate.yml");
    const view = render(<Command />);
    fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: candidate } });
    await screen.findByText("Valid glossary: 0 terms. Choose Use This Glossary to activate it.");
    fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: "" } });
    view.unmount();
    expect(await getSelectedGlossaryFile()).toBe(active);
  });

  test("invalid YAML keeps the active glossary and allows a corrected selection", async () => {
    const active = await writeGlossary("terms: []\n", "active.yaml");
    await selectGlossaryFile(active);
    const invalid = await writeGlossary("terms: [invalid\n", "invalid.yml");
    render(<Command />);
    fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: invalid } });
    expect((await screen.findByRole("alert")).textContent).toContain("Choose another existing YAML glossary file");
    expect(await getSelectedGlossaryFile()).toBe(active);
    const valid = await writeGlossary("terms: []\n", "repaired.yml");
    fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: valid } });
    await screen.findByText("Valid glossary: 0 terms. Choose Use This Glossary to activate it.");
    fireEvent.click(screen.getByRole("button", { name: "Use This Glossary" }));
    await screen.findByRole("heading", { name: "Glossary File Selected" });
    expect(await getSelectedGlossaryFile()).toBe(valid);
  });

  test.each(["picker", "Finder"])("revalidates a file changed after the %s preview", async (source) => {
    const active = await writeGlossary("terms: []\n", "active.yaml");
    await selectGlossaryFile(active);
    const candidate = await writeGlossary("terms: []\n", "candidate.yml");
    render(<Command />);
    if (source === "Finder") {
      vi.mocked(getSelectedFinderItems).mockResolvedValueOnce([{ path: candidate }]);
      fireEvent.click(screen.getByRole("button", { name: "Use Finder Selection" }));
    } else {
      fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: candidate } });
    }
    await screen.findByText("Valid glossary: 0 terms. Choose Use This Glossary to activate it.");
    await writeFile(candidate, "terms: [broken\n");
    fireEvent.click(screen.getByRole("button", { name: "Use This Glossary" }));
    await screen.findByRole("alert");
    expect(await getSelectedGlossaryFile()).toBe(active);
    expect(screen.queryByRole("heading", { name: "Glossary File Selected" })).toBeNull();
  });
});

describe("closing during activation", () => {
  test("cancels a pending validation without activating the candidate", async () => {
    const active = await writeGlossary("terms: []\n", "active.yaml");
    await selectGlossaryFile(active);
    const candidate = await writeGlossary("terms: []\n", "candidate.yml");
    const view = render(<Command />);
    fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: candidate } });
    await screen.findByText("Valid glossary: 0 terms. Choose Use This Glossary to activate it.");
    let release!: (handle: FileHandle) => void;
    // Delay the filesystem boundary while the user closes the command.
    // eslint-disable-next-line promise/avoid-new
    const pending = new Promise<FileHandle>((resolve) => {
      release = resolve;
    });
    vi.spyOn(glossaryReadFileSystem, "open").mockReturnValueOnce(pending);
    fireEvent.click(screen.getByRole("button", { name: "Use This Glossary" }));
    view.unmount();
    const handle = await open(candidate, "r");
    release(handle);
    await waitFor(() => expect(handle.fd).toBe(-1));
    expect(await getSelectedGlossaryFile()).toBe(active);
  });
});

describe("Use Finder Selection", () => {
  test("keeps a newer picker choice when Finder returns late", async () => {
    const fromFinder = await writeGlossary("terms: []\n");
    const picked = await writeGlossary("terms:\n  - term: Picked\n    definition: Newer\n");
    vi.mocked(getSelectedFinderItems).mockResolvedValueOnce([{ path: fromFinder }]);
    render(<Command />);
    fireEvent.click(screen.getByRole("button", { name: "Use Finder Selection" }));
    fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: picked } });
    await screen.findByText("Valid glossary: 1 term. Choose Use This Glossary to activate it.");
    expect(screen.getByTestId("glossary-file").getAttribute("value")).toBe(picked);
    expect(LocalStorage.setItem).not.toHaveBeenCalled();
  });

  test("previews a single file and requires explicit activation", async () => {
    const path = await writeGlossary("terms: []\n", "from-finder.yml");
    vi.mocked(getSelectedFinderItems).mockResolvedValueOnce([{ path }]);
    render(<Command />);
    fireEvent.click(screen.getByRole("button", { name: "Use Finder Selection" }));
    await screen.findByText("Valid glossary: 0 terms. Choose Use This Glossary to activate it.");
    expect(screen.getByTestId("glossary-file").getAttribute("value")).toBe(path);
    await expect(getSelectedGlossaryFile()).resolves.toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "Use This Glossary" }));
    await screen.findByRole("heading", { name: "Glossary File Selected" });
    await expect(getSelectedGlossaryFile()).resolves.toBe(path);
  });
});

describe("Finder selection recovery", () => {
  test("does not read a stale Finder selection when another app is frontmost", async () => {
    vi.mocked(getFrontmostApplication).mockResolvedValueOnce({
      bundleId: "com.apple.TextEdit",
      name: "TextEdit",
      path: "/System/Applications/TextEdit.app",
    });
    render(<Command />);
    fireEvent.click(screen.getByRole("button", { name: "Use Finder Selection" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Open this command from Finder");
    expect(getSelectedFinderItems).not.toHaveBeenCalled();
    expect(LocalStorage.setItem).not.toHaveBeenCalled();
  });
});

describe("Invalid Finder items", () => {
  test.each([0, 2])("rejects a selection of %i items without previewing the first", async (count) => {
    const path = await writeGlossary("terms: []\n");
    vi.mocked(getSelectedFinderItems).mockResolvedValueOnce(Array.from({ length: count }, () => ({ path })));
    const read = vi.spyOn(glossaryReadFileSystem, "open");
    render(<Command />);
    fireEvent.click(screen.getByRole("button", { name: "Use Finder Selection" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Select exactly one file in Finder");
    expect(read).not.toHaveBeenCalled();
    expect(LocalStorage.setItem).not.toHaveBeenCalled();
  });

  test("rejects a directory even when it has a YAML extension", async () => {
    const path = await createTemporaryPath("folder.yaml");
    await mkdir(path);
    vi.mocked(getSelectedFinderItems).mockResolvedValueOnce([{ path }]);
    render(<Command />);
    fireEvent.click(screen.getByRole("button", { name: "Use Finder Selection" }));
    expect((await screen.findByRole("alert")).textContent).toContain("Select a regular file in Finder");
    expect(LocalStorage.setItem).not.toHaveBeenCalled();
  });

  test("shows safe guidance if Finder is unavailable and clears the previous preview", async () => {
    const path = await writeGlossary("terms: []\n");
    vi.mocked(getSelectedFinderItems).mockRejectedValueOnce(new Error("private path"));
    render(<Command />);
    fireEvent.change(screen.getByTestId("glossary-file"), { target: { value: path } });
    await screen.findByText("Valid glossary: 0 terms. Choose Use This Glossary to activate it.");
    fireEvent.click(screen.getByRole("button", { name: "Use Finder Selection" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "Open this command from Finder with one file selected, or choose a file manually.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Use This Glossary" }));
    expect(screen.getByRole("alert").textContent).toContain("Select a valid existing");
    expect(LocalStorage.setItem).not.toHaveBeenCalled();
  });
});
