// @vitest-environment jsdom
/// <reference lib="dom" />

import { mocks } from "./search-term-test-session";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, test } from "vitest";
import { useGlossary } from "./use-glossary";
import type { Term } from "../../glossary/glossary-types";

const createDeferred = <Value,>(): Readonly<{
  promise: Promise<Value>;
  reject: (error: unknown) => void;
  resolve: (value: Value | PromiseLike<Value>) => void;
}> => Promise.withResolvers<Value>();

const ReloadHarness = ({ path }: Readonly<{ path: string }>): ReactElement => {
  const { reload: reloadGlossary, matches, state } = useGlossary({ createParent: false, path });
  const triggerReload = (): void => {
    reloadGlossary().catch(() => null);
  };
  return (
    <>
      <button onClick={triggerReload}>Reload</button>
      <output data-testid="load-status">{state.status}</output>
      <output data-testid="loaded-terms">{matches.map(({ term }) => term).join(",")}</output>
    </>
  );
};

describe("Search Term reload cancellation", () => {
  test("reads the glossary only once when Strict Mode replays mount effects", async () => {
    const view = render(<ReloadHarness path="/tmp/first.yaml" />, { reactStrictMode: true });
    await waitFor(() => expect(view.getByTestId("load-status").textContent).toBe("ready"));
    expect(mocks.load).toHaveBeenCalledTimes(1);
  });

  test.each(["resolves", "rejects"])("keeps newer terms when an obsolete reload %s late", async (outcome) => {
    const obsoleteLoad = createDeferred<readonly Term[]>();
    const view = render(<ReloadHarness path="/tmp/first.yaml" />);
    await waitFor(() => expect(view.getByTestId("load-status").textContent).toBe("ready"));
    mocks.load
      .mockReturnValueOnce(obsoleteLoad.promise)
      .mockResolvedValueOnce([{ definition: "New source", term: "Fresh" }]);

    fireEvent.click(view.getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(view.getByTestId("load-status").textContent).toBe("loading"));
    const obsoleteSignal = mocks.load.mock.calls[1][1];
    fireEvent.click(view.getByRole("button", { name: "Reload" }));
    await waitFor(() => expect(view.getByTestId("loaded-terms").textContent).toBe("Fresh"));
    expect(obsoleteSignal?.aborted).toBe(true);

    await act(async () => {
      if (outcome === "resolves") {
        obsoleteLoad.resolve([{ definition: "Stale source", term: "Stale" }]);
      } else {
        obsoleteLoad.reject(new Error("Obsolete failure"));
      }
      await obsoleteLoad.promise.catch(() => null);
    });
    expect(view.getByTestId("loaded-terms").textContent).toBe("Fresh");
  });

  test("cancels outstanding loads when the command unmounts or its Glossary File changes", async () => {
    mocks.load.mockReturnValue(createDeferred<readonly Term[]>().promise);
    const view = render(<ReloadHarness path="/tmp/first.yaml" />);
    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(1));

    view.rerender(<ReloadHarness path="/tmp/second.yaml" />);
    await waitFor(() => expect(mocks.load).toHaveBeenCalledTimes(2));
    expect(mocks.load.mock.calls[0][1]?.aborted).toBe(true);
    expect(mocks.load.mock.calls[1][1]?.aborted).toBe(false);

    view.unmount();
    expect(mocks.load.mock.calls[1][1]?.aborted).toBe(true);
  });
});
