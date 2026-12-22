import { describe, expect, it } from "vitest";
import {
  FOLLOW_BOOK_LINK,
  FOLLOW_BOOK_PHOTO,
  hasRecipeOverrides,
  pageLooksWithoutRecipeSizes,
  recipeOverrides,
  recipeWithBookHeadings,
} from "@/lib/book/recipeDesign";
import { pageElements, RECIPES_ADDRESS } from "@/lib/pageLooks";
import type { PageLooks, Recipe, RecipePagePlacement } from "@/types/recipe";

/* Recipe design's This recipe scope: one recipe's own changes over the book's
 * settings, each overriding only what it names. */

const recipe = (extra: Partial<Recipe> = {}) => ({ title: "Soup", ingredients: [], instructions: [], ...extra }) as Recipe;

describe("one recipe's own changes", () => {
  it("names each kind of change, and none for a recipe that follows the book", () => {
    expect(hasRecipeOverrides(recipeOverrides("a", recipe(), undefined, undefined))).toBe(false);
    // A photo and its crop are content, not a design change.
    const content: RecipePagePlacement = { photoUrl: "x.jpg", heroFocusX: 20, heroFocusY: 40 };
    expect(hasRecipeOverrides(recipeOverrides("a", recipe(), content, undefined))).toBe(false);
    const looks: PageLooks = {
      "recipe:a": { elements: { steps: { partScale: 1.2 }, photo: { focusX: 10, focusY: 10 } } },
      "recipe:b": { elements: { title: { partScale: 0.9 } } },
    };
    const overrides = recipeOverrides(
      "a",
      recipe({ stepsHeading: "Method", notesHeading: "" }),
      { pageLayout: "image-spread", showSourceUrl: false, layout: "auto" },
      looks,
    );
    expect(overrides).toEqual({ photo: true, link: true, layout: true, sizes: ["steps"], headings: ["stepsHeading", "notesHeading"] });
    // A layout this release can't read follows the book, so it isn't marked.
    expect(recipeOverrides("a", recipe(), { layout: "diagonal" } as never, undefined).layout).toBe(false);
    for (const placement of [{ showPhoto: false }, { photoAbove: true }] as RecipePagePlacement[]) {
      expect(recipeOverrides("a", recipe(), placement, undefined).photo).toBe(true);
    }
  });

  it("resets to the book's settings without touching the recipe's content or other recipes", () => {
    const looks: PageLooks = {
      [RECIPES_ADDRESS]: { elements: { steps: { partScale: 1.1 } } },
      "recipe:a": { elements: { steps: { partScale: 1.2 }, photo: { focusX: 10, focusY: 10 } } },
      "recipe:b": { elements: { title: { partScale: 0.9 } } },
    };
    const reset = pageLooksWithoutRecipeSizes(looks, "a");
    // The book-wide size shows through again; the crop and recipe b stay.
    expect(pageElements(reset, "recipe:a")?.steps).toEqual({ partScale: 1.1 });
    expect(reset?.["recipe:a"]?.elements?.photo).toEqual({ focusX: 10, focusY: 10 });
    expect(reset?.["recipe:b"]).toEqual(looks["recipe:b"]);
    // A recipe with only sizes drops its record altogether.
    expect(pageLooksWithoutRecipeSizes(looks, "b")?.["recipe:b"]).toBeUndefined();

    const placement: RecipePagePlacement = { pageLayout: "full", showPhoto: true, showSourceUrl: true, photoUrl: "x.jpg" };
    expect({ ...placement, ...FOLLOW_BOOK_PHOTO, ...FOLLOW_BOOK_LINK }).toMatchObject({ photoUrl: "x.jpg", pageLayout: undefined, showSourceUrl: undefined });

    const own = recipe({ stepsHeading: "Method", ingredientsHeading: "", note: "Keeps." });
    expect(recipeWithBookHeadings(own)).toEqual(recipe({ note: "Keeps." }));
    expect(recipeWithBookHeadings(own, ["stepsHeading"]).ingredientsHeading).toBe("");
  });
});
