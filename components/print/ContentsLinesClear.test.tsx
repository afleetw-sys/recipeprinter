// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { TableOfContentsFace } from "@/components/RecipeCardPrint";
import { contentsInlineEdit, type ContentsLine } from "@/lib/book/contentsHeading";
import { useProjectMeta } from "@/lib/project";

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
