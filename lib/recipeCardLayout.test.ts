import { describe, expect, it } from "vitest";
import { HARNESS_RECIPES } from "@/lib/__fixtures__/harnessRecipes";
import { checkPageInvariants } from "@/lib/faceMeasure";
import {
  assembleSpreads,
  getRecipeFaces,
  planCookbookSection,
  splitIntoColumns,
  type BookPageKind,
  type CookbookPlanItem,
  type CookbookPlanRecipeSlot,
} from "@/lib/recipeCardLayout";
import { FONT_SCALES, type FontScale } from "@/lib/fontScale";
import type { PrintCardSize, RecipePrintTemplate } from "@/types/recipe";

/**
 * Headless regression net for the pagination engine.
 *
 * This is the half of app/print/harness that needs no browser. The harness
 * answers "did this face overflow its real rendered box by N px?", which only
 * a laid-out DOM can know — and it stays the tool for that. But the invariants
 * below are structural facts about the page list itself, and those are exactly
 * the failures that silently destroy a recipe: a step vanishing, an ingredient
 * printed twice, steps arriving out of order, a blank continuation page. A
 * clipped card is visibly wrong and gets reported. A dropped step is invisible
 * — you find out at the stove.
 *
 * `checkPageInvariants` was already written pure and DOM-free for precisely
 * this; until now the only thing calling it was the harness, which required a
 * human to open a URL and click "Run all". Now `npm test` does it.
 *
 * Deliberately swept over every `RecipePrintTemplate` rather than
 * `RECIPE_PRINT_TEMPLATE_OPTIONS` (which the harness uses): the options list
 * is the *picker*, and a template can be withheld from it while still
 * rendering for projects already saved on one. Testing the picker would
 * silently stop covering a template the moment it's gated, which is the
 * opposite of what you want from a regression net.
 */
const SIZES: PrintCardSize[] = ["letter", "card-6x4"];
const TEMPLATES: RecipePrintTemplate[] = [
  "classic",
  "heirloom",
  "bistro",
  "pantry",
  "counter",
  "keepsake",
];
const PHOTO_OPTIONS = [false, true];
const SOURCE_URL_OPTIONS = [false, true];

interface Combo {
  size: PrintCardSize;
  template: RecipePrintTemplate;
  hasPhoto: boolean;
  showSourceUrl: boolean;
  fontScale: FontScale;
}

function everyCombo(): Combo[] {
  const combos: Combo[] = [];
  for (const size of SIZES) {
    for (const template of TEMPLATES) {
      for (const hasPhoto of PHOTO_OPTIONS) {
        for (const showSourceUrl of SOURCE_URL_OPTIONS) {
          for (const fontScale of FONT_SCALES) {
            combos.push({ size, template, hasPhoto, showSourceUrl, fontScale });
          }
        }
      }
    }
  }
  return combos;
}

const COMBOS = everyCombo();

describe("getRecipeFaces page invariants", () => {
  // One `it` per fixture rather than per combo: 17 readable failures instead
  // of 1,088 rows, while still asserting every combo — the failure message
  // names the exact combo that broke.
  for (const fixture of HARNESS_RECIPES) {
    it(`${fixture.id} splits correctly across every config (${fixture.note})`, () => {
      for (const combo of COMBOS) {
        const { pages } = getRecipeFaces(fixture.recipe, combo.size, {
          hasPhoto: combo.hasPhoto,
          showSourceUrl: combo.showSourceUrl,
          template: combo.template,
          fontScale: combo.fontScale,
        });

        const where =
          `${fixture.id} | ${combo.size} | ${combo.template} | ` +
          `photo=${combo.hasPhoto} | sourceUrl=${combo.showSourceUrl} | font=${combo.fontScale}`;

        const result = checkPageInvariants(
          pages,
          fixture.recipe.ingredients.length,
          fixture.recipe.instructions.length,
          (item) => fixture.recipe.ingredients.indexOf(item),
          (item) => fixture.recipe.instructions.indexOf(item),
        );

        // INV-2: every ingredient and step appears exactly once, in original
        // order. The one that matters most — a violation means the printed
        // card is missing or duplicating content the user gave us.
        expect(result.complete, `INV-2 completeness failed: ${where}`).toBe(true);

        // INV-3: no face after the first is empty. A blank continuation side
        // prints as a wasted sheet of paper.
        expect(result.noEmptyFace, `INV-3 empty face: ${where}`).toBe(true);

        // INV-4: all ingredients precede all instructions in the placed flow.
        // The pop/pull correction loop in RecipeFaceMeasurer relies on this to
        // decide what it may move between adjacent faces.
        expect(
          result.ingredientsBeforeInstructions,
          `INV-4 ingredients after instructions: ${where}`,
        ).toBe(true);

        // A recipe with any content must produce at least one face.
        expect(pages.length, `no pages produced: ${where}`).toBeGreaterThan(0);
      }
    });
  }

  it("sweeps the full matrix", () => {
    // Guards the guard: if the fixture corpus or the matrix is ever emptied,
    // every assertion above would vacuously pass and this file would go green
    // while testing nothing.
    expect(HARNESS_RECIPES.length).toBeGreaterThan(0);
    expect(COMBOS.length).toBe(
      SIZES.length *
        TEMPLATES.length *
        PHOTO_OPTIONS.length *
        SOURCE_URL_OPTIONS.length *
        FONT_SCALES.length,
    );
  });

  it("never fits a recipe on fewer faces at a bigger text size", () => {
    // Bigger type holds less, so a step up may add a face and may never take
    // one away. A guess that gets this backwards starts the corrector from the
    // wrong end at exactly the sizes most likely to overflow.
    for (const fixture of HARNESS_RECIPES) {
      for (const combo of COMBOS.filter((c) => c.fontScale === FONT_SCALES[0])) {
        let previous = 0;
        for (const fontScale of FONT_SCALES) {
          const faces = getRecipeFaces(fixture.recipe, combo.size, {
            hasPhoto: combo.hasPhoto,
            showSourceUrl: combo.showSourceUrl,
            template: combo.template,
            fontScale,
          }).pages.length;
          expect(
            faces,
            `${fixture.id} | ${combo.size} | ${combo.template} | photo=${combo.hasPhoto} | ` +
              `sourceUrl=${combo.showSourceUrl}: ${faces} faces at ${fontScale}, ${previous} one step smaller`,
          ).toBeGreaterThanOrEqual(previous);
          previous = faces;
        }
      }
    }
  });
});

describe("planCookbookSection", () => {
  // Phase 2b: how a section's recipes fall onto physical sheets given each
  // recipe's resolved layout. A cookbook always gives each recipe its own full
  // page; `image-spread` prepends a full-bleed facing photo page.
  const item = (
    id: string,
    layout: CookbookPlanItem["layout"],
    extra: Partial<CookbookPlanItem> = {},
  ): CookbookPlanItem => ({ id, layout, faceCount: 1, ...extra });

  const recipeSlots = (sheet: { slots: Array<CookbookPlanRecipeSlot | { kind: string } | null> }) =>
    sheet.slots.filter((s): s is CookbookPlanRecipeSlot => s?.kind === "recipe");

  it("gives each full recipe its own single-sided sheet (non-duplex)", () => {
    const plan = planCookbookSection(
      [item("a", "full"), item("b", "full"), item("c", "full")],
      { continueOnBack: false },
    );
    expect(plan).toHaveLength(3);
    for (const sheet of plan) {
      expect(sheet.layoutKind).toBeUndefined();
      expect(sheet.backGroupNeeded).toBe(false);
      expect(recipeSlots(sheet)).toHaveLength(1);
    }
    // Reading order is preserved.
    expect(plan.map((s) => (s.slots[0] as CookbookPlanRecipeSlot).itemId)).toEqual(["a", "b", "c"]);
  });

  it("continues a full recipe's overflow on its own back when duplex", () => {
    const [sheet, ...rest] = planCookbookSection([item("a", "full", { faceCount: 2 })], { continueOnBack: true });
    expect(rest).toHaveLength(0);
    const slot = sheet.slots[0] as CookbookPlanRecipeSlot;
    expect(slot.frontFace).toBe(0);
    expect(slot.backFace).toBe(1);
    expect(sheet.backGroupNeeded).toBe(true);
  });

  it("spreads a full recipe's overflow onto a second sheet when single-sided", () => {
    const plan = planCookbookSection([item("a", "full", { faceCount: 2 })], { continueOnBack: false });
    expect(plan).toHaveLength(2);
    expect((plan[0].slots[0] as CookbookPlanRecipeSlot).frontFace).toBe(0);
    expect((plan[1].slots[0] as CookbookPlanRecipeSlot).frontFace).toBe(1);
    expect(plan.every((s) => s.backGroupNeeded === false)).toBe(true);
  });

  it("prepends a facing photo page for an image-spread recipe with a hero", () => {
    const plan = planCookbookSection([item("a", "image-spread", { heroImageUrl: "hero.jpg" })], { continueOnBack: false });
    expect(plan).toHaveLength(2);
    expect(plan[0].layoutKind).toBe("image");
    expect(plan[0].slots[0]).toMatchObject({ kind: "image", itemId: "a", heroImageUrl: "hero.jpg" });
    expect(plan[1].layoutKind).toBeUndefined();
    expect((plan[1].slots[0] as CookbookPlanRecipeSlot).itemId).toBe("a");
  });

  it("skips the photo page when an image-spread recipe has no hero image", () => {
    const plan = planCookbookSection([item("a", "image-spread")], { continueOnBack: false });
    expect(plan).toHaveLength(1);
    expect(plan[0].layoutKind).toBeUndefined();
    expect((plan[0].slots[0] as CookbookPlanRecipeSlot).itemId).toBe("a");
  });

});

describe("assembleSpreads (book imposition)", () => {
  // Cookbook "book view": pages group into two-page spreads in natural order.
  const K = (...kinds: BookPageKind[]) => kinds;

  it("stands the cover and back cover alone", () => {
    const spreads = assembleSpreads(K("cover", "content", "content", "back"));
    expect(spreads[0]).toEqual({ left: null, right: 0, single: true });
    expect(spreads[spreads.length - 1]).toEqual({ left: 3, right: null, single: true });
  });

  it("stands an opening dedication alone as page 1", () => {
    // The cover is supplied separately. The dedication is the first interior
    // page, on the right, and must not acquire a printable blank after it.
    const spreads = assembleSpreads(K("cover", "dedication", "content", "content", "back"));
    expect(spreads[0]).toEqual({ left: null, right: 0, single: true });
    expect(spreads[1]).toEqual({ left: null, right: 1, single: true });
    expect(spreads[2]).toEqual({ left: 2, right: 3, single: false });
    expect(spreads[spreads.length - 1]).toEqual({ left: 4, right: null, single: true });
  });

  it("pairs body pages left→right after a lone page 1", () => {
    // cover, [ |c1], [c2|c3], [c4| ], back
    const spreads = assembleSpreads(K("cover", "content", "content", "content", "content", "back"));
    expect(spreads).toEqual([
      { left: null, right: 0, single: true },
      { left: null, right: 1, single: true },
      { left: 2, right: 3, single: false },
      { left: 4, right: null, single: false },
      { left: 5, right: null, single: true },
    ]);
  });

  it("stands page 1 alone with or without a cover in front of it", () => {
    // A separately supplied cover is not in the file at all, so the first
    // page of the file is page 1.
    const spreads = assembleSpreads(K("content", "content", "content"));
    expect(spreads[0]).toEqual({ left: null, right: 0, single: true });
    expect(spreads[1]).toEqual({ left: 1, right: 2, single: false });
  });

  it("stands a chapter opener alone when it is page 1", () => {
    const spreads = assembleSpreads(K("cover", "chapter", "content"));
    expect(spreads[1]).toEqual({ left: null, right: 1, single: true });
    expect(spreads[2]).toEqual({ left: 2, right: null, single: false });
  });

  it("keeps each full-page image on the left of its own recipe", () => {
    const spreads = assembleSpreads(K("cover", "content", "image-photo", "content"));
    expect(spreads[1]).toEqual({ left: null, right: 1, single: true });
    expect(spreads[2]).toEqual({ left: 2, right: 3, single: false });
  });

  it("leaves page 1 empty rather than split a photo from its recipe", () => {
    // Page 1 is a right-hand page. A photo there would face nothing and its
    // recipe would be overleaf, so page 1 is left for a blank.
    const spreads = assembleSpreads(K("cover", "image-photo", "content"));
    expect(spreads[1]).toEqual({ left: null, right: null, single: true });
    expect(spreads[2]).toEqual({ left: 1, right: 2, single: false });
  });

  it("keeps successive recipe images attached to their matching recipes", () => {
    const spreads = assembleSpreads(K(
      "content",
      "image-photo", "content",
      "image-photo", "content",
    ));
    expect(spreads).toEqual([
      { left: null, right: 0, single: true },
      { left: 1, right: 2, single: false },
      { left: 3, right: 4, single: false },
    ]);
  });

  it("pads a trailing lone body page to a full spread", () => {
    const spreads = assembleSpreads(K("cover", "content", "content"));
    expect(spreads[2]).toEqual({ left: 2, right: null, single: false });
  });

  it("pairs a chapter opener with its facing section photo", () => {
    const spreads = assembleSpreads(K("cover", "content", "chapter", "section-photo", "content"));
    // opener on the verso, its full-page/grid photo on the recto, as one spread
    expect(spreads[2]).toEqual({ left: 2, right: 3, single: false });
    expect(spreads[3]).toEqual({ left: 4, right: null, single: false });
  });

  it("leaves page 1 empty rather than split a chapter opener from its photo", () => {
    const spreads = assembleSpreads(K("cover", "chapter", "section-photo", "content"));
    expect(spreads[1]).toEqual({ left: null, right: null, single: true });
    expect(spreads[2]).toEqual({ left: 1, right: 2, single: false });
  });

  it("realigns a stray page so a chapter opener isn't split from its photo", () => {
    const spreads = assembleSpreads(K("content", "content", "chapter", "section-photo", "content"));
    // the lone content stands by itself so the opener keeps its photo on the recto
    expect(spreads[1]).toEqual({ left: 1, right: null, single: false });
    expect(spreads[2]).toEqual({ left: 2, right: 3, single: false });
    expect(spreads[3]).toEqual({ left: 4, right: null, single: false });
  });
});

describe("splitIntoColumns", () => {
  // The two-column balancer that replaced CSS `column-count` (unreliable on
  // iOS's print path). Pure arithmetic over measured heights, so it is fully
  // testable here even though its inputs come from the DOM in production.
  it("splits evenly when heights are uniform", () => {
    expect(splitIntoColumns([10, 10, 10, 10])).toBe(2);
  });

  it("puts a single dominant item alone in the first column", () => {
    expect(splitIntoColumns([100, 10, 10, 10])).toBe(1);
  });

  it("never returns a split that empties the first column", () => {
    // A degenerate all-zero read happens for real: a `display: none` face
    // measures every chunk at 0 (see useWideColumns). Whatever it returns must
    // still be a usable index rather than something that strands every chunk.
    for (const heights of [[0, 0, 0, 0], [0], [5, 0, 0]]) {
      const split = splitIntoColumns(heights);
      expect(split).toBeGreaterThanOrEqual(0);
      expect(split).toBeLessThanOrEqual(heights.length);
    }
  });

  it("settles an even tie the same way whatever sub-pixel noise the measurement carries", () => {
    // Two cuts can balance exactly: a titled first chunk, three plain lines and
    // a titled last chunk put the middle line's top and bottom equally far from
    // half. Which one won was down to the fourth decimal of each line's
    // measured height, and WebKit reads the same line a few thousandths of a
    // pixel differently after a print, so a card's ingredients re-split into
    // new columns once the print dialog closed (CI run 37052769628).
    const ties = [
      [33.321, 13.305, 13.305, 13.305, 33.321], // the Buckeyes card, as measured
      [10.946, 4.371, 4.371, 4.371, 10.946], // the same card at the preview's scale
      [10, 10, 10],
      [20, 10, 10, 10, 10, 20],
    ];
    for (const heights of ties) {
      const splits = new Set<number>();
      // Nudge each chunk up and down in turn, as a re-measure can.
      for (let i = 0; i < heights.length; i++) {
        for (const noise of [-0.001, 0.001]) {
          splits.add(splitIntoColumns(heights.map((h, j) => (j === i ? h + noise : h))));
        }
      }
      expect(Array.from(splits), `${heights}`).toHaveLength(1);
    }
  });

  it("breaks an even tie toward the taller first column, as CSS column balancing does", () => {
    expect(splitIntoColumns([10, 10, 10])).toBe(2);
    expect(splitIntoColumns([33.321, 13.305, 13.305, 13.305, 33.321])).toBe(3);
  });
});

describe("splitIntoColumns with sections", () => {
  // A section's heading is glued to its first line (one chunk), every other
  // line is its own chunk; `groups[i]` is the section chunk i belongs to.
  const LINE = 12;
  const shape = (sizes: number[], wrapEvery = 0) => {
    const heights: number[] = [];
    const groups: number[] = [];
    sizes.forEach((size, g) => {
      for (let i = 0; i < size; i++) {
        const wraps = wrapEvery > 0 && (heights.length + 1) % wrapEvery === 0;
        heights.push((i === 0 ? 18 : 0) + (wraps ? 2 * LINE : LINE));
        groups.push(g);
      }
    });
    return { heights, groups };
  };
  const imbalance = (heights: number[], k: number) => {
    const total = heights.reduce((a, b) => a + b, 0);
    const first = heights.slice(0, k).reduce((a, b) => a + b, 0);
    return Math.abs(first - (total - first));
  };

  it("never strands a section's last or first line alone in the other column, and breaks between sections when it costs two lines or less", () => {
    // The reported card: Cheddar Bay Biscuit Chicken Pot Pie, Letter. Chicken
    // Filling's last line ("1/3 cup frozen baby peas") headed the right
    // column above Biscuit Dough, and the cook could not move it back.
    const shapes: Array<{ heights: number[]; groups: number[] }> = [shape([19, 12, 6])];
    for (const a of [2, 3, 4, 5, 7, 9, 12, 19])
      for (const b of [1, 2, 3, 6, 11, 18])
        for (const c of [0, 1, 4, 6])
          for (const wrap of [0, 3, 5]) shapes.push(shape(c ? [a, b, c] : [a, b], wrap));

    for (const { heights, groups } of shapes) {
      const n = heights.length;
      const k = splitIntoColumns(heights, groups);
      const label = `${heights.join(",")} | ${groups.join(",")} -> ${k}`;
      expect(k, label).toBeGreaterThanOrEqual(1);
      expect(k, label).toBeLessThanOrEqual(n);

      // A break inside a section leaves at least two of its lines each side.
      if (k < n && groups[k - 1] === groups[k]) {
        const g = groups[k];
        const before = groups.slice(0, k).filter((x) => x === g).length;
        const after = groups.slice(k).filter((x) => x === g).length;
        expect(before, label).toBeGreaterThanOrEqual(2);
        expect(after, label).toBeGreaterThanOrEqual(2);
      }

      // A break between sections wins whenever one leaves the columns no
      // more than two lines further apart than the most even break possible.
      let best = Infinity;
      for (let j = 1; j <= n; j++) best = Math.min(best, imbalance(heights, j));
      const goodBoundary = Array.from({ length: n - 1 }, (_, i) => i + 1).some(
        (j) => groups[j - 1] !== groups[j] && imbalance(heights, j) <= best + 2 * LINE,
      );
      if (goodBoundary) expect(groups[k - 1] !== groups[k], label).toBe(true);
    }
  });

  it("always uses the second column when there are two or more lines, however short the section", () => {
    // The reported page: a granola recipe's steps 6 to 8 (three lines, two
    // lines, one) continued onto a page of their own and stacked down the left
    // half with the right half empty. No break leaves two of three steps on
    // each side, and "don't break at all" was winning by default.
    expect(splitIntoColumns([110, 73, 37], [0, 0, 0])).toBe(1);
    const tall = [1, 2, 3];
    for (const sizes of [[2], [3], [4], [5], [1, 1], [1, 2], [2, 1], [1, 3], [3, 1], [1, 1, 1]]) {
      const { groups } = shape(sizes);
      for (const a of tall)
        for (const b of tall)
          for (const c of tall) {
            const heights = groups.map((_, i) => [a, b, c][i % 3] * LINE);
            const k = splitIntoColumns(heights, groups);
            const label = `${heights.join(",")} | ${groups.join(",")} -> ${k}`;
            expect(k, label).toBeGreaterThanOrEqual(1);
            expect(k, label).toBeLessThan(heights.length);
          }
    }
  });

  it("splits a list with no sections exactly as before", () => {
    const heights = [12, 24, 12, 12, 36, 12, 12, 12, 24];
    expect(splitIntoColumns(heights, heights.map(() => 0))).toBe(splitIntoColumns(heights));
  });
});

describe("a contents page that runs long", () => {
  const spread = (left: number | null, right: number | null, single = false) => ({ left, right, single });

  /**
   * Typed as `content`, page two of a three-page contents paired with the first
   * chapter opener — half table-of-contents, half book, selected as one thing.
   */
  it("pairs contents pages only with each other", () => {
    const spreads = assembleSpreads(["cover", "dedication", "toc", "toc", "toc", "chapter", "content"]);
    expect(spreads).toContainEqual(spread(2, 3));
    expect(spreads.some((s) => s.left === 4 && s.right === 5)).toBe(false);
  });

  it("leaves an odd third contents page on its own", () => {
    const spreads = assembleSpreads(["cover", "dedication", "toc", "toc", "toc", "chapter"]);
    expect(spreads).toContainEqual(spread(2, 3));
    expect(spreads).toContainEqual(spread(4, null));
  });

  // With no dedication, the first contents page is page 1: alone on the right.
  // The rest of the contents pairs from page 2.
  it("stands the first contents page alone when there is no dedication", () => {
    const spreads = assembleSpreads(["cover", "toc", "toc", "toc", "chapter"]);
    expect(spreads).toContainEqual(spread(null, 1, true));
    expect(spreads).toContainEqual(spread(2, 3));
  });

  it("gives the second contents page its own spread, not the first chapter's", () => {
    const spreads = assembleSpreads(["cover", "toc", "toc", "chapter", "content"]);
    expect(spreads).toContainEqual(spread(null, 1, true));
    expect(spreads).toContainEqual(spread(2, null));
  });

  // An opening dedication is page 1 and stands alone; the contents begins on
  // the following spread.
  it("does not pull the page before it into the first contents spread", () => {
    const spreads = assembleSpreads(["cover", "dedication", "toc", "toc"]);
    expect(spreads).toContainEqual(spread(null, 1, true));
    expect(spreads).toContainEqual(spread(2, 3));
  });

  it("stands a one-page contents alone as page 1", () => {
    const spreads = assembleSpreads(["cover", "toc", "chapter", "content"]);
    expect(spreads).toContainEqual(spread(null, 1, true));
    expect(spreads).toContainEqual(spread(2, 3));
  });

  // Page 1 has no facing page. A one-page contents therefore starts after the
  // standalone dedication instead of being paired with it in the preview.
  it("keeps a one-page contents after the standalone opening page", () => {
    const spreads = assembleSpreads(["cover", "dedication", "toc", "chapter", "content"]);
    expect(spreads).toContainEqual(spread(null, 1, true));
    expect(spreads).toContainEqual(spread(2, null));
  });
});

describe("Side by side layout (Customize theme)", () => {
  // The cook chose columns, so every face keeps them, whether the recipe fits
  // on one page or carries on, with notes or without, and nothing is lost or
  // reordered on the way.
  it("keeps every face side by side, complete and in order, across every config", () => {
    for (const fixture of HARNESS_RECIPES) {
      for (const combo of COMBOS) {
        for (const tail of [undefined, ["note:0"]]) {
          const where = `${fixture.id} | ${combo.size} | ${combo.template} | photo=${combo.hasPhoto} | font=${combo.fontScale} | notes=${Boolean(tail)}`;
          const { pages } = getRecipeFaces(fixture.recipe, combo.size, {
            hasPhoto: combo.hasPhoto,
            showSourceUrl: combo.showSourceUrl,
            template: combo.template,
            fontScale: combo.fontScale,
            sideBySide: true,
            tail,
          });
          expect(pages.every((face) => face.layout === "standard"), `stacked face: ${where}`).toBe(true);
          const result = checkPageInvariants(
            pages,
            fixture.recipe.ingredients.length,
            fixture.recipe.instructions.length,
            (item) => fixture.recipe.ingredients.indexOf(item),
            (item) => fixture.recipe.instructions.indexOf(item),
            tail,
          );
          expect(result.complete, `completeness: ${where}`).toBe(true);
          expect(result.noEmptyFace, `empty face: ${where}`).toBe(true);
          expect(result.ingredientsBeforeInstructions, `order: ${where}`).toBe(true);
          expect(pages.at(-1)?.tail, `notes not on the last face: ${where}`).toEqual(tail);
        }
      }
    }
  });

  it("prints a recipe that fits on one page exactly as Auto does", () => {
    for (const fixture of HARNESS_RECIPES) {
      for (const combo of COMBOS) {
        const options = { hasPhoto: combo.hasPhoto, showSourceUrl: combo.showSourceUrl, template: combo.template, fontScale: combo.fontScale };
        const auto = getRecipeFaces(fixture.recipe, combo.size, options);
        if (auto.pages.length !== 1 || auto.front.layout !== "standard") continue;
        expect(getRecipeFaces(fixture.recipe, combo.size, { ...options, sideBySide: true }).pages).toEqual(auto.pages);
      }
    }
  });

  it("gives way to the measurer's forced stacking", () => {
    const fixture = HARNESS_RECIPES.find((f) => f.id === "huge")!;
    const { pages } = getRecipeFaces(fixture.recipe, "letter", { sideBySide: true, forceStacked: true });
    expect(pages.every((face) => face.layout === "stacked")).toBe(true);
  });
});
