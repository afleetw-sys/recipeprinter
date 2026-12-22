// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BookWordFields } from "@/components/print/RecipeDesignScope";

/* Recipe headings & fields (2026-12-21): the headings, then every other
 * printed word, all showing on their own page. */

afterEach(cleanup);

const field = (kind: string, label: string, extra: { value?: string; hidden?: boolean } = {}) => ({
  kind: kind as never,
  label,
  value: extra.value ?? "",
  placeholder: label,
  hidden: extra.hidden ?? false,
  onCommit: vi.fn(),
  onShownChange: vi.fn(),
});

const headings = [field("ingredientsHeading", "Ingredients"), field("stepsHeading", "Steps"), field("notesHeading", "Notes")];

describe("Recipe headings & fields' words", () => {
  it("shows the headings and every other word at once, with no button to expand", () => {
    render(<BookWordFields headings={headings} words={[field("continued", "Continued"), field("servings", "Serves")]} />);
    for (const name of ["Ingredients", "Steps", "Notes", "Continued", "Serves"]) {
      expect(screen.getByRole("textbox", { name })).toBeTruthy();
    }
    expect(screen.queryByRole("button", { name: "Every word" })).toBeNull();
  });

  it("hides and shows a word from its eye", () => {
    const serves = field("servings", "Serves");
    render(<BookWordFields headings={headings} words={[serves]} />);
    fireEvent.click(screen.getByRole("button", { name: "Hide Serves" }));
    expect(serves.onShownChange).toHaveBeenCalledWith(false);
  });

  it("keeps a hidden word's usual placeholder, its field resting until it's shown again", () => {
    render(<BookWordFields headings={headings} words={[field("servings", "Serves", { hidden: true })]} />);
    const serves = screen.getByRole("textbox", { name: "Serves" }) as HTMLInputElement;
    expect(serves.placeholder).toBe("Serves");
    expect(serves.disabled).toBe(true);
    expect((screen.getByRole("textbox", { name: "Steps" }) as HTMLInputElement).disabled).toBe(false);
    expect(screen.getByRole("button", { name: "Show Serves" })).toBeTruthy();
  });

  it("gives a word whose printing a book switch decides no eye, and shows the switches above", () => {
    const continued = { ...field("continued", "Continued"), onShownChange: undefined };
    render(
      <BookWordFields
        headings={headings}
        words={[continued, field("servings", "Serves")]}
        switches={<input type="checkbox" aria-label="Continued where a recipe runs over" />}
      />,
    );
    expect(screen.getByRole("checkbox", { name: /Continued where/ })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Continued" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Hide Continued" })).toBeNull();
    expect(screen.getByRole("button", { name: "Hide Serves" })).toBeTruthy();
  });
});
