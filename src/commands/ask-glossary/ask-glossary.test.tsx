// @vitest-environment jsdom
/// <reference lib="dom" />

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { AI, confirmAlert, environment } from "@raycast/api";

import Command, { AskGlossaryCommand, type AskGlossaryCommandDependencies } from "./ask-glossary";
import { GlossaryError } from "../../glossary/glossary-error";
import type * as GlossaryRepoModule from "../../glossary-repo/glossary-repo";
import type { Term } from "../../glossary/glossary-types";

const defaultMocks = vi.hoisted(() => ({
  load: vi.fn<(path: string) => Promise<readonly Term[]>>(),
  path: "/synthetic/custom.yaml",
  target: vi.fn<() => { createParent: boolean; path: string }>(),
}));
vi.mock("../../glossary-repo/get-glossary-target", () => ({ getGlossaryTarget: defaultMocks.target }));
vi.mock("../../glossary-repo/glossary-repo", async (importOriginal) => {
  const actual = await importOriginal<typeof GlossaryRepoModule>();
  return {
    ...actual,
    glossaryRepo: (location: GlossaryRepoModule.GlossaryLocation): GlossaryRepoModule.GlossaryRepo => ({
      ...actual.glossaryRepo(location),
      load: async () => defaultMocks.load(location.path),
    }),
  };
});

const oneTerm = [{ definition: "Application Programming Interface", term: "API" }] as const;

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };

const deferred = <T,>(): Deferred<T> => {
  let settle!: (value: T) => void;
  // eslint-disable-next-line promise/avoid-new
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, resolve: settle };
};

const settle = async <T,>(pending: Deferred<T>, value: T): Promise<void> =>
  act(async () => {
    pending.resolve(value);
    await pending.promise;
  });

const createDependencies = (): {
  askAi: ReturnType<typeof vi.fn<AskGlossaryCommandDependencies["askAi"]>>;
  canAccessAi: ReturnType<typeof vi.fn<AskGlossaryCommandDependencies["canAccessAi"]>>;
  confirmDisclosure: ReturnType<typeof vi.fn<AskGlossaryCommandDependencies["confirmDisclosure"]>>;
  loadTerms: ReturnType<typeof vi.fn<AskGlossaryCommandDependencies["loadTerms"]>>;
} => ({
  askAi: vi.fn<AskGlossaryCommandDependencies["askAi"]>().mockResolvedValue("The API is an interface."),
  canAccessAi: vi.fn<AskGlossaryCommandDependencies["canAccessAi"]>().mockReturnValue(true),
  confirmDisclosure: vi.fn<AskGlossaryCommandDependencies["confirmDisclosure"]>().mockResolvedValue(true),
  loadTerms: vi.fn<AskGlossaryCommandDependencies["loadTerms"]>().mockResolvedValue(oneTerm),
});

type Dependencies = ReturnType<typeof createDependencies>;

type AiControl = {
  emit: (chunk: string) => void;
  finish: (answer: string) => Promise<void>;
  signal: () => AbortSignal | undefined;
};

const controlAi = (dependencies: Dependencies): AiControl => {
  const pending = deferred<string>();
  let options: Parameters<AskGlossaryCommandDependencies["askAi"]>[1] | undefined;
  dependencies.askAi.mockImplementationOnce((_prompt, received) => {
    options = received;
    return pending.promise;
  });
  return {
    emit: (chunk): void => {
      act(() => options?.onData(chunk));
    },
    finish: async (answer): Promise<void> => settle(pending, answer),
    signal: (): AbortSignal | undefined => options?.signal,
  };
};

const isLoading = (): string | undefined =>
  screen.getByRole("button", { name: "Ask Another Question" }).closest("section")?.dataset.loading;

const ask = (question: string): void => {
  fireEvent.change(screen.getByTestId("question"), { target: { value: question } });
  fireEvent.click(screen.getByRole("button", { name: "Ask Glossary" }));
};

const questionValue = (): string => {
  const field = screen.getByTestId("question");
  if (!(field instanceof globalThis.HTMLTextAreaElement)) {
    throw new TypeError("Expected a question textarea.");
  }
  return field.value;
};

const answerDetail = (): string => {
  const markdown = globalThis.document.querySelector("section pre");
  if (!markdown) {
    throw new TypeError("Expected an answer detail.");
  }
  return markdown.textContent ?? "";
};

beforeEach(() => {
  vi.clearAllMocks();
  defaultMocks.path = "/synthetic/custom.yaml";
  defaultMocks.target.mockImplementation(() => ({ createParent: false, path: defaultMocks.path }));
  defaultMocks.load.mockResolvedValue(oneTerm);
  vi.mocked(confirmAlert).mockResolvedValue(true);
  vi.mocked(environment.canAccess).mockReturnValue(true);
});
afterEach(cleanup);

// eslint-disable-next-line max-lines-per-function
describe("Ask Glossary disclosure", () => {
  test("opening and typing show the question and privacy disclosure without starting work", () => {
    const dependencies = createDependencies();
    render(<AskGlossaryCommand dependencies={dependencies} />);

    expect(screen.getByText("Question")).toBeTruthy();
    expect(
      screen.getByText(
        "If processing proceeds, your question and every term and definition in the Glossary are sent to Raycast AI. Glossaries over the 32 KiB context limit are refused and not sent. Opening this command alone sends nothing.",
      ),
    ).toBeTruthy();
    fireEvent.change(screen.getByTestId("question"), { target: { value: "What is API?" } });
    expect(questionValue()).toBe("What is API?");
    expect(dependencies.confirmDisclosure).not.toHaveBeenCalled();
    expect(dependencies.loadTerms).not.toHaveBeenCalled();
    expect(dependencies.askAi).not.toHaveBeenCalled();
  });

  test("rejects whitespace as a field error before confirmation", () => {
    const dependencies = createDependencies();
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("   \n  ");

    expect(screen.getByRole("alert").textContent).toBe("Enter a question.");
    expect(dependencies.confirmDisclosure).not.toHaveBeenCalled();
    expect(dependencies.loadTerms).not.toHaveBeenCalled();
  });

  test("cancelling confirmation retains the question and sends nothing", async () => {
    const dependencies = createDependencies();
    dependencies.confirmDisclosure.mockResolvedValue(false);
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");

    await waitFor(() => expect(dependencies.confirmDisclosure).toHaveBeenCalledOnce());
    expect(questionValue()).toBe("What is API?");
    expect(dependencies.loadTerms).not.toHaveBeenCalled();
    expect(dependencies.askAi).not.toHaveBeenCalled();
  });

  test("acceptance permits one attempt and is remembered only for the mounted session", async () => {
    const dependencies = createDependencies();
    const first = render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    expect(dependencies.confirmDisclosure).toHaveBeenCalledOnce();

    fireEvent.click(await screen.findByRole("button", { name: "Ask Another Question" }));
    expect(questionValue()).toBe("");
    ask("Explain API again");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledTimes(2));
    expect(dependencies.confirmDisclosure).toHaveBeenCalledOnce();

    first.unmount();
    render(<AskGlossaryCommand dependencies={dependencies} />);
    ask("What is API?");
    await waitFor(() => expect(dependencies.confirmDisclosure).toHaveBeenCalledTimes(2));
  });
});

describe("Ask Glossary disclosure recovery", () => {
  test("keeps the question and retries confirmation after a dialog error", async () => {
    const dependencies = createDependencies();
    dependencies.confirmDisclosure.mockRejectedValueOnce(new Error("private dialog error"));
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");
    expect((await screen.findByRole("alert")).textContent).toBe("Could not confirm sharing. Try again.");
    expect(questionValue()).toBe("What is API?");
    expect(dependencies.canAccessAi).not.toHaveBeenCalled();
    expect(dependencies.loadTerms).not.toHaveBeenCalled();
    expect(dependencies.askAi).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Ask Glossary" }));
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    expect(dependencies.confirmDisclosure).toHaveBeenCalledTimes(2);
  });

  test("ignores late consent after the command closes", async () => {
    const dependencies = createDependencies();
    const confirmation = deferred<boolean>();
    dependencies.confirmDisclosure.mockReturnValueOnce(confirmation.promise);
    const view = render(<AskGlossaryCommand dependencies={dependencies} />);
    ask("What is API?");
    view.unmount();
    await settle(confirmation, true);
    expect(dependencies.loadTerms).not.toHaveBeenCalled();
    expect(dependencies.askAi).not.toHaveBeenCalled();
  });
});

// eslint-disable-next-line max-lines-per-function
describe("Ask Glossary response", () => {
  test("shows streamed chunks while loading and replaces them with the final answer", async () => {
    const dependencies = createDependencies();
    const ai = controlAi(dependencies);
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    expect(isLoading()).toBe("true");
    ai.emit("The API ");
    ai.emit("is useful.");
    expect(answerDetail()).toBe("The API is useful&#46;");
    await ai.finish("Authoritative final answer.");
    expect(answerDetail()).toBe("Authoritative final answer&#46;");
    expect(isLoading()).toBe("false");
  });

  test.each([
    ["**bold**", "&#42;&#42;bold&#42;&#42;"],
    ["[link](url)", "&#91;link&#93;&#40;url&#41;"],
    ["![image](url)", "&#33;&#91;image&#93;&#40;url&#41;"],
    ['<img src="x">', "&#60;img src&#61;&#34;x&#34;&#62;"],
    ["# Heading\n\n  next", "&#35; Heading  \n&#160;  \n&#32;&#32;next"],
  ])("shows %s literally in streamed and final answers", async (input, expected) => {
    const dependencies = createDependencies();
    const ai = controlAi(dependencies);
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    ai.emit(`Streaming ${input}`);
    expect(answerDetail()).toBe(`Streaming ${expected}`);
    await ai.finish(`Final ${input}`);
    expect(answerDetail()).toBe(`Final ${expected}`);
  });

  test.each([
    {
      message: "Raycast AI access is unavailable. Check Raycast AI settings and try again.",
      name: "access",
      prepare: (dependencies: Dependencies): void => {
        dependencies.canAccessAi.mockReturnValue(false);
      },
    },
    {
      message: "No glossary file exists at this path. Add a term to create it.",
      name: "file",
      prepare: (dependencies: Dependencies): void => {
        dependencies.loadTerms.mockRejectedValue(
          new GlossaryError("missing", "No glossary file exists at this path. Add a term to create it."),
        );
      },
    },
    {
      message: "The glossary could not be loaded. Try again.",
      name: "unknown file error",
      prepare: (dependencies: Dependencies): void => {
        dependencies.loadTerms.mockRejectedValue(new Error("private filesystem detail"));
      },
    },
    {
      message: "The glossary is empty. Add terms before asking a question.",
      name: "empty glossary",
      prepare: (dependencies: Dependencies): void => {
        dependencies.loadTerms.mockResolvedValue([]);
      },
    },
    {
      message: "The glossary context exceeds the 32 KiB limit. Reduce the glossary size and try again.",
      name: "context limit",
      prepare: (dependencies: Dependencies): void => {
        dependencies.loadTerms.mockResolvedValue([{ definition: "x".repeat(32_768), term: "Huge" }]);
      },
    },
    {
      message: "Raycast AI could not answer this question. Try again.",
      name: "AI",
      prepare: (dependencies: Dependencies): void => {
        dependencies.askAi.mockRejectedValue(new Error("secret service detail"));
      },
    },
  ])("renders a safe actionable $name failure", async ({ prepare, message }) => {
    const dependencies = createDependencies();
    prepare(dependencies);
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");

    expect(await screen.findByText(message)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask Another Question" })).toBeTruthy();
    expect(dependencies.askAi).toHaveBeenCalledTimes(
      message === "Raycast AI could not answer this question. Try again." ? 1 : 0,
    );
  });

  test("Ask Another Question aborts the active signal and ignores its late chunks and completion", async () => {
    const dependencies = createDependencies();
    const ai = controlAi(dependencies);
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "Ask Another Question" }));
    expect(ai.signal()?.aborted).toBe(true);
    expect(questionValue()).toBe("");
    ai.emit("late chunk");
    await ai.finish("late final answer");
    expect(screen.queryByText(/late chunk|late final answer/)).toBeNull();
    expect(questionValue()).toBe("");
  });

  test("late chunks and completion from an aborted request cannot overwrite its replacement answer", async () => {
    const dependencies = createDependencies();
    const first = controlAi(dependencies);
    const second = controlAi(dependencies);
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("First question");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByRole("button", { name: "Ask Another Question" }));
    ask("Second question");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledTimes(2));

    second.emit("Current answer in progress.");
    expect(answerDetail()).toBe("Current answer in progress&#46;");
    first.emit("STALE CHUNK");
    await first.finish("STALE FINAL");
    expect(answerDetail()).toBe("Current answer in progress&#46;");
    expect(isLoading()).toBe("true");

    second.emit(" More context.");
    expect(answerDetail()).toBe("Current answer in progress&#46; More context&#46;");
    await second.finish("Current final answer.");
    expect(answerDetail()).toBe("Current final answer&#46;");
  });

  test("ignores late chunks from a completed answer during a new request", async () => {
    const dependencies = createDependencies();
    const first = controlAi(dependencies);
    const second = controlAi(dependencies);
    render(<AskGlossaryCommand dependencies={dependencies} />);
    ask("First question");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    await first.finish("First answer");
    fireEvent.click(screen.getByRole("button", { name: "Ask Another Question" }));
    ask("Second question");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledTimes(2));
    second.emit("New");
    first.emit("Old");
    expect(answerDetail()).toBe("New");
    await second.finish("New answer");
  });

  test("two submissions while confirmation is pending start one confirmation and one request", async () => {
    const dependencies = createDependencies();
    const pendingConfirmation = deferred<boolean>();
    dependencies.confirmDisclosure.mockReturnValue(pendingConfirmation.promise);
    render(<AskGlossaryCommand dependencies={dependencies} />);

    fireEvent.change(screen.getByTestId("question"), { target: { value: "What is API?" } });
    const submit = screen.getByRole("button", { name: "Ask Glossary" });
    fireEvent.click(submit);
    fireEvent.click(submit);
    expect(dependencies.confirmDisclosure).toHaveBeenCalledOnce();
    await settle(pendingConfirmation, true);
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
  });

  test("two submit gestures while AI is pending start one request", async () => {
    const dependencies = createDependencies();
    const pending = deferred<string>();
    dependencies.askAi.mockResolvedValueOnce("First answer").mockReturnValueOnce(pending.promise);
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    fireEvent.click(await screen.findByRole("button", { name: "Ask Another Question" }));
    fireEvent.change(screen.getByTestId("question"), { target: { value: "Explain API again" } });
    const submit = screen.getByRole("button", { name: "Ask Glossary" });
    act(() => {
      submit.click();
      submit.click();
    });
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledTimes(2));
    await settle(pending, "Done");
  });

  test("unmount aborts the active signal and ignores late callbacks", async () => {
    const dependencies = createDependencies();
    const ai = controlAi(dependencies);
    const view = render(<AskGlossaryCommand dependencies={dependencies} />);

    ask("What is API?");
    await waitFor(() => expect(dependencies.askAi).toHaveBeenCalledOnce());
    view.unmount();
    expect(ai.signal()?.aborted).toBe(true);
    ai.emit("late chunk");
    await ai.finish("late final answer");
    expect(screen.queryByText(/late chunk|late final answer/)).toBeNull();
  });
});

// eslint-disable-next-line max-lines-per-function
describe("Ask Glossary failure recovery", () => {
  test("Edit Question preserves an overlong submission and allows correction without repeating disclosure", async () => {
    const dependencies = createDependencies();
    const original = `  ${"q".repeat(2_001)}\n`;
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask(original);

    expect(await screen.findByText("Questions must be 2,000 characters or fewer.")).toBeTruthy();
    expect(dependencies.loadTerms).not.toHaveBeenCalled();
    expect(dependencies.askAi).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Edit Question" }));
    expect(questionValue()).toBe(original);
    ask("What is API?");
    await waitFor(() => expect(answerDetail()).toBe("The API is an interface&#46;"));
    expect(dependencies.askAi).toHaveBeenCalledOnce();
    expect(dependencies.confirmDisclosure).toHaveBeenCalledOnce();
  });

  test("Edit Question retries an AI failure with the exact submitted question and no repeat disclosure", async () => {
    const dependencies = createDependencies();
    const original = "  What is API?\nExplain it.  ";
    dependencies.askAi.mockRejectedValueOnce(new Error("service unavailable"));
    render(<AskGlossaryCommand dependencies={dependencies} />);

    ask(original);

    expect(await screen.findByText("Raycast AI could not answer this question. Try again.")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Edit Question" }));
    expect(questionValue()).toBe(original);
    fireEvent.click(screen.getByRole("button", { name: "Ask Glossary" }));
    await waitFor(() => expect(answerDetail()).toBe("The API is an interface&#46;"));
    expect(dependencies.askAi).toHaveBeenCalledTimes(2);
    expect(dependencies.askAi.mock.calls[1][0]).toBe(dependencies.askAi.mock.calls[0][0]);
    expect(dependencies.loadTerms).toHaveBeenCalledTimes(2);
    expect(dependencies.confirmDisclosure).toHaveBeenCalledOnce();
  });

  test("Ask Another Question explicitly clears the failed question and retains disclosure", async () => {
    const dependencies = createDependencies();
    dependencies.askAi.mockRejectedValueOnce(new Error("service unavailable"));
    render(<AskGlossaryCommand dependencies={dependencies} />);
    ask("What is API?");
    expect(await screen.findByText("Raycast AI could not answer this question. Try again.")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Ask Another Question" }));

    expect(questionValue()).toBe("");
    ask("Explain API again");
    await waitFor(() => expect(answerDetail()).toBe("The API is an interface&#46;"));
    expect(dependencies.confirmDisclosure).toHaveBeenCalledOnce();
  });
});

// eslint-disable-next-line max-lines-per-function
describe("Ask Glossary target gates", () => {
  test("mount and typing do not resolve or load the target", () => {
    render(<Command />);
    expect(defaultMocks.target).not.toHaveBeenCalled();
    expect(defaultMocks.load).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("question"), { target: { value: "What is API?" } });

    expect(defaultMocks.target).not.toHaveBeenCalled();
    expect(defaultMocks.load).not.toHaveBeenCalled();
    expect(confirmAlert).not.toHaveBeenCalled();
    expect(environment.canAccess).not.toHaveBeenCalled();
    expect(AI.ask).not.toHaveBeenCalled();
  });

  test("cancelled disclosure does not resolve or load the target", async () => {
    vi.mocked(confirmAlert).mockResolvedValue(false);
    render(<Command />);
    ask("What is API?");
    await waitFor(() => expect(confirmAlert).toHaveBeenCalledOnce());

    expect(defaultMocks.target).not.toHaveBeenCalled();
    expect(defaultMocks.load).not.toHaveBeenCalled();
    expect(environment.canAccess).not.toHaveBeenCalled();
    expect(AI.ask).not.toHaveBeenCalled();
  });

  test("access denial after disclosure does not resolve or load the target", async () => {
    vi.mocked(environment.canAccess).mockReturnValue(false);
    render(<Command />);
    ask("What is API?");
    expect(
      await screen.findByText("Raycast AI access is unavailable. Check Raycast AI settings and try again."),
    ).toBeTruthy();

    expect(confirmAlert).toHaveBeenCalledOnce();
    expect(defaultMocks.target).not.toHaveBeenCalled();
    expect(defaultMocks.load).not.toHaveBeenCalled();
    expect(AI.ask).not.toHaveBeenCalled();
  });

  test("accepted accessible submissions resolve the current target after access on every attempt", async () => {
    const confirmation = deferred<boolean>();
    vi.mocked(confirmAlert).mockReturnValue(confirmation.promise);
    const on = vi.fn<(event: string, callback: (chunk: string) => void) => void>();
    vi.mocked(AI.ask).mockReturnValue(Object.assign(Promise.resolve("Final answer"), { on }));
    render(<Command />);
    ask("What is API?");
    expect(defaultMocks.target).not.toHaveBeenCalled();
    expect(defaultMocks.load).not.toHaveBeenCalled();
    expect(environment.canAccess).not.toHaveBeenCalled();
    defaultMocks.path = "/synthetic/current.yaml";

    await settle(confirmation, true);

    expect(await screen.findByText("Final answer")).toBeTruthy();
    expect(defaultMocks.load).toHaveBeenCalledExactlyOnceWith("/synthetic/current.yaml");
    expect(vi.mocked(environment.canAccess).mock.invocationCallOrder[0]).toBeLessThan(
      defaultMocks.target.mock.invocationCallOrder[0],
    );
    expect(defaultMocks.target.mock.invocationCallOrder[0]).toBeLessThan(defaultMocks.load.mock.invocationCallOrder[0]);

    fireEvent.click(screen.getByRole("button", { name: "Ask Another Question" }));
    defaultMocks.path = "/synthetic/next.yaml";
    ask("Explain API again");
    expect(await screen.findByText("Final answer")).toBeTruthy();
    expect(defaultMocks.target).toHaveBeenCalledTimes(2);
    expect(defaultMocks.load).toHaveBeenLastCalledWith("/synthetic/next.yaml");
    expect(confirmAlert).toHaveBeenCalledOnce();
  });
});

describe("Ask Glossary command wiring", () => {
  test.each([
    ["custom", "/synthetic/custom.yaml"],
    ["support", `${environment.supportPath}/glossary.yaml`],
  ])("loads the %s effective Glossary File and excludes its path from AI", async (_name, path) => {
    defaultMocks.path = path;
    const on = vi.fn<(event: string, callback: (chunk: string) => void) => void>();
    vi.mocked(AI.ask).mockReturnValue(Object.assign(Promise.resolve("Final answer"), { on }));
    render(<Command />);

    ask("What is API?");

    await waitFor(() => expect(AI.ask).toHaveBeenCalledOnce());
    expect(defaultMocks.target).toHaveBeenCalledOnce();
    expect(defaultMocks.load).toHaveBeenCalledExactlyOnceWith(path);
    expect(confirmAlert).toHaveBeenCalledWith(
      expect.objectContaining({
        message:
          "If processing proceeds, your question and every term and definition in the Glossary are sent to Raycast AI. Glossaries over the 32 KiB context limit are refused and not sent.",
        title: "Send to Raycast AI?",
      }),
    );
    const [prompt, options] = vi.mocked(AI.ask).mock.calls[0];
    expect(prompt).toContain("What is API?");
    expect(prompt).toContain('"term":"API"');
    expect(prompt).not.toContain(path);
    expect(Buffer.byteLength(prompt, "utf8")).toBeLessThan(40_000);
    expect(options).toMatchObject({ creativity: "none", signal: expect.any(AbortSignal) });
    expect(on).toHaveBeenCalledWith("data", expect.any(Function));
    expect(await screen.findByText("Final answer")).toBeTruthy();
  });

  test("registers the exact view command contract", () => {
    const manifest = JSON.parse(readFileSync("package.json", "utf8")) as {
      commands: Array<Record<string, unknown>>;
    };
    expect(manifest.commands.find((command) => command.name === "ask-glossary")).toEqual({
      description: "Ask questions grounded in your local glossary using Raycast AI",
      mode: "view",
      name: "ask-glossary",
      title: "Ask Glossary",
    });
  });
});
