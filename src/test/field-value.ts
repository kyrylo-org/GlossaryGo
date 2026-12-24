import { screen } from "@testing-library/react";

export const fieldValue = (id: string): string => {
  const field = screen.getByTestId(id);
  if (!(field instanceof globalThis.HTMLInputElement) && !(field instanceof globalThis.HTMLTextAreaElement)) {
    throw new TypeError(`Missing ${id} field.`);
  }
  return field.value;
};
