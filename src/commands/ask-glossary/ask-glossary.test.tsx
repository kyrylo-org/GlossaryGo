// @vitest-environment jsdom
/// <reference lib="dom" />

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { readFileSync } from "node:fs";
import { AI, confirmAlert, environment } from "@raycast/api";

import { ask, createDependencies, deferred, oneTerm, questionValue, settle } from "./ask-glossary-test-session";
import Command, { AskGlossaryCommand } from "./ask-glossary";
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
