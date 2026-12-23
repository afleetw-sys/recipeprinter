import { useEffect, useRef, type MutableRefObject } from "react";
import { openNoteLineKey } from "@/lib/recipeFields";
import type { RecipeCardEditTarget } from "@/lib/recipeCardLayout";
import type { DeckSpread, NavItem, PageSheet } from "@/lib/usePrintSheets";
import type { QueueItem } from "@/types/recipe";

/** Where an open note line is: the deck's slide, the page of that spread (null
    where a slide is one page), and the side of a card. */
interface NotePlace {
  slide: number;
  sheet: number | null;
  side: "front" | "back";
}

/** The place the piece `key` of this recipe's note is laid out, if it is. */
function placeOf(key: string, recipeId: string, sheets: PageSheet[], navItems: NavItem[], spreads: DeckSpread[]): NotePlace | null {
  for (let nav = 0; nav < navItems.length; nav += 1) {
    const item = navItems[nav];
    if (item.kind !== "recipe" || item.recipeId !== recipeId) continue;
    const slot = sheets[item.sheetIndex]?.slots[item.slotIndex];
    if (slot?.kind !== "recipe") continue;
    const side = slot.front.tail?.includes(key) ? "front" : slot.back?.tail?.includes(key) ? "back" : null;
    if (!side) continue;
    // A book's deck slides by spread, not by page.
    if (spreads.length === 0) return { slide: nav, sheet: null, side };
    const slide = spreads.findIndex((spread) => spread.left === item.sheetIndex || spread.right === item.sheetIndex);
    return slide === -1 ? null : { slide, sheet: item.sheetIndex, side };
  }
  return null;
}

/**
 * "+ Notes" opens the note on the page it prints on, which is not always the
 * one the cook is looking at: a full front's note goes on the back, and a full
 * page's on the next page (`openNoteLineKey`). The deck follows it there, to
 * the slide, the page of the spread and the side of the card, and stays put
 * when the note opens where the cook already is (Amelia, 2026-12-15 and
 * 2026-12-23).
 *
 * Moving to another slide normally closes the line being edited. Not here:
 * `keepEditingRef` carries it over, as it does for a recipe that moves.
 *
 * It follows each new place the note opens in, once. Measuring can move the
 * blank line after it first appears (the first split is a guess), so a later
 * move is followed too; a cook who then goes elsewhere themself is left there.
 */
export function useFollowOpenNote({
  editingTarget,
  activeRecipeItem,
  sheets,
  navItems,
  spreads,
  stackSpreads,
  activeNavIndex,
  focusedSheet,
  canvasSide,
  setCanvasSide,
  goToSlide,
  focusSheetInSpread,
  keepEditingRef,
}: {
  editingTarget: RecipeCardEditTarget | null | undefined;
  activeRecipeItem: QueueItem | null | undefined;
  sheets: PageSheet[];
  navItems: NavItem[];
  /** The book's spreads, which are its slides. Empty for recipe cards. */
  spreads: DeckSpread[];
  /** A phone: a spread's pages are screens of their own, and the selected page
      is the one on screen. */
  stackSpreads: boolean;
  activeNavIndex: number;
  focusedSheet: number | null;
  canvasSide: "front" | "back";
  setCanvasSide: (side: "front" | "back") => void;
  goToSlide: (navIndex: number, sheet?: number | null) => void;
  focusSheetInSpread: (spreadIndex: number, sheetIndex: number | null) => void;
  keepEditingRef: MutableRefObject<string | null>;
}) {
  /** The note line open for typing on the active recipe. */
  const line = editingTarget?.kind === "noteLine" || editingTarget?.kind === "noteSection" ? editingTarget.index : null;
  const recipeId = activeRecipeItem?.id;
  const place =
    line !== null && recipeId
      ? placeOf(openNoteLineKey(activeRecipeItem?.recipe?.note, line), recipeId, sheets, navItems, spreads)
      : null;
  const slide = place?.slide ?? null;
  const sheet = place?.sheet ?? null;
  const side = place?.side ?? null;
  const key = place ? `${recipeId}:${slide}:${sheet}:${side}` : null;
  const followed = useRef<string | null>(null);

  useEffect(() => {
    if (!key || slide === null || !side || !recipeId) {
      if (line === null) followed.current = null;
      return;
    }
    if (followed.current === key) return;
    const onSlide = slide === activeNavIndex;
    const onPage = onSlide && sheet === focusedSheet;
    if (onPage && side === canvasSide) {
      followed.current = key;
      return;
    }
    // After the deck's own effects for the same change, which put it back where
    // it was: a note that adds a page re-centres the page before it, and a
    // newly shown page starts on its front (lib/useDeckScroller.ts).
    const timer = setTimeout(() => {
      if (onPage) {
        followed.current = key;
        setCanvasSide(side);
        return;
      }
      if (onSlide) followed.current = key;
      else keepEditingRef.current = recipeId;
      // A phone selects the page it scrolls to; asking for it as well would
      // open the note, close it and open it again on the way.
      if (sheet === null || stackSpreads) goToSlide(slide, sheet);
      else focusSheetInSpread(slide, sheet);
      // On a new slide this runs again once it is the active one, for the page
      // and the side.
    }, 0);
    return () => clearTimeout(timer);
  }, [key, slide, sheet, side, line, recipeId, stackSpreads, activeNavIndex, focusedSheet, canvasSide, setCanvasSide, goToSlide, focusSheetInSpread, keepEditingRef]);
}
