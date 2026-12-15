import { useEffect, useRef } from "react";
import { OPEN_NOTE_KEY } from "@/lib/recipeFields";
import type { RecipeCardEditTarget } from "@/lib/recipeCardLayout";
import type { NavItem, PageSheet } from "@/lib/usePrintSheets";

/**
 * "+ Notes" opens the note on the face it will print on (lib/recipeFields.ts
 * `OPEN_NOTE_KEY`), which on a full front is the back. The deck follows it
 * there: whichever side the cook was on, it stays if the note opens on that
 * side and turns to the other side if it opens there (Amelia, 2026-12-15).
 *
 * It follows each new place the note opens in, once. Measuring can move the
 * blank line after it first appears (the first split is a guess), so a later
 * move is followed too; a cook who then turns the card themself is left
 * where they turned it.
 */
export function useFollowOpenNote({
  activeInlineEdit,
  activeRecipeItem,
  sheets,
  navItems,
  activeNavIndex,
  canvasSide,
  setCanvasSide,
  goToSlide,
}: {
  activeInlineEdit: { editingTarget: RecipeCardEditTarget | null } | null | undefined;
  activeRecipeItem: { id: string } | null | undefined;
  sheets: PageSheet[];
  navItems: NavItem[];
  activeNavIndex: number;
  canvasSide: "front" | "back";
  setCanvasSide: (side: "front" | "back") => void;
  goToSlide: (navIndex: number) => void;
}) {
  /** A note line is open for typing on the active recipe. */
  const editingNoteLine = activeInlineEdit?.editingTarget?.kind === "noteLine";
  const recipeId = activeRecipeItem?.id;
  const followed = useRef<string | null>(null);

  let target: { navIndex: number; side: "front" | "back" } | null = null;
  if (editingNoteLine && recipeId) {
    navItems.some((item, navIndex) => {
      if (item.kind !== "recipe" || item.recipeId !== recipeId) return false;
      const slot = sheets[item.sheetIndex]?.slots[item.slotIndex];
      if (slot?.kind !== "recipe") return false;
      if (slot.front.tail?.includes(OPEN_NOTE_KEY)) target = { navIndex, side: "front" };
      else if (slot.back?.tail?.includes(OPEN_NOTE_KEY)) target = { navIndex, side: "back" };
      return target !== null;
    });
  }
  const found = target as { navIndex: number; side: "front" | "back" } | null;
  const navIndex = found?.navIndex ?? -1;
  const side = found?.side ?? null;
  const key = found ? `${recipeId}:${navIndex}:${side}` : null;

  useEffect(() => {
    if (!key || !side) {
      if (!editingNoteLine) followed.current = null;
      return;
    }
    if (followed.current === key) return;
    if (navIndex !== activeNavIndex) {
      // A new page starts on its front (lib/useDeckScroller.ts), so the side
      // is set once it is the active one: this effect runs again then.
      goToSlide(navIndex);
      return;
    }
    if (side === canvasSide) {
      followed.current = key;
      return;
    }
    // After the deck's own "a newly selected page shows its front", which
    // runs after this in the same commit when the page has just changed.
    const timer = setTimeout(() => {
      followed.current = key;
      setCanvasSide(side);
    }, 0);
    return () => clearTimeout(timer);
  }, [key, navIndex, side, editingNoteLine, activeNavIndex, canvasSide, setCanvasSide, goToSlide]);
}
