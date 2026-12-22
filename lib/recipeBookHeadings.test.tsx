// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RecipeCardFace } from "@/components/RecipeCardPrint";
import { bookSettingsFromMeta, bookSettingsToMeta } from "@/lib/printProjects";
import { normalizeProjectMeta } from "@/lib/project";
import { RecipeFieldsProvider } from "@/lib/recipeFieldsContext";
import {
  normalizeBookHeadings,
  recipeHeading,
  revealedHeadingValue,
  storedRecipeHeading,
  withBookHeading,
  type BookHeadings,
} from "@/lib/recipeHeadings";
import { renderContext, renderSettingsFromSaved } from "@/lib/render/context";
import type { PrintProjectSettings, Recipe } from "@/types/recipe";

/* A cookbook's own section headings (Recipe design, Layout): one word for
 * every recipe that hasn't renamed its own, over the default in each
 * recipe's language. */

afterEach(cleanup);

const recipe = (extra: Partial<Recipe> = {}): Recipe =>
  ({ title: "Soup", ingredients: [{ name: "1 onion" }], instructions: [{ step: 1, text: "Chop." }], note: "Keeps a week.", ...extra }) as Recipe;

describe("which heading a recipe prints", () => {
  const book: BookHeadings = { stepsHeading: "Method", notesHeading: "Cook's notes" };

  it("is the recipe's own, then the book's, then the default in the recipe's language", () => {
    for (const [own, language, expected] of [
      [undefined, undefined, "Method"],
      [undefined, "de", "Method"],
      ["Zubereitung", "de", "Zubereitung"],
      ["To make", undefined, "To make"],
      // Removed on this recipe stays removed whatever the book says.
      ["", undefined, ""],
    ] as const) {
      expect(recipeHeading(recipe({ stepsHeading: own, language }), "stepsHeading", book)).toBe(expected);
    }
    // A kind the book doesn't set keeps the translated default.
    expect(recipeHeading(recipe({ language: "de" }), "ingredientsHeading", book)).toBe("Zutaten");
    // A book without headings prints exactly what it always did.
    expect(recipeHeading(recipe({ language: "de" }), "stepsHeading", undefined)).toBe("Zubereitung");
  });

  it("follows the book again when its word is typed back on one recipe, and brings a removed one back as the book's", () => {
    expect(storedRecipeHeading("stepsHeading", "method", undefined, book)).toBeUndefined();
    // With a book heading, the plain default is a choice of its own.
    expect(storedRecipeHeading("stepsHeading", "Steps", undefined, book)).toBe("Steps");
    expect(storedRecipeHeading("stepsHeading", "Steps", undefined, undefined)).toBeUndefined();
    expect(revealedHeadingValue(recipe({ stepsHeading: "" }), "stepsHeading", book)).toBe("Method");
  });

  it("stores a book heading as typed, and the default or nothing as no heading at all", () => {
    expect(withBookHeading(undefined, "stepsHeading", "  Method ")).toEqual({ stepsHeading: "Method" });
    expect(withBookHeading({ stepsHeading: "Method" }, "stepsHeading", "steps")).toBeUndefined();
    expect(withBookHeading({ stepsHeading: "Method" }, "stepsHeading", "")).toBeUndefined();
    expect(normalizeBookHeadings({ stepsHeading: 4, bogus: "x", notesHeading: "  " })).toBeUndefined();
    expect(normalizeBookHeadings({ ingredientsHeading: "x".repeat(200) })?.ingredientsHeading).toHaveLength(60);
  });
});

describe("book headings are saved, reopened and rendered everywhere", () => {
  it("round-trips through a save and an open, and a book saved before them reads as none", () => {
    const meta = normalizeProjectMeta({ recipeHeadings: { stepsHeading: "Method" } });
    const saved = bookSettingsFromMeta(meta);
    expect(saved.recipeHeadings).toEqual({ stepsHeading: "Method" });
    expect(normalizeProjectMeta(bookSettingsToMeta(saved as PrintProjectSettings)).recipeHeadings).toEqual({ stepsHeading: "Method" });
    expect(normalizeProjectMeta({}).recipeHeadings).toBeUndefined();
  });

  it("reaches the exported cookbook's render context", () => {
    const settings = { cardSize: "letter", template: "bistro", recipeHeadings: { stepsHeading: "Method" } } as unknown as PrintProjectSettings;
    expect(renderContext(renderSettingsFromSaved(settings), []).recipeHeadings).toEqual({ stepsHeading: "Method" });
  });

  it("prints on every card under the page's provider, under the recipe's own", () => {
    const face = (r: Recipe) => (
      <RecipeCardFace
        recipe={r}
        ingredients={r.ingredients}
        instructions={r.instructions}
        side="front"
        showHeader
        layout="standard"
        hasBackFace={false}
        template="classic"
        cookbookMode
      />
    );
    const { container } = render(
      <RecipeFieldsProvider value={undefined} headings={{ stepsHeading: "Method" }}>
        <div data-r="plain">{face(recipe())}</div>
        <div data-r="german">{face(recipe({ language: "de" }))}</div>
        <div data-r="own">{face(recipe({ stepsHeading: "To make" }))}</div>
      </RecipeFieldsProvider>,
    );
    const labels = (which: string) =>
      Array.from(container.querySelectorAll(`[data-r="${which}"] .recipe-card__label`)).map((node) => node.textContent?.trim());
    expect(labels("plain")).toContain("Method");
    expect(labels("german")).toContain("Method");
    expect(labels("german")).toContain("Zutaten");
    expect(labels("own")).toContain("To make");
    expect(labels("own")).not.toContain("Method");
  });
});
