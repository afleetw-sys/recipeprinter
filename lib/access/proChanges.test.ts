import { describe, expect, it } from "vitest";
import { cardLooksCustomized } from "@/lib/access/cardJob";
import { layoutProChanges, proChanges, scaleProChanges, sizesAtScale, themeProChanges, type ProChange } from "@/lib/access/proChanges";
import { FONT_SCALES } from "@/lib/fontScale";
import { RECIPES_ADDRESS } from "@/lib/pageLookRules";
import { DEFAULT_THEME_LOOK, type ResolvedThemeLook } from "@/lib/themeLooks";
import type { PageLooks } from "@/types/recipe";

const sized = (address: string, partScale: number): PageLooks => ({ [address]: { elements: { steps: { partScale } } } });

const CASES: Array<{ look?: Partial<ResolvedThemeLook>; pageLooks?: PageLooks; changes: ProChange[] }> = [
  { changes: [] },
  // Free either way.
  { look: { background: true }, changes: [] },
  { look: { background: false }, changes: [] },
  { look: { accent: "x" as ResolvedThemeLook["accent"] }, changes: ["accent"] },
  // The first band color is index 0.
  { look: { posterColor: 0 }, changes: ["bandColor"] },
  { look: { utensil: "fork" }, changes: ["utensil"] },
  { look: { titleFont: "lora" }, changes: ["titleFont"] },
  { look: { textFont: "lora" }, changes: ["bodyFont"] },
  { look: { stacked: true }, changes: ["stacked"] },
  { look: { sideBySide: true }, changes: ["sideBySide"] },
  { look: { photoScale: 1.1 }, changes: ["photoSize"] },
  { look: { artScale: sizesAtScale(1.1).artScale }, changes: ["artSize"] },
  // Text alone, from the Sizes panel.
  { look: { fontScale: 1.1 }, changes: ["textSize"] },
  // Scale, then the photo put back or sized the other way.
  { look: { fontScale: 1.1, ...sizesAtScale(1.1), photoScale: 1 }, changes: ["textSize", "artSize"] },
  { look: { fontScale: 1.1, ...sizesAtScale(1.1), photoScale: 0.9 }, changes: ["textSize", "artSize", "photoSize"] },
  { pageLooks: sized(RECIPES_ADDRESS, 1.2), changes: ["partSize"] },
  { pageLooks: sized(RECIPES_ADDRESS, 1), changes: [] },
  { pageLooks: sized("recipe:here", 1.2), changes: ["recipeTextSize"] },
  // Left behind by a deleted recipe.
  { pageLooks: sized("recipe:gone", 1.2), changes: [] },
  // Every step of Scale is one change, with or without art.
  ...FONT_SCALES.filter((scale) => scale !== 1).flatMap((fontScale) => [
    { look: { fontScale, ...sizesAtScale(fontScale) }, changes: ["scale"] as ProChange[] },
    { look: { fontScale, ...sizesAtScale(fontScale), artScale: 1 as const }, changes: ["scale"] as ProChange[] },
  ]),
];

describe("what makes a design Pro", () => {
  it("names each change, and names one exactly when the lock is on", () => {
    for (const { look, pageLooks, changes } of CASES) {
      const design = { look: { ...DEFAULT_THEME_LOOK, ...look }, pageLooks, recipeIds: ["here"] };
      const told = JSON.stringify({ look, pageLooks });
      expect(proChanges(design), told).toEqual(changes);
      expect(changes.length > 0, told).toBe(cardLooksCustomized(design));
    }
  });

  it("gives every change one home: the theme, Layout, or the recipe's own page", () => {
    const every = [...new Set(CASES.flatMap(({ changes }) => changes))];
    expect(every).toHaveLength(13);
    for (const change of every) {
      const homes = [themeProChanges([change]).length > 0, layoutProChanges([change]).length > 0, change === "recipeTextSize"];
      expect(homes.filter(Boolean), change).toHaveLength(1);
    }
    expect(scaleProChanges(every).every((change) => layoutProChanges(every).includes(change))).toBe(true);
  });
});
