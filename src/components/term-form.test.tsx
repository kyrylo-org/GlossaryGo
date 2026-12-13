// @vitest-environment jsdom
/// <reference lib="dom" />

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { GlossaryError } from "../glossary/glossary-error";
import type { Term } from "../glossary/glossary-types";
import { saveGlossaryChange } from "../glossary-repo/save-glossary-change";
import { raycastApiMocks } from "../test/raycast-api-stub";
import { TermForm } from "./term-form";

vi.mock("../glossary-repo/save-glossary-change");
const save = vi.mocked(saveGlossaryChange);
const onSaved = vi.fn<(term: Term) => Promise<void>>();
const original = { definition: "Original", term: "API" };
const glossaryFile = "/synthetic/terms.yaml";

beforeEach(() => {
  save.mockReset().mockResolvedValue();
  onSaved.mockReset().mockResolvedValue();
  raycastApiMocks.showToast.mockReset().mockResolvedValue();
});
afterEach(cleanup);

const enterTerm = (mode: "add" | "edit"): ReturnType<typeof screen.getByRole> => {
  const props = { glossaryFile, onSaved, openWithAvailable: false };
  render(
    mode === "add" ? (
      <TermForm {...props} mode="add" />
    ) : (
      <TermForm {...props} mode="edit" original={original} onReload={() => Promise.resolve()} />
    ),
  );
  fireEvent.change(screen.getByTestId("term"), { target: { value: "  HTTP " } });
  fireEvent.change(screen.getByTestId("definition"), { target: { value: " New\nDefinition " } });
  return screen.getByRole("button", { name: mode === "add" ? "Add Term" : "Update Term" });
};

test.each(["add", "edit"] as const)("guards a pending %s and navigates even if the toast fails", async (mode) => {
  const pending = Promise.withResolvers<boolean>();
  save.mockImplementationOnce(async () => {
    await pending.promise;
  });
  raycastApiMocks.showToast.mockRejectedValueOnce(new Error("toast unavailable"));
  const submit = enterTerm(mode);
  fireEvent.click(submit);
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledOnce();
  expect(onSaved).not.toHaveBeenCalled();
  pending.resolve(true);
  await waitFor(() =>
    expect(onSaved).toHaveBeenCalledExactlyOnceWith({ definition: " New\nDefinition ", term: "HTTP" }),
  );
  expect(save).toHaveBeenCalledOnce();
});

test("reports refresh failure without allowing a duplicate write", async () => {
  onSaved.mockRejectedValueOnce(new Error("refresh failed"));
  const submit = enterTerm("edit");
  fireEvent.click(submit);
  await waitFor(() =>
    expect(raycastApiMocks.showToast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Term Saved" })),
  );
  fireEvent.click(submit);
  expect(save).toHaveBeenCalledOnce();
  expect(onSaved).toHaveBeenCalledOnce();
});

test.each([
  ["stale-term", "Glossary Changed"],
  ["file-changed", "Glossary Changed"],
  ["invalid-schema", "Could Not Save Term"],
] as const)("routes %s to the correct edit recovery and allows retry", async (code, title) => {
  save.mockRejectedValueOnce(new GlossaryError(code, "Update failed."));
  const submit = enterTerm("edit");
  fireEvent.click(submit);
  await waitFor(() => expect(raycastApiMocks.showToast).toHaveBeenCalledWith(expect.objectContaining({ title })));
  expect(onSaved).not.toHaveBeenCalled();
  fireEvent.click(submit);
  await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
  expect(save).toHaveBeenCalledTimes(2);
});
