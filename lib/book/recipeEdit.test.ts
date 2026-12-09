import { describe, expect, it } from "vitest";
import { historyAfterReplacing, photoModeForNewPhoto } from "@/lib/bookPhotos";
import { recipeLinkOn } from "@/lib/recipeLink";
import type { PhotoStyle } from "@/lib/project";
import type { Recipe, RecipePagePlacement } from "@/types/recipe";
import { writesForRecipeEdit, type PlacementWrite } from "./recipeEdit";

/** The print page's inline `updateRecipeAndRevealPhoto` and the photo
    controls' `showNewPhoto` before they moved, as an oracle: the writes it made
    after `queue.updateRecipe`, in order. */
function oldInline(a: Parameters<typeof writesForRecipeEdit>[0]): PlacementWrite[] {
  const out: PlacementWrite[] = [];
  const setItemPlacement = (patch: RecipePagePlacement) => out.push({ kind: "placement", patch });
  const { previous, next, placement, cookbookMode, bookShowPhoto: showPhoto, bookShowSourceUrl: showSourceUrl, photoStyle } = a;
  if (previous?.image && previous.image !== next.image) {
    const kept = placement?.photoHistory ?? [];
    const history = historyAfterReplacing(previous, kept);
    if (history && (kept.length !== 1 || kept[0] !== history[0])) setItemPlacement({ photoHistory: history });
  }
  if (cookbookMode && next.sourceUrl && next.sourceUrl !== previous?.sourceUrl && !recipeLinkOn(showSourceUrl, true, placement)) {
    setItemPlacement({ showSourceUrl: true });
  }
  if (!next.image || next.image === previous?.image) return out;
  if (cookbookMode) {
    if (a.photoMode === "none") {
      const mode = photoModeForNewPhoto(photoStyle);
      if (mode === photoStyle) setItemPlacement({ pageLayout: undefined, showPhoto: undefined });
      else out.push({ kind: "photoMode", mode });
    }
    return out;
  }
  if (!(placement?.showPhoto ?? showPhoto)) setItemPlacement({ showPhoto: true });
  return out;
}

const recipe = (image?: string, sourceUrl?: string, imageChosen?: boolean): Recipe =>
  ({ title: "Soup", ingredients: [], instructions: [], image, sourceUrl, imageChosen }) as unknown as Recipe;

describe("writesForRecipeEdit", () => {
  it("makes the same writes as the page's old inline code, for every combination", () => {
    const previousList = [undefined, recipe(), recipe("a.jpg"), recipe("a.jpg", "https://x.test"), recipe("a.jpg", undefined, true)];
    const nextList = [recipe(), recipe("a.jpg"), recipe("b.jpg"), recipe("b.jpg", "https://x.test"), recipe(undefined, "https://y.test")];
    const placements: Array<RecipePagePlacement | undefined> = [
      undefined,
      { showPhoto: false },
      { showPhoto: true, showSourceUrl: true },
      { photoHistory: ["a.jpg"] },
      { photoHistory: ["z.jpg"], showSourceUrl: false },
    ];
    const styles: PhotoStyle[] = ["none", "card", "full"];
    let cases = 0;
    for (const previous of previousList)
      for (const next of nextList)
        for (const placement of placements)
          for (const cookbookMode of [false, true])
            for (const bookShowPhoto of [false, true])
              for (const bookShowSourceUrl of [false, true])
                for (const photoMode of styles)
                  for (const photoStyle of styles) {
                    const args = { previous, next, placement, cookbookMode, bookShowPhoto, bookShowSourceUrl, photoMode, photoStyle };
                    expect(writesForRecipeEdit(args)).toEqual(oldInline(args));
                    cases++;
                  }
    expect(cases).toBeGreaterThan(5000);
  });
});
