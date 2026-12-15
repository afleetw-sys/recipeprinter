/**
 * The page's keyboard and outside-click listeners for the rail and deck (A-3,
 * out of the print page): Delete or Backspace on the selected page asks to
 * delete it, Escape or a click away closes the Add menu and clears the
 * selection, and the selection clears when the book changes. Called where these
 * three effects ran in the page, in the same order.
 */
import { NavItem } from "@/lib/usePrintSheets";
import { useEffect } from "react";
import { useAddDialogStore, usePageDialogsStore, usePendingDeleteStore, usePrintJobStore } from "@/app/print/state/stores";

export interface RailKeyboardDeps {
  activeNavItem: NavItem | null;
  requestDeleteNavItem: (navItem: NavItem) => void;
  effectiveRailSelection: Set<string>;
  clearRailSelection: () => void;
  cookbookMode: boolean;
}

export function useRailKeyboard({ activeNavItem, requestDeleteNavItem, effectiveRailSelection, clearRailSelection, cookbookMode }: RailKeyboardDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { showAddRecipeDialog, addMenuOpen, addMenuRef, setAddMenuOpen } = useAddDialogStore();
  const { showDonateDialog, showFeedbackDialog, showCookPilotLogin } = usePageDialogsStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { pendingDelete } = usePendingDeleteStore();
  const { items } = usePrintJobStore();
  // Delete/Backspace on the selected recipe opens a confirm dialog rather
  // than deleting immediately — but only when focus isn't inside an editable
  // field (inline title/ingredient/step editing uses real inputs, where
  // Backspace/Delete need to keep deleting characters) and no other dialog is
  // already up.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target;
      const isEditable =
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable);
      if (isEditable) return;
      /**
       * Selected text means the keystroke is aimed at words, not at the recipe.
       *
       * Dragging across two steps selects across two separate textareas, so the
       * drag ends outside the field it began in: the inline editor commits and
       * closes, focus falls back to the document, and `isEditable` above is
       * false by the time the cook presses Backspace to delete what they just
       * highlighted. Watched in a session replay — someone selecting a few
       * steps to delete them got the delete-this-recipe confirm instead, and
       * took it.
       */
      const selection = window.getSelection();
      if (selection && !selection.isCollapsed && selection.toString().trim()) return;
      // Null while an importing or failed card is the one being looked at
      // (app/print/page.tsx): the key must not reach the page above it.
      if (!activeNavItem) return;
      if (
        showAddRecipeDialog ||
        pendingDelete ||
        showDonateDialog ||
        showFeedbackDialog ||
        showCookPilotLogin
      ) {
        return;
      }
      event.preventDefault();
      requestDeleteNavItem(activeNavItem);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [
    activeNavItem,
    showAddRecipeDialog,
    pendingDelete,
    showDonateDialog,
    showFeedbackDialog,
    showCookPilotLogin,
    requestDeleteNavItem,
  ]);
  /**
   * Close the rail's Add overflow on an outside click. Escape also clears any
   * organizer selection; normal recipe clicks manage selection themselves.
   *
   * The one dismissal in the app that deliberately is NOT `useMenuDismiss`, so
   * it does not read as the last copy nobody got round to. Two reasons, either
   * of which would be enough:
   *
   * - The Add menu is PORTALLED to the body (see `recipe-page-rail__add-menu`
   *   in PageRail), so "inside" is not `contains` on one ref — the hook's whole
   *   containment test. Teaching it a second ref or a selector to cover this
   *   one caller is how a shared thing becomes a confusing one.
   * - Escape here does two jobs. It shuts the menu AND clears the rail
   *   selection, which is page state the rail's own menus have no business
   *   touching.
   */
  useEffect(() => {
    const hasSelection = effectiveRailSelection.size >= 2;
    if (!addMenuOpen && !hasSelection) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      // The menu itself is portalled to the body, so containment in the add row
      // no longer covers it — a click on "Add chapter" would close the menu
      // before its own handler ran.
      const inMenu =
        target instanceof Element && target.closest(".recipe-page-rail__add-menu") !== null;
      if (addMenuOpen && !inMenu && !addMenuRef.current?.contains(target)) setAddMenuOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setAddMenuOpen(false);
      clearRailSelection();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [addMenuOpen, clearRailSelection, effectiveRailSelection.size, addMenuRef, setAddMenuOpen]);
  // Selection is a cookbook-only, page-scoped concern: drop it whenever we leave
  // cookbook mode or the recipe set changes, so stale ids can't linger.
  useEffect(() => {
    clearRailSelection();
  }, [clearRailSelection, cookbookMode, items]);
}
