// @vitest-environment jsdom
/// <reference lib="dom" />

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, test } from "vitest";
import { ask, createDependencies, questionValue, settle, type Dependencies } from "./ask-glossary-test-session";
import { AskGlossaryCommand, type AskGlossaryCommandDependencies } from "./ask-glossary";
import { GlossaryError } from "../../glossary/glossary-error";

afterEach(cleanup);

type AiControl = {
  emit: (chunk: string) => void;
  finish: (answer: string) => Promise<void>;
  signal: () => AbortSignal | undefined;
};

const controlAi = (dependencies: Dependencies): AiControl => {
  const pending = Promise.withResolvers<string>();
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

const answerDetail = (): string => {
  const markdown = globalThis.document.querySelector("section pre");
  if (!markdown) {
    throw new TypeError("Expected an answer detail.");
  }
  return markdown.textContent ?? "";
};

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
    const pendingConfirmation = Promise.withResolvers<boolean>();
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
    const pending = Promise.withResolvers<string>();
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
