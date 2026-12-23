/// <reference lib="dom" />

import { act, fireEvent, screen } from "@testing-library/react";
import { vi } from "vitest";
import type { AskGlossaryCommandDependencies } from "./ask-glossary";

export const oneTerm = [{ definition: "Application Programming Interface", term: "API" }] as const;

type Deferred<T> = { promise: Promise<T>; resolve: (value: T) => void };

export const deferred = <T>(): Deferred<T> => {
  let settle!: (value: T) => void;
  // eslint-disable-next-line promise/avoid-new
  const promise = new Promise<T>((resolve) => {
    settle = resolve;
  });
  return { promise, resolve: settle };
};

export const settle = async <T>(pending: Deferred<T>, value: T): Promise<void> =>
  act(async () => {
    pending.resolve(value);
    await pending.promise;
  });

export const createDependencies = (): {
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

export type Dependencies = ReturnType<typeof createDependencies>;

export const ask = (question: string): void => {
  fireEvent.change(screen.getByTestId("question"), { target: { value: question } });
  fireEvent.click(screen.getByRole("button", { name: "Ask Glossary" }));
};

export const questionValue = (): string => {
  const field = screen.getByTestId("question");
  if (!(field instanceof globalThis.HTMLTextAreaElement)) {
    throw new TypeError("Expected a question textarea.");
  }
  return field.value;
};
