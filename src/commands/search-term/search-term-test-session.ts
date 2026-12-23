/// <reference lib="dom" />

import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, vi } from "vitest";
import { stringify } from "yaml";
import { confirmAlert, getPreferenceValues } from "@raycast/api";
import type { GlossaryChange } from "../../glossary/apply-glossary-change";
import { raycastApiMocks } from "../../test/raycast-api-stub";
import type { Term } from "../../glossary/glossary-types";

const mocks = vi.hoisted(() => ({
  load: vi.fn<(path: string, signal?: AbortSignal) => Promise<readonly Term[]>>(),
  path: "/tmp/first.yaml",
  save: vi.fn<(path: string, change: GlossaryChange) => Promise<void>>(),
}));
vi.mock("../../glossary-repo/get-glossary-target", () => ({
  getGlossaryTarget: (): Promise<{ createParent: boolean; path: string }> =>
    Promise.resolve({ createParent: false, path: mocks.path }),
}));
vi.mock("../../glossary-repo/save-glossary-change", () => ({
  saveGlossaryChange: (path: string, change: GlossaryChange): Promise<void> => mocks.save(path, change),
}));
vi.mock("../../glossary-repo/load-glossary", () => ({
  loadGlossarySource: async (path: string, signal?: AbortSignal): Promise<string> =>
    stringify({ terms: await mocks.load(path, signal) }),
}));
export const terms = ["Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot", "Zulu"].map((term) => ({
  definition: `${term} definition`,
  term,
}));
export const names = (): Array<string | null> =>
  screen.queryAllByTestId("result").map((row) => row.getAttribute("aria-label"));
export const search = (value: string): void => {
  fireEvent.change(screen.getByRole("textbox"), { target: { value } });
};
export const copy = async (name: string, title = "Copy Definition"): Promise<void> => {
  raycastApiMocks.copy.mockClear();
  raycastApiMocks.showToast.mockClear();
  search(name);
  fireEvent.click(within(await screen.findByRole("article", { name })).getByRole("button", { name: title }));
  await waitFor(() => expect(raycastApiMocks.copy).toHaveBeenCalled());
  await waitFor(() => expect(raycastApiMocks.showToast).toHaveBeenCalled());
  search("");
};
export const reload = (): void => {
  fireEvent.click(screen.getAllByRole("button", { name: "Reload Glossary" })[0]);
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.load.mockReset();
  mocks.save.mockReset();
  mocks.path = "/tmp/first.yaml";
  vi.mocked(getPreferenceValues).mockReturnValue({});
  mocks.load.mockResolvedValue(terms);
  mocks.save.mockResolvedValue();
  vi.mocked(confirmAlert).mockResolvedValue(false);
  raycastApiMocks.copy.mockResolvedValue();
  raycastApiMocks.showToast.mockResolvedValue();
});
afterEach(cleanup);

export { mocks };
