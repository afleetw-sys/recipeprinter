import { describe, expect, it } from "vitest";
import { deckDraws, DECK_WINDOW, sampleSheets } from "@/lib/deckWindow";
import type { PageSheet } from "@/lib/usePrintSheets";

/* Sizes reads each part's size off a drawn page, and the deck draws only the
 * pages near the reader. From the cover of a long book no recipe page was
 * drawn, so Sizes listed no parts until you scrolled past a recipe
 * (Amelia, 2026-12-21). The first page of each kind Sizes reads is drawn
 * wherever the reader is. */
const sheet = (kind: string | null, recipe: { notes?: boolean; link?: boolean } = {}) =>
  ({
    slots: [
      kind === "recipe"
        ? { kind, recipe: { sourceUrl: recipe.link ? "https://example.test" : undefined }, showSourceUrl: Boolean(recipe.link), front: { tail: recipe.notes ? ["note"] : [] }, back: null }
        : kind ? { kind } : null,
    ],
  }) as unknown as PageSheet;

describe("the deck draws a page of each kind Sizes reads, wherever the reader is", () => {
  const book = [
    sheet("cover"), sheet("toc"), sheet("divider"), sheet("section-photo"),
    ...Array.from({ length: 20 }, () => sheet("recipe")),
    sheet("recipe"), sheet("recipe"), sheet("recipe", { link: true }),
    ...Array.from({ length: 10 }, () => sheet("recipe", { link: true })),
    sheet("cover"),
  ];
  const sample = sampleSheets(book);

  it("from the cover, the first recipe, chapter opener and chapter photo are drawn", () => {
    for (const kind of ["recipe", "divider", "section-photo"]) {
      const first = book.findIndex((s) => s.slots[0]?.kind === kind);
      expect(deckDraws(first, 0, [first], sample)).toBe(true);
    }
    // The first recipe that prints its link.
    expect(deckDraws(26, 0, [26], sample)).toBe(true);
    // ...and no more than those, far from the reader.
    const far = book.map((_, i) => i).filter((i) => i > DECK_WINDOW && deckDraws(i, 0, [i], sample));
    expect(far).toEqual([3, 4, 26]);
  });

  it("a spread holding a sample page is drawn, either side", () => {
    const first = book.findIndex((s) => s.slots[0]?.kind === "recipe");
    expect(deckDraws(10, 0, [null, first], sample)).toBe(true);
    expect(deckDraws(10, 0, [first + 3, first + 4], sample)).toBe(false);
  });
});
