// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { isValidElement } from "react";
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

/**
 * Every cookbook format measures its recipes against its own page (H3,
 * docs/audit-2026-11-02.md). A measurement taken on one format's page must
 * never be reused on another's: switching US Letter to Hardcover 8x10 kept
 * the old page heights until a reload, so the preview clipped or underfilled
 * pages and its contents page numbers disagreed with the PDF.
 */
describe("usePrintSheets cookbook format: measured per format", () => {
  type Props = Parameters<typeof usePrintSheets>[0];
  type MeasurerElement = { props: { children: { props: { onSettled: (pages: unknown[]) => void } } } };
  const pending = (measurers: React.ReactElement): MeasurerElement[] =>
    ([] as MeasurerElement[]).concat((measurers.props as { children?: MeasurerElement[] }).children ?? []);

  it("re-measures after every switch between formats", async () => {
    const { act } = await import("@testing-library/react");
    const { COOKBOOK_PRESETS } = await import("@/lib/cookbookPresets");
    const recipeItem = item("r1");
    const base = {
      items: [recipeItem],
      cookbookMode: true,
      cardSize: "letter",
      doubleSided: false,
      photosOn: true,
      sourceUrlOn: false,
      descriptionOn: false,
      template: "classic",
    } as Props;
    const { result, rerender } = renderHook((props: Props) => usePrintSheets(props), {
      initialProps: { ...base, preset: COOKBOOK_PRESETS[0].id },
    });

    for (const preset of COOKBOOK_PRESETS) {
      rerender({ ...base, preset: preset.id });
      const waiting = pending(result.current.measurers);
      expect(waiting.length, `${preset.id} has no measurement of its own yet`).toBe(1);
      // Settle it, as the real measurer does once the page has laid out.
      act(() => waiting[0].props.children.props.onSettled([{ kind: "front" }]));
      expect(pending(result.current.measurers).length, `${preset.id} settled`).toBe(0);
    }
  });
});

/**
 * One recipe's own Ingredients and steps layout (Recipe design's This recipe,
 * 2026-12-21) lays out that recipe alone; the rest keep the book's. Cards and
 * cookbooks alike, since both offer it.
 */
describe("usePrintSheets: a recipe's own layout", () => {
  // What each recipe's measurer is asked to lay out: the measured pages the
  // preview and the PDF both print come from it (sheets wait for real
  // measurements, which jsdom has none of).
  const measuredAs = (node: unknown, found: Record<string, { forceStacked?: boolean; sideBySide?: boolean }> = {}) => {
    if (Array.isArray(node)) node.forEach((child) => measuredAs(child, found));
    else if (isValidElement(node)) {
      const props = node.props as { recipe?: { title?: string }; forceStacked?: boolean; sideBySide?: boolean; children?: unknown };
      if (props.recipe && "forceStacked" in props) found[props.recipe.title ?? ""] = props;
      measuredAs(props.children, found);
    }
    return found;
  };
  const named = (id: string) => ({ ...item(id), recipe: { ...item(id).recipe!, title: id } });
  for (const cookbookMode of [false, true]) {
    for (const book of [{ stacked: true, sideBySide: false }, { stacked: false, sideBySide: true }]) {
      it(`${cookbookMode ? "cookbook" : "cards"}, book ${book.stacked ? "stacked" : "side by side"}`, () => {
        const own = book.stacked ? "side" : "stacked";
        const { result } = renderHook(() =>
          usePrintSheets({
            items: [named("r1"), named("r2"), named("r3")],
            cookbookMode,
            itemPlacements: { r2: { layout: own }, r3: { layout: "auto" } },
            cardSize: "letter",
            doubleSided: false,
            photosOn: false,
            sourceUrlOn: false,
            descriptionOn: false,
            template: "classic",
            ...book,
          } as Parameters<typeof usePrintSheets>[0]),
        );
        const asked = measuredAs(result.current.measurers);
        const layoutOf = (id: string) => (asked[id]?.forceStacked ? "stacked" : asked[id]?.sideBySide ? "side" : "auto");
        // r1 follows the book; r2 is the other way; r3 is Auto.
        expect(layoutOf("r1")).toBe(book.stacked ? "stacked" : "side");
        expect(layoutOf("r2")).toBe(own);
        expect(layoutOf("r3")).toBe("auto");
      });
    }
  }
});
