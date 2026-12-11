import { describe, expect, test, vi, type Mock } from "vitest";

import { GlossaryError } from "../glossary/glossary";
import type { Term } from "../glossary/glossary-types";
import {
  getInitialTerm,
  runTermFormSubmission,
  type TermFormErrors,
  validateTermField,
  validateTermForm,
} from "./term-form-logic";

type SaveTerm = (...terms: Term[]) => Promise<void>;

const glossaryWith = (save: SaveTerm): Readonly<{ add: SaveTerm; edit: SaveTerm }> => ({ add: save, edit: save });

const values = {
  definition: "  First line\nSecond line  ",
  term: "  API  ",
};

type TestCallbacks = Readonly<{
  onEditConflict: Mock<(message: string) => Promise<void>>;
  onErrors: Mock<(errors: TermFormErrors) => void>;
  onPostSaveFailure: Mock<() => Promise<void>>;
  onSaved: Mock<(term: Term) => Promise<void>>;
  onSaveFailure: Mock<(message: string) => Promise<void>>;
  onSaveSuccess: Mock<(term: Term) => Promise<void>>;
  onSubmittingChange: Mock<(isSubmitting: boolean) => void>;
}>;

const createCallbacks = (): TestCallbacks => ({
  onEditConflict: vi.fn<(message: string) => Promise<void>>().mockResolvedValue(),
  onErrors: vi.fn<(errors: TermFormErrors) => void>(),
  onPostSaveFailure: vi.fn<() => Promise<void>>().mockResolvedValue(),
  onSaveFailure: vi.fn<(message: string) => Promise<void>>().mockResolvedValue(),
  onSaveSuccess: vi.fn<(term: Term) => Promise<void>>().mockResolvedValue(),
  onSaved: vi.fn<(term: Term) => Promise<void>>().mockResolvedValue(),
  onSubmittingChange: vi.fn<(isSubmitting: boolean) => void>(),
});

describe("term form initialization", () => {
  test("initializes edit fields from the selected term snapshot", () => {
    expect(
      getInitialTerm({
        mode: "edit",
        original: { definition: "Selected definition", term: "Selected Term" },
      }),
    ).toEqual({ definition: "Selected definition", term: "Selected Term" });
  });
});

describe("term form validation", () => {
  test("trims the term while preserving a meaningful definition exactly", () => {
    expect(validateTermForm(values)).toEqual({
      errors: {},
      term: { definition: values.definition, term: "API" },
    });
  });

  test("rejects a blank term and whitespace-only definition", () => {
    expect(validateTermForm({ definition: " \n ", term: "  " })).toEqual({
      errors: {
        definition: "Definition must contain non-whitespace text.",
        term: "Term must contain non-whitespace text.",
      },
    });
  });

  test("validates individual fields for blur feedback", () => {
    expect(validateTermField("term", " ")).toBe("Term must contain non-whitespace text.");
    expect(validateTermField("definition", "Definition")).toBeNull();
  });
});

describe("runTermFormSubmission add changes", () => {
  test("submits an add with the normalized term", async () => {
    const callbacks = createCallbacks();
    const saveChange = vi.fn<SaveTerm>().mockResolvedValue();
    const submitting = { current: false };

    await expect(
      runTermFormSubmission({
        ...callbacks,
        glossary: glossaryWith(saveChange),
        mode: "add",
        submitting,
        values,
      }),
    ).resolves.toBe(true);

    expect(saveChange).toHaveBeenCalledWith({ definition: values.definition, term: "API" });
    expect(callbacks.onSaveSuccess).toHaveBeenCalledWith({ definition: values.definition, term: "API" });
    expect(callbacks.onSaved).toHaveBeenCalledWith({ definition: values.definition, term: "API" });
    expect(submitting.current).toBe(true);
  });
});

describe("runTermFormSubmission edit changes", () => {
  test("submits an edit with the original snapshot", async () => {
    const callbacks = createCallbacks();
    const original = { definition: "Old definition", term: "API" };
    const saveChange = vi.fn<SaveTerm>().mockResolvedValue();

    await runTermFormSubmission({
      ...callbacks,
      glossary: glossaryWith(saveChange),
      mode: "edit",
      original,
      submitting: { current: false },
      values,
    });

    expect(saveChange).toHaveBeenCalledWith(original, { definition: values.definition, term: "API" });
    expect(callbacks.onSaveSuccess).toHaveBeenCalledWith({ definition: values.definition, term: "API" });
    expect(callbacks.onSaved).toHaveBeenCalledWith({ definition: values.definition, term: "API" });
  });
});

describe("runTermFormSubmission failures", () => {
  test("reports source validation failure and allows retry", async () => {
    const callbacks = createCallbacks();
    const submitting = { current: false };
    const saveChange = vi
      .fn<SaveTerm>()
      .mockRejectedValue(new GlossaryError("invalid-schema", "The glossary source is invalid."));

    await expect(
      runTermFormSubmission({
        ...callbacks,
        glossary: glossaryWith(saveChange),
        mode: "add",
        submitting,
        values,
      }),
    ).resolves.toBe(false);

    expect(callbacks.onErrors).toHaveBeenLastCalledWith({});
    expect(callbacks.onSaveFailure).toHaveBeenCalledWith("The glossary source is invalid.");
    expect(callbacks.onSubmittingChange).toHaveBeenLastCalledWith(false);
    expect(submitting.current).toBe(false);
  });

  test("does not leave the form or alter entered values when saving fails", async () => {
    const callbacks = createCallbacks();
    const enteredValues = { definition: "Definition stays", term: "Term stays" };

    await runTermFormSubmission({
      ...callbacks,
      glossary: glossaryWith(vi.fn<SaveTerm>().mockRejectedValue(new Error())),
      mode: "add",
      submitting: { current: false },
      values: enteredValues,
    });

    expect(enteredValues).toEqual({ definition: "Definition stays", term: "Term stays" });
    expect(callbacks.onSaveSuccess).not.toHaveBeenCalled();
    expect(callbacks.onSaved).not.toHaveBeenCalled();
    expect(callbacks.onSaveFailure).toHaveBeenCalledWith("The glossary file could not be saved. Try again.");
  });
});

describe("runTermFormSubmission edit failure routing", () => {
  test("reports edit source validation failure without conflict recovery", async () => {
    const callbacks = createCallbacks();

    await runTermFormSubmission({
      ...callbacks,
      glossary: glossaryWith(
        vi.fn<SaveTerm>().mockRejectedValue(new GlossaryError("invalid-schema", "The glossary source is invalid.")),
      ),
      mode: "edit",
      original: { definition: "Old definition", term: "API" },
      submitting: { current: false },
      values,
    });

    expect(callbacks.onErrors).toHaveBeenLastCalledWith({});
    expect(callbacks.onEditConflict).not.toHaveBeenCalled();
    expect(callbacks.onSaveFailure).toHaveBeenCalledWith("The glossary source is invalid.");
  });

  test.each([
    ["stale-term", "The selected term changed or was removed. Reload the glossary and try again."],
    ["file-changed", "The glossary changed while saving. Try again."],
  ] as const)("routes an edit %s failure to conflict recovery", async (code, message) => {
    const callbacks = createCallbacks();
    const submitting = { current: false };

    await expect(
      runTermFormSubmission({
        ...callbacks,
        glossary: glossaryWith(vi.fn<SaveTerm>().mockRejectedValue(new GlossaryError(code, message))),
        mode: "edit",
        original: { definition: "Old definition", term: "API" },
        submitting,
        values,
      }),
    ).resolves.toBe(false);

    expect(callbacks.onEditConflict).toHaveBeenCalledWith(message);
    expect(callbacks.onSaveFailure).not.toHaveBeenCalled();
    expect(callbacks.onSubmittingChange).toHaveBeenLastCalledWith(false);
    expect(submitting.current).toBe(false);
  });
});

describe("runTermFormSubmission safe fallback", () => {
  test("uses a safe message for an unknown save failure", async () => {
    const callbacks = createCallbacks();

    await runTermFormSubmission({
      ...callbacks,
      glossary: glossaryWith(vi.fn<SaveTerm>().mockRejectedValue(new Error("secret path and stack"))),
      mode: "add",
      submitting: { current: false },
      values,
    });

    expect(callbacks.onSaveFailure).toHaveBeenCalledWith("The glossary file could not be saved. Try again.");
  });
});

describe("runTermFormSubmission guarding", () => {
  test("blocks a second submission synchronously while the save is pending", async () => {
    const pendingSave = Promise.withResolvers<number>();
    const saveChange = vi.fn<SaveTerm>(async () => {
      await pendingSave.promise;
    });
    const callbacks = createCallbacks();
    const submitting = { current: false };
    const first = runTermFormSubmission({
      ...callbacks,
      glossary: glossaryWith(saveChange),
      mode: "add",
      submitting,
      values,
    });
    const second = runTermFormSubmission({
      ...callbacks,
      glossary: glossaryWith(saveChange),
      mode: "add",
      submitting,
      values,
    });

    await expect(second).resolves.toBe(false);
    expect(saveChange).toHaveBeenCalledTimes(1);
    pendingSave.resolve(1);
    await expect(first).resolves.toBe(true);
  });
});

describe("runTermFormSubmission edit guarding", () => {
  test("blocks a second edit submission while the selected snapshot save is pending", async () => {
    const pendingSave = Promise.withResolvers<number>();
    const saveChange = vi.fn<SaveTerm>(async () => {
      await pendingSave.promise;
    });
    const callbacks = createCallbacks();
    const submitting = { current: false };
    const options = {
      ...callbacks,
      glossary: glossaryWith(saveChange),
      mode: "edit" as const,
      original: { definition: "Old definition", term: "API" },
      submitting,
      values,
    };

    const first = runTermFormSubmission(options);
    await expect(runTermFormSubmission(options)).resolves.toBe(false);
    expect(saveChange).toHaveBeenCalledTimes(1);
    pendingSave.resolve(1);
    await expect(first).resolves.toBe(true);
  });
});

describe("runTermFormSubmission post-save handling", () => {
  test("continues navigation when the success notification fails", async () => {
    const callbacks = createCallbacks();
    callbacks.onSaveSuccess.mockRejectedValue(new Error("notification failed"));
    const submitting = { current: false };

    await expect(
      runTermFormSubmission({
        ...callbacks,
        glossary: glossaryWith(vi.fn<SaveTerm>().mockResolvedValue()),
        mode: "add",
        submitting,
        values,
      }),
    ).resolves.toBe(true);

    expect(callbacks.onSaved).toHaveBeenCalledWith({ definition: values.definition, term: "API" });
    expect(callbacks.onSaveFailure).not.toHaveBeenCalled();
    expect(callbacks.onPostSaveFailure).not.toHaveBeenCalled();
    expect(callbacks.onSubmittingChange).not.toHaveBeenLastCalledWith(false);
    expect(submitting.current).toBe(true);
  });

  test("does not report or unlock a persisted save when post-save refresh fails", async () => {
    const callbacks = createCallbacks();
    callbacks.onSaved.mockRejectedValue(new Error("refresh failed"));
    const submitting = { current: false };

    await expect(
      runTermFormSubmission({
        ...callbacks,
        glossary: glossaryWith(vi.fn<SaveTerm>().mockResolvedValue()),
        mode: "edit",
        original: { definition: "Old definition", term: "API" },
        submitting,
        values,
      }),
    ).resolves.toBe(true);

    expect(callbacks.onSaveFailure).not.toHaveBeenCalled();
    expect(callbacks.onPostSaveFailure).toHaveBeenCalledOnce();
    expect(callbacks.onSubmittingChange).not.toHaveBeenLastCalledWith(false);
    expect(submitting.current).toBe(true);
  });
});
