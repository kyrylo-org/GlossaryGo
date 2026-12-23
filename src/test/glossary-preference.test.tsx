// @vitest-environment jsdom
/// <reference lib="dom" />

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { environment, getPreferenceValues, LocalStorage, open } from "@raycast/api";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { parseAllDocuments } from "yaml";

import AddTerm from "../commands/add-term/add-term";
import { glossaryFileSystem } from "../glossary-repo/glossary-file-system";
import { createTemporaryPath, removeTemporaryDirectories, writeGlossary } from "./glossary-test-utils";
import { loadGlossary } from "../glossary-repo/load-glossary";
import { selectGlossaryFile } from "../glossary-repo/select-glossary-file";
import SearchTerm from "../commands/search-term/search-term";

const originalSupportPath = environment.supportPath;
const entry = { definition: "description1", term: "term1" };

beforeEach(async () => {
  vi.clearAllMocks();
  await LocalStorage.clear();
  environment.supportPath = await createTemporaryPath("support");
});

afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  environment.supportPath = originalSupportPath;
  await removeTemporaryDirectories();
});

const addTerm = async (path: string): Promise<void> => {
  const form = render(<AddTerm />);
  await screen.findByText(path);
  fireEvent.change(screen.getByTestId("term"), { target: { value: entry.term } });
  fireEvent.change(screen.getByTestId("definition"), { target: { value: entry.definition } });
  fireEvent.click(screen.getByRole("button", { name: "Save Term" }));
  await screen.findByRole("heading", { name: "Term Added" });
  form.unmount();
};

const searchPath = async (name: string): Promise<string | undefined> => {
  const result = within(await screen.findByRole("article", { name }));
  return result.getByRole("button", { name: "Open Glossary With…" }).dataset.path;
};

test("clearing Glossary File redirects Add, mounted Search reload and reopened Search to the default file", async () => {
  const source = "terms:\n  - term: Stale\n    definition: Original\n";
  const previous = await writeGlossary(source, "stale-glossary.yaml");
  const fallback = join(environment.supportPath, "glossary.yaml");
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: previous });
  const search = render(<SearchTerm />);
  expect(await searchPath("Stale")).toBe(previous);

  vi.mocked(getPreferenceValues).mockReturnValue({});
  const reads = vi.spyOn(glossaryFileSystem, "open");
  await addTerm(fallback);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "Sta" } });
  fireEvent.click(screen.getByRole("button", { name: "Reload Glossary" }));
  expect(open).toHaveBeenCalledExactlyOnceWith("raycast://extensions/kyrylo_avramenko/glossarygo/search-term");
  search.unmount();
  const reloaded = render(<SearchTerm />);
  expect(await searchPath(entry.term)).toBe(fallback);
  expect(screen.queryByRole("article", { name: "Stale" })).toBeNull();
  reloaded.unmount();

  render(<SearchTerm />);
  expect(await searchPath(entry.term)).toBe(fallback);
  expect(reads.mock.calls).toEqual([[fallback], [fallback]]);
  await expect(loadGlossary(fallback)).resolves.toEqual([entry]);
  await expect(readFile(previous, "utf8")).resolves.toBe(source);
});

test.each(["activated", "default"])("reloads the %s file in place", async (source) => {
  const path = await writeGlossary("terms: []\n");
  vi.mocked(getPreferenceValues).mockReturnValue({});
  if (source === "activated") {
    vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: "legacy.yaml" });
    await selectGlossaryFile(path);
  } else {
    environment.supportPath = dirname(path);
  }
  render(<SearchTerm />);
  await screen.findByText("No Terms in Glossary");
  await writeFile(path, "terms:\n  - term: Fresh\n    definition: Updated\n");
  fireEvent.click(screen.getByRole("button", { name: "Reload Glossary" }));
  expect(await searchPath("Fresh")).toBe(path);
  expect(open).not.toHaveBeenCalled();
});

test("Search treats a zero-byte file as empty and Add initializes it with one document", async () => {
  const path = await writeGlossary("");
  vi.mocked(getPreferenceValues).mockReturnValue({ glossaryFile: path });
  const search = render(<SearchTerm />);
  await screen.findByText("No Terms in Glossary");
  await expect(readFile(path, "utf8")).resolves.toBe("");
  search.unmount();

  await addTerm(path);
  const documents = parseAllDocuments(await readFile(path, "utf8"));
  expect(documents).toHaveLength(1);
  expect(documents[0].errors).toEqual([]);
  expect(documents[0].toJS()).toEqual({ terms: [entry] });
  render(<SearchTerm />);
  expect(await searchPath(entry.term)).toBe(path);
});
