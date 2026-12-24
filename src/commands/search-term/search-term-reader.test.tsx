// @vitest-environment jsdom
/// <reference lib="dom" />

import { mocks, names, search, reload } from "./search-term-test-session";
import { fieldValue } from "../../test/field-value";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, test } from "vitest";
import Command from "./search-term";
import { raycastApiMocks } from "../../test/raycast-api-stub";

const longDefinition = [
  "# Heading",
  "",
  "    **bold** [link](url)",
  "![image](url) <img>",
  ...Array.from({ length: 150 }, (_, index) => `Long prose line ${index + 1}`),
  "Last line",
].join("\n");

const openReader = async (): Promise<{ reader: globalThis.HTMLElement; selected: globalThis.HTMLElement }> => {
  mocks.load.mockResolvedValue([
    { definition: "Wrong definition", term: "Zulu" },
    { definition: longDefinition, term: "Literal [Term]" },
  ]);
  render(<Command />);
  const selected = await screen.findByRole("article", { name: "Literal [Term]" });
  search("Literal");
  fireEvent.click(within(selected).getByRole("button", { name: "View Full Definition" }));
  const reader = screen.getByRole("heading", { level: 1, name: "Literal [Term]" }).closest("section");
  if (!reader) {
    throw new Error("Missing full definition reader.");
  }
  return { reader, selected };
};

describe("definition reading from Search Term", () => {
  test("shows literal text in both readers and keeps the original for copy and edit", async () => {
    const { reader, selected } = await openReader();
    expect(screen.getByRole("main").dataset.showingDetail).toBe("true");
    expect(screen.queryAllByText("Glossary File")).toHaveLength(0);
    const preview = within(selected).getByTestId("preview").textContent;
    expect(preview).toContain("&#35; Heading  \n&#160;  \n&#32;&#32;&#32;&#32;&#42;&#42;bold&#42;&#42;");
    expect(preview).toContain("&#91;link&#93;&#40;url&#41;  \n&#33;&#91;image&#93;&#40;url&#41; &#60;img&#62;");
    expect(preview).toContain("Long prose line 150  \nLast line");

    expect(screen.getByRole("main").dataset.selectedItemId).toBe(selected.dataset.entryId);
    expect(within(reader).getByText(/Last line/).textContent).toBe(preview);
    fireEvent.click(within(reader).getByRole("button", { name: "Copy Definition" }));
    await waitFor(() => expect(raycastApiMocks.copy).toHaveBeenLastCalledWith(longDefinition));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    fireEvent.click(within(selected).getByRole("button", { name: "Edit Term" }));
    expect(fieldValue("term")).toBe("Literal [Term]");
    expect(fieldValue("definition")).toBe(longDefinition);
  });

  test("copies the selected term, reveals its file, and retains the query", async () => {
    const { reader, selected } = await openReader();
    const content = within(reader).getByText(/Last line/).textContent;
    expect(content).toContain("Long prose line 150");
    expect(content).not.toContain("Wrong definition");
    fireEvent.click(within(reader).getByRole("button", { name: "Copy Term" }));
    await waitFor(() => expect(raycastApiMocks.copy).toHaveBeenLastCalledWith("Literal [Term]"));
    fireEvent.click(within(reader).getByRole("button", { name: "Reveal Glossary in Finder" }));
    await waitFor(() => expect(raycastApiMocks.showInFinder).toHaveBeenCalledWith("/tmp"));
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.queryByRole("heading", { level: 1, name: "Literal [Term]" })).toBeNull();
    const query = screen.getByRole("textbox", { name: "Search terms" });
    expect(query instanceof globalThis.HTMLInputElement && query.value).toBe("Literal");
    expect(within(selected).getByRole("button", { name: "Reload Glossary" })).toBeTruthy();
  });
});

describe("full definition reader recency", () => {
  test.each(["Copy Definition", "Copy Term"])("records successful %s from the full reader", async (title) => {
    render(<Command />);
    await screen.findByRole("article", { name: "Alpha" });
    search("Zulu");
    fireEvent.click(screen.getByRole("button", { name: "View Full Definition" }));
    const reader = screen.getByRole("heading", { level: 1, name: "Zulu" }).closest("section");
    if (!reader) {
      throw new Error("Missing full definition reader.");
    }
    fireEvent.click(within(reader).getByRole("button", { name: title }));
    await waitFor(() => expect(raycastApiMocks.showToast).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    search("");
    expect(names()).toEqual(["Zulu", "Alpha", "Bravo", "Charlie", "Delta", "Echo", "Foxtrot"]);
  });
});

describe("Search Term result details", () => {
  test("shows punctuation literally without exposing the glossary path", async () => {
    const definition = "Literal # heading\nA *definition* with `code`.\nRésumé.";
    mocks.load.mockResolvedValue([{ definition, term: "Résumé" }]);
    render(<Command />);
    const result = within(await screen.findByRole("article", { name: "Résumé" }));

    expect(result.getByTestId("preview").textContent).toBe(
      "Literal &#35; heading  \nA &#42;definition&#42; with &#96;code&#96;&#46;  \nRésumé&#46;",
    );
    expect(result.queryByText("Glossary File")).toBeNull();
    expect(result.queryByText("/tmp/first.yaml")).toBeNull();
    expect(result.getAllByRole("button").map((button) => button.textContent)).toEqual([
      "Copy Definition",
      "Copy Term",
      "View Full Definition",
      "Add Term",
      "Edit Term",
      "Delete Term",
      "Reload Glossary",
      "Reveal Glossary in Finder",
    ]);

    fireEvent.click(result.getByRole("button", { name: "Copy Definition" }));
    await waitFor(() => expect(raycastApiMocks.copy).toHaveBeenCalledWith(definition));
    fireEvent.click(result.getByRole("button", { name: "Copy Term" }));
    await waitFor(() => expect(raycastApiMocks.copy).toHaveBeenCalledWith("Résumé"));
    fireEvent.click(result.getByRole("button", { name: "Reveal Glossary in Finder" }));
    expect(raycastApiMocks.showInFinder).toHaveBeenCalledWith("/tmp");

    mocks.load.mockResolvedValue([{ definition: "Updated definition", term: "Résumé" }]);
    reload();
    expect(await screen.findByText(/Updated definition/)).toBeTruthy();
    expect(screen.queryByText("Glossary File")).toBeNull();
    expect(screen.queryByText("/tmp/first.yaml")).toBeNull();
  });
});
