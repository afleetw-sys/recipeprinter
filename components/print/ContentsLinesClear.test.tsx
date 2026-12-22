// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { TableOfContentsFace } from "@/components/RecipeCardPrint";
import { contentsInlineEdit, type ContentsLine } from "@/lib/book/contentsHeading";
import { useProjectMeta } from "@/lib/project";
import { RecipeFieldsProvider } from "@/lib/recipeFieldsContext";
import type { FieldSwitches } from "@/lib/recipeFields";

/**
 * Backspacing the contents page's "What's inside" refilled it with "What's
 * inside" the moment it was empty, so it could never be cleared (Amelia,
 * 2026-12-21). A cleared line was stored as unset, and unset means "print the
 * default". Every other line in a book can be cleared; these two must as well.
 *
 * Wired the way the deck wires it (contentsInlineEdit over the real project
 * state), for both lines.
 */

function ContentsPage() {
  const projectMeta = useProjectMeta();
  return (
    <TableOfContentsFace
      entries={[]}
      kicker={projectMeta.meta.tocKicker}
      title={projectMeta.meta.tocTitle}
      inlineEdit={contentsInlineEdit(projectMeta)}
    />
  );
}

const LINES: Array<{ line: ContentsLine; shown: string; field: string }> = [
  { line: "kicker", shown: "Contents", field: "Contents label" },
  { line: "title", shown: "What's inside", field: "Contents heading" },
];

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(cleanup);

test.each(LINES)("the contents $line can be cleared, and stays cleared", ({ shown, field }) => {
  render(<ContentsPage />);
  fireEvent.mouseDown(screen.getByText(shown));
  const input = screen.getByLabelText(field) as HTMLTextAreaElement;

  act(() => {
    fireEvent.change(input, { target: { value: "" } });
  });
  expect((screen.getByLabelText(field) as HTMLTextAreaElement).value).toBe("");

  act(() => {
    fireEvent.blur(screen.getByLabelText(field));
  });
  // Closed and empty: not printed, and the default doesn't come back.
  expect(screen.queryByText(shown)).toBeNull();
});

// Stored forms: a book from before this (line unset) still prints the default;
// one saved with the line cleared ("") reopens cleared.
test.each(LINES)("a reopened book keeps the contents $line as it was saved", ({ line, shown }) => {
  const key = line === "kicker" ? "tocKicker" : "tocTitle";
  sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookMode: true }));
  const before = render(<ContentsPage />);
  expect(screen.getByText(shown)).toBeTruthy();
  before.unmount();

  sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookMode: true, [key]: "" }));
  render(<ContentsPage />);
  expect(screen.queryByText(shown)).toBeNull();
});

/**
 * A later contents page said "Contents continued" even after the cook cleared
 * "Contents": a cleared line fell back to the default there (Amelia,
 * 2026-12-21). A later page says only what the cook kept, and "continued"
 * goes when the book switches it off, with a chapter's own "(continued)".
 */
test("a later contents page prints only the label the cook kept, and continued only while it's on", () => {
  const entries = [{ kind: "chapter" as const, title: "Breads", continued: true }];
  const page = (kicker: string | undefined, switches?: FieldSwitches) =>
    render(
      <RecipeFieldsProvider value={switches}>
        <TableOfContentsFace entries={entries} kicker={kicker} continued />
      </RecipeFieldsProvider>,
    );
  const text = () => document.querySelector(".recipe-card__toc-content")!.textContent ?? "";

  page(undefined);
  expect(text()).toContain("Contents continued");
  expect(text()).toContain("Breads (continued)");
  cleanup();

  page("");
  expect(text()).not.toContain("Contents");
  expect(text()).toContain("Breads (continued)");
  cleanup();

  page("Index", { continued: false });
  expect(text()).toContain("Index");
  expect(text()).not.toContain("continued");
});
