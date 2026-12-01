// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChapterAddSplit } from "@/components/print/ChapterAddSplit";
import { BUY_AND_ADD_RECIPES } from "@/lib/bookCapAdd";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
  window.localStorage.clear();
});

describe("Organize's chapter Add button on a full free preview", () => {
  // An unbought cookbook's free preview was full, and the rail's own Add
  // button said so and went to checkout first. Organize's chapter Add opened
  // the import dialog straight away, so the cook filled in a recipe only to be
  // told afterwards to buy the book. A NEW recipe is what the preview counts:
  // it gets the same label and goes through checkout first. Bringing one in
  // from elsewhere in the book adds nothing, so it stays as it was.
  it("buys first for a new recipe, never for an existing one", () => {
    const onAdd = vi.fn();
    const buyBookFirst = vi.fn();
    render(<ChapterAddSplit onAdd={onAdd} canPickFromBook buyBookFirst={buyBookFirst} />);

    const main = screen.getByRole("button", { name: BUY_AND_ADD_RECIPES });
    fireEvent.click(main);
    expect(onAdd).not.toHaveBeenCalled();
    expect(buyBookFirst).toHaveBeenCalledTimes(1);
    // Once bought, the add the cook asked for carries on.
    buyBookFirst.mock.calls[0][0]();
    expect(onAdd).toHaveBeenCalledWith("new");

    onAdd.mockClear();
    buyBookFirst.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "More ways to add recipes" }));
    fireEvent.click(screen.getByRole("menuitem"));
    expect(onAdd).toHaveBeenCalledWith("book");
    expect(buyBookFirst).not.toHaveBeenCalled();
  });

  it("adds straight away while the book has room", () => {
    const onAdd = vi.fn();
    render(<ChapterAddSplit onAdd={onAdd} canPickFromBook={false} />);
    expect(screen.queryByRole("button", { name: BUY_AND_ADD_RECIPES })).toBeNull();
    fireEvent.click(screen.getAllByRole("button")[0]);
    expect(onAdd).toHaveBeenCalledWith("new");
  });
});
