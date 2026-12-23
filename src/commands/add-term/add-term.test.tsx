// @vitest-environment jsdom
/// <reference lib="dom" />

import { stat } from "node:fs/promises";
import { dirname, join } from "node:path";

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type * as RaycastUtils from "@raycast/utils";
import * as glossaryPaths from "../../glossary-repo/glossary-paths";
import type * as GlossaryRepoModule from "../../glossary-repo/glossary-repo";
import Command from "./add-term";
import { TermForm } from "../../components/term-form";
import { GlossaryError } from "../../glossary/glossary";
import type { GlossaryChange } from "../../glossary/apply-glossary-change";
import { createTemporaryPath, removeTemporaryDirectories, writeGlossary } from "../../test/glossary-test-utils";
import { loadGlossary } from "../../glossary-repo/load-glossary";
import { raycastApiMocks } from "../../test/raycast-api-stub";

const mocks = vi.hoisted(() => ({
  glossaryTarget: { createParent: false, path: "/tmp/glossary.yaml" },
  saveGlossaryChange: vi.fn<(path: string, change: GlossaryChange) => Promise<void>>(),
}));

vi.mock("@raycast/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof RaycastUtils>()),
  showFailureToast: vi.fn<(...args: unknown[]) => void>(),
}));
vi.mock("../../glossary-repo/get-glossary-target", () => ({
  getGlossaryTarget: (): Promise<{ createParent: boolean; path: string }> => Promise.resolve(mocks.glossaryTarget),
}));
vi.mock("../../glossary-repo/glossary-repo", async (importOriginal) => {
  const actual = await importOriginal<typeof GlossaryRepoModule>();
  return {
    ...actual,
    glossaryRepo: (location: GlossaryRepoModule.GlossaryLocation): GlossaryRepoModule.GlossaryRepo => {
      const glossary = actual.glossaryRepo(location);
      return {
        ...glossary,
        add: async (term) => mocks.saveGlossaryChange(location.path, { term, type: "add" }),
        edit: async (original, term) => mocks.saveGlossaryChange(location.path, { original, term, type: "edit" }),
      };
    },
  };
});

const valueOf = (id: string): string => {
  const field = screen.getByTestId(id);
  if (!(field instanceof globalThis.HTMLInputElement) && !(field instanceof globalThis.HTMLTextAreaElement)) {
    throw new TypeError(`Unexpected ${id} form field.`);
  }
  return field.value;
};

const expectPristineForm = (): ReturnType<typeof screen.getByTestId> => {
  const termField = screen.getByTestId("term");
  expect(valueOf("term")).toBe("");
  expect(valueOf("definition")).toBe("");
  expect(globalThis.document.activeElement).toBe(termField);
  expect(screen.queryByRole("alert")).toBeNull();
  return termField;
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.glossaryTarget = { createParent: false, path: "/tmp/glossary.yaml" };
  raycastApiMocks.closeMainWindow.mockResolvedValue();
  raycastApiMocks.showInFinder.mockResolvedValue();
  raycastApiMocks.showToast.mockResolvedValue();
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await removeTemporaryDirectories();
});

describe("standalone Add Term folder creation", () => {
  test("creates glossary.yaml in the selected folder only after a valid submission", async () => {
    const selectedFolder = dirname(await createTemporaryPath("placeholder"));
    const glossaryFile = join(selectedFolder, "glossary.yaml");
    const actual = await vi.importActual<typeof GlossaryRepoModule>("../../glossary-repo/glossary-repo");
    mocks.glossaryTarget = { createParent: false, path: glossaryFile };
    mocks.saveGlossaryChange.mockImplementation(async (path, change) =>
      change.type === "add" ? actual.glossaryRepo({ path }).add(change.term) : Promise.reject(new Error(change.type)),
    );

    render(<Command />);
    await screen.findByTestId("term");
    await expect(stat(glossaryFile)).rejects.toEqual(expect.objectContaining({ code: "ENOENT" }));

    fireEvent.change(screen.getByTestId("term"), { target: { value: " " } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    await expect(stat(glossaryFile)).rejects.toEqual(expect.objectContaining({ code: "ENOENT" }));

    fireEvent.change(screen.getByTestId("term"), { target: { value: "Folder Term" } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: "Created by Add Term" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));

    expect(await screen.findByRole("heading", { name: "Term Added" })).toBeTruthy();
    await expect(loadGlossary(glossaryFile)).resolves.toEqual([
      { definition: "Created by Add Term", term: "Folder Term" },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Add Another Term" }));
    expect(screen.getByRole("button", { name: "Open Glossary With…" }).dataset.path).toBe(glossaryFile);
  });
});

describe("standalone Add Term Open With action", () => {
  test("offers Open With for the effective Glossary File from the form", async () => {
    mocks.glossaryTarget.path = await writeGlossary("terms: []\n", "legacy.yaml");

    render(<Command />);
    await screen.findByTestId("term");

    expect(screen.getByRole("button", { name: "Open Glossary With…" }).dataset.path).toBe(mocks.glossaryTarget.path);
  });

  test("keeps Open With available without checking the file again as the form changes", async () => {
    mocks.glossaryTarget.path = await writeGlossary("terms: []\n", "legacy.yaml");
    const exists = vi.spyOn(glossaryPaths, "isExistingGlossaryFile");

    render(<Command />);
    await screen.findByTestId("term");
    expect(exists).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByTestId("term"), { target: { value: "Synthetic term" } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: "Synthetic definition" } });

    expect(screen.getByRole("button", { name: "Open Glossary With…" }).dataset.path).toBe(mocks.glossaryTarget.path);
    expect(exists).toHaveBeenCalledTimes(1);
  });
});

describe("standalone Add Term command", () => {
  test("shows saved values, supports Done, and starts another pristine focused form", async () => {
    mocks.saveGlossaryChange.mockResolvedValue();
    render(<Command />);
    await screen.findByTestId("term");
    const initialTermField = expectPristineForm();

    fireEvent.blur(initialTermField);
    expect(screen.getByRole("alert").textContent).toBe("Term must contain non-whitespace text.");

    fireEvent.change(initialTermField, { target: { value: "  API  " } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: "First line\nSecond line" } });
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));

    expect(await screen.findByRole("heading", { name: "Term Added" })).toBeTruthy();
    expect(screen.getByText(/API/).textContent).toContain("First line  \nSecond line");

    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(raycastApiMocks.closeMainWindow).toHaveBeenCalledOnce();

    fireEvent.click(screen.getByRole("button", { name: "Add Another Term" }));
    expect(expectPristineForm()).not.toBe(initialTermField);
  });

  test("keeps both entered values and shows an actionable error when saving fails", async () => {
    mocks.saveGlossaryChange.mockRejectedValue(new Error("write failed"));
    render(<Command />);
    await screen.findByTestId("term");

    fireEvent.change(screen.getByTestId("term"), { target: { value: "Retained Term" } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: "Retained definition" } });
    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));

    await waitFor(() =>
      expect(raycastApiMocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({
          message: "The glossary file could not be saved. Try again.",
          primaryAction: expect.objectContaining({ title: "Select Glossary File" }),
          title: "Could Not Save Term",
        }),
      ),
    );
    expect(valueOf("term")).toBe("Retained Term");
    expect(valueOf("definition")).toBe("Retained definition");
  });
});

describe("Add Term validation", () => {
  test("focuses the first invalid field and keeps whitespace errors until valid correction", async () => {
    render(<Command />);
    await screen.findByTestId("term");
    fireEvent.change(screen.getByTestId("term"), { target: { value: "  " } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: "\t" } });
    screen.getByTestId("definition").focus();
    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    expect(globalThis.document.activeElement).toBe(screen.getByTestId("term"));
    expect(mocks.saveGlossaryChange).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("term"), { target: { value: " " } });
    expect(screen.getAllByRole("alert")).toHaveLength(2);
    fireEvent.change(screen.getByTestId("term"), { target: { value: "Valid" } });
    expect(screen.getAllByRole("alert")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
    await waitFor(() => expect(globalThis.document.activeElement).toBe(screen.getByTestId("definition")));
    fireEvent.change(screen.getByTestId("definition"), { target: { value: "Valid definition" } });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("retains same-name fields after source failure and retries with literal definition", async () => {
    mocks.saveGlossaryChange.mockRejectedValueOnce(
      new GlossaryError("invalid-schema", "The glossary source is invalid."),
    );
    mocks.saveGlossaryChange.mockResolvedValueOnce();
    render(<Command />);
    await screen.findByTestId("term");
    fireEvent.change(screen.getByTestId("term"), { target: { value: "Duplicate" } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: " Literal\nDefinition " } });
    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
    await waitFor(() =>
      expect(raycastApiMocks.showToast).toHaveBeenCalledWith(
        expect.objectContaining({ message: "The glossary source is invalid." }),
      ),
    );
    expect(valueOf("term")).toBe("Duplicate");
    expect(valueOf("definition")).toBe(" Literal\nDefinition ");
    fireEvent.change(screen.getByTestId("term"), { target: { value: "  Corrected  " } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
    await screen.findByRole("heading", { name: "Term Added" });
    expect(mocks.saveGlossaryChange).toHaveBeenLastCalledWith("/tmp/glossary.yaml", {
      term: { definition: " Literal\nDefinition ", term: "Corrected" },
      type: "add",
    });
  });
});

describe("Edit Term form recovery", () => {
  test("prefills the captured entry and retains corrections on conflict until explicit reload", async () => {
    const original = { definition: "Original\nDefinition", term: "Original" };
    const onReload = vi.fn<() => Promise<void>>().mockResolvedValue();
    const onSaved = vi.fn<() => Promise<void>>().mockResolvedValue();
    mocks.saveGlossaryChange.mockRejectedValueOnce(new GlossaryError("stale-term", "Entry changed."));
    mocks.saveGlossaryChange.mockResolvedValueOnce();
    render(
      <TermForm
        glossaryFile="/tmp/glossary.yaml"
        mode="edit"
        original={original}
        onReload={onReload}
        onSaved={onSaved}
      />,
    );
    expect(valueOf("term")).toBe(original.term);
    expect(valueOf("definition")).toBe(original.definition);
    fireEvent.change(screen.getByTestId("term"), { target: { value: " " } });
    fireEvent.click(screen.getByRole("button", { name: "Update Term" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Term must contain non-whitespace text.");
    expect(globalThis.document.activeElement).toBe(screen.getByTestId("term"));
    fireEvent.change(screen.getByTestId("term"), { target: { value: " Renamed " } });
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByTestId("definition"), { target: { value: " Corrected\nDefinition " } });
    fireEvent.click(screen.getByRole("button", { name: "Update Term" }));
    await waitFor(() =>
      expect(raycastApiMocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Glossary Changed" })),
    );
    expect(valueOf("term")).toBe(" Renamed ");
    expect(valueOf("definition")).toBe(" Corrected\nDefinition ");
    expect(onReload).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    const toast = raycastApiMocks.showToast.mock.calls.find(
      ([options]) => (options as { title?: string }).title === "Glossary Changed",
    )?.[0] as { primaryAction: { onAction: () => void } };
    toast.primaryAction.onAction();
    await waitFor(() => expect(onReload).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "Update Term" }));
    await waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith({ definition: " Corrected\nDefinition ", term: "Renamed" }),
    );
    expect(mocks.saveGlossaryChange).toHaveBeenLastCalledWith("/tmp/glossary.yaml", {
      original,
      term: { definition: " Corrected\nDefinition ", term: "Renamed" },
      type: "edit",
    });
  });
});

describe("Term form after a saved term cannot be refreshed", () => {
  test("stops loading without allowing the saved term to be added twice", async () => {
    mocks.saveGlossaryChange.mockResolvedValue();
    render(
      <TermForm
        glossaryFile="/tmp/glossary.yaml"
        mode="add"
        onSaved={vi.fn<() => Promise<void>>().mockRejectedValue(new Error("reload failed"))}
      />,
    );
    const isLoading = (): string | undefined => screen.getByTestId("term").closest("section")?.dataset.loading;
    fireEvent.change(screen.getByTestId("term"), { target: { value: "API" } });
    fireEvent.change(screen.getByTestId("definition"), { target: { value: "Interface" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Term" }));
    expect(isLoading()).toBe("true");
    await waitFor(() =>
      expect(raycastApiMocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ title: "Term Saved" })),
    );
    await waitFor(() => expect(isLoading()).toBe("false"));

    fireEvent.click(screen.getByRole("button", { name: "Add Term" }));
    expect(mocks.saveGlossaryChange).toHaveBeenCalledOnce();
  });
});
