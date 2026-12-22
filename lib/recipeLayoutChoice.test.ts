import { describe, expect, it } from "vitest";
import { autoLayoutOutcome, autoLooksStacked, layoutChange, layoutChoiceOf, recipeLayout, recipeLayoutsCustomized, type RecipeLayoutChoice } from "@/lib/recipeLayoutChoice";
import { lookFor, withLook } from "@/lib/themeLooks";
import type { RecipeFace } from "@/lib/recipeCardLayout";
import type { PageSheet, RecipeSheetSlot } from "@/lib/usePrintSheets";

function sheet(recipeId: string, front: Partial<RecipeFace>, extra: Partial<RecipeSheetSlot> = {}): PageSheet {
  return {
    id: `${recipeId}-${extra.isContinuation ? "2" : "1"}`,
    backGroupNeeded: false,
    slots: [
      {
        kind: "recipe",
        recipeId,
        recipe: { title: recipeId, ingredients: [], instructions: [] },
        label: recipeId,
        front: { ingredients: [], instructions: [], layout: "standard", ...front },
        back: null,
        hasBack: false,
        isContinuation: false,
        queueIndex: 0,
        showPhoto: false,
        showSourceUrl: false,
        ...extra,
      } as RecipeSheetSlot,
    ],
  };
}

describe("layout choice", () => {
  it("round-trips every choice through the stored look", () => {
    for (const choice of ["auto", "side", "stacked"] as RecipeLayoutChoice[]) {
      // From every other choice, so switching never leaves the old key behind.
      for (const from of ["auto", "side", "stacked"] as RecipeLayoutChoice[]) {
        const looks = withLook(withLook({}, "classic", layoutChange(from)), "classic", layoutChange(choice));
        expect(layoutChoiceOf(lookFor(looks, "classic")), `${from} → ${choice}`).toBe(choice);
      }
    }
  });
});

describe("what Auto picked", () => {
  it("names the outcome for one recipe, several, and a mix", () => {
    expect(autoLayoutOutcome([])).toEqual({ kind: "none" });
    expect(autoLayoutOutcome([sheet("a", {})])).toEqual({ kind: "all-side", count: 1 });
    expect(autoLayoutOutcome([sheet("a", { layout: "stacked" }, { hasBack: true }), sheet("a", { layout: "stacked" }, { isContinuation: true })])).toEqual({ kind: "one-stacked-long" });
    expect(autoLayoutOutcome([sheet("a", { layout: "stacked", tail: ["note:0"] })])).toEqual({ kind: "one-stacked-notes" });
    // Notes on a recipe that also runs long: the length is what the cook can see.
    expect(autoLayoutOutcome([sheet("a", { layout: "stacked", tail: ["note:0"] }, { hasBack: true })])).toEqual({ kind: "one-stacked-long" });
    expect(autoLayoutOutcome([sheet("a", { layout: "stacked" }), sheet("b", { layout: "stacked" })])).toEqual({ kind: "all-stacked", count: 2 });
    expect(autoLayoutOutcome([sheet("a", {}), sheet("b", {})])).toEqual({ kind: "all-side", count: 2 });
    expect(autoLayoutOutcome([sheet("a", {}), sheet("b", { layout: "stacked" }), sheet("c", { layout: "stacked" })])).toEqual({ kind: "mixed", side: 1, stacked: 2 });
  });

  it("pictures what most recipes got", () => {
    expect(autoLooksStacked({ kind: "all-side", count: 2 })).toBe(false);
    expect(autoLooksStacked({ kind: "none" })).toBe(false);
    expect(autoLooksStacked({ kind: "one-stacked-long" })).toBe(true);
    expect(autoLooksStacked({ kind: "one-stacked-notes" })).toBe(true);
    expect(autoLooksStacked({ kind: "all-stacked", count: 3 })).toBe(true);
    expect(autoLooksStacked({ kind: "mixed", side: 1, stacked: 2 })).toBe(true);
    expect(autoLooksStacked({ kind: "mixed", side: 2, stacked: 1 })).toBe(false);
  });
});

describe("a recipe's own layout (2026-12-21)", () => {
  const book = { stacked: true, sideBySide: false };
  it("wins over the book's, and an unknown or absent one follows the book", () => {
    expect(recipeLayout(book, { layout: "side" })).toEqual({ stacked: false, sideBySide: true });
    expect(recipeLayout(book, { layout: "auto" })).toEqual({ stacked: false, sideBySide: false });
    expect(recipeLayout(book, undefined)).toEqual(book);
    expect(recipeLayout(book, { layout: "diagonal" } as never)).toEqual(book);
  });
  it("is Pro off Auto, for recipes still in the job only", () => {
    expect(recipeLayoutsCustomized({ a: { layout: "stacked" } }, ["a"])).toBe(true);
    expect(recipeLayoutsCustomized({ a: { layout: "auto" } }, ["a"])).toBe(false);
    expect(recipeLayoutsCustomized({ gone: { layout: "side" } }, ["a"])).toBe(false);
    expect(recipeLayoutsCustomized(undefined, ["a"])).toBe(false);
  });
});
