// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePrintSheets } from "@/lib/usePrintSheets";
import type { QueueItem, RecipePagePlacement } from "@/types/recipe";

const IMAGE = "https://example.test/stew.jpg";

function item(id: string): QueueItem {
  return {
    id,
    method: "url",
    source: "example.test",
    status: "ready",
    addedAt: 0,
    title: "Stew",
    recipe: {
      title: "Stew",
      image: IMAGE,
      ingredients: [{ raw: "1 onion" }, { raw: "2 carrots" }],
      instructions: [
        { step: 1, text: "Chop." },
        { step: 2, text: "Simmer." },
      ],
    },
  };
}

/**
 * A recipe whose photo is on the facing full page draws no header photo on its
 * own page, so it must not be MEASURED with one either. When the two disagreed,
 * a recipe switched to a full-page photo was measured as if a header photo
 * still sat at the top and its text broke onto the next page early
 * (Amelia, 2026-12-03, phone and computer alike).
 */
describe("usePrintSheets header photo: measured as drawn", () => {
  const cases: { name: string; placement?: RecipePagePlacement; defaultFullPage: boolean; photosOn: boolean; spread: boolean }[] = [
    { name: "one recipe switched to full page in a header-photo book", placement: { pageLayout: "image-spread" }, defaultFullPage: false, photosOn: true, spread: true },
    { name: "full page book-wide", defaultFullPage: true, photosOn: true, spread: true },
    { name: "header photo", defaultFullPage: false, photosOn: true, spread: false },
    { name: "one recipe switched back to a header photo in a full-page book", placement: { pageLayout: "full", showPhoto: true }, defaultFullPage: true, photosOn: false, spread: false },
  ];

  for (const c of cases) {
    it(c.name, () => {
      const { result } = renderHook(() =>
        usePrintSheets({
          items: [item("r1")],
          cookbookMode: true,
          itemPlacements: c.placement ? { r1: c.placement } : undefined,
          defaultFullPage: c.defaultFullPage,
          cardSize: "letter",
          doubleSided: false,
          photosOn: c.photosOn,
          sourceUrlOn: false,
          descriptionOn: false,
          template: "classic",
        } as Parameters<typeof usePrintSheets>[0]),
      );
      expect(result.current.resolvedLayouts.get("r1")).toBe(c.spread ? "image-spread" : "full");
      // The page draws a header photo exactly when it isn't a spread.
      expect(result.current.measuredRecipeItems[0].hasPhoto).toBe(!c.spread);
    });
  }
});
