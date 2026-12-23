"use client";

/**
 * Where the reader is in the deck (the `deck` feature, docs/print-architecture.md;
 * roadmap Initiative 1, A-3): the current slide and page, zoom, the selected
 * loading card, and the deck following an import to the page it lands on.
 * Moved out of the page unchanged; its effects keep their order.
 */
import { MutableRefObject, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { pendingSlotIndexIn } from "@/components/print/PrintDeck";
import { deckIndexForPendingSlot, deckPageAt, landingForDeckPage, landingForRecipe, pendingBookPage, type DeckPage } from "@/lib/pendingDeckSlot";
import { DeckSpread, PageSheet, type NavItem } from "@/lib/usePrintSheets";
import { PAGE_DIMS } from "@/lib/printGeometry";
import { useDeckScroller } from "@/lib/useDeckScroller";
import type { PrintCardSize, QueueItem } from "@/types/recipe";
import { PhotoStyle } from "@/lib/project";
import { useAddTargetStore, useDeckFocusStore, usePrintJobStore } from "@/app/print/state/stores";

/** How far the deck's zoom can travel either side of fit-to-window. */
const DECK_ZOOM_MIN = 0.5;
const DECK_ZOOM_MAX = 2;
/** The same bounds, as the object the pinch gesture wants. */
const DECK_ZOOM_BOUNDS = { min: DECK_ZOOM_MIN, max: DECK_ZOOM_MAX };

export interface DeckNavigationDeps {
  activeNavIndexResetRef: MutableRefObject<((index: number) => void) | null>;
  navItems: NavItem[];
  cookbookView: boolean;
  spreads: DeckSpread[];
  previewCardSize: PrintCardSize;
  sheets: PageSheet[];
  continueOnBack: boolean;
  singleRecipePrintView: boolean;
  spreadWidth: number;
  previewDims: { w: number; h: number; };
  sidePanelsHidden: boolean;
  parsingImportCount: number;
  isOursToAwait: (id: string) => boolean;
  parsingImports: QueueItem[];
  photoStyle: PhotoStyle;
  layoutCurrent: boolean;
}

export function useDeckNavigation({ activeNavIndexResetRef, navItems, cookbookView, spreads, previewCardSize, sheets, continueOnBack, singleRecipePrintView, spreadWidth, previewDims, sidePanelsHidden, parsingImportCount, isOursToAwait, parsingImports, photoStyle, layoutCurrent }: DeckNavigationDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { addTarget } = useAddTargetStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { followImportAfterScaffoldRef, setPendingFocusRecipeId, followImportTick, pendingFocusNavId, pendingFocusRecipeId, setPendingFocusNavId } = useDeckFocusStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { items } = usePrintJobStore();
  const [activeNavIndex, setActiveNavIndex] = useState(0);
  /**
   * The still-importing or failed card the deck is showing, if any.
   *
   * These live outside the sheets pipeline, so `activeNavIndex` cannot name
   * them and the rail had no way to mark them. Selecting one clears itself the
   * moment the cook navigates to a real page (see `goToSlide` below), because
   * two rows claiming to be the current one is worse than neither.
   */
  const [activeImportId, setActiveImportId] = useState<string | null>(null);
  /**
   * Scrolling to another page gives the "current" mark back to that page.
   *
   * The skip is for the one case where the two agree rather than compete: the
   * auto-scroll below selects the placeholder AND parks `activeNavIndex` on
   * the slot it will occupy, in the same pass. Without this the park read as
   * "the cook moved" and cleared the selection it had just made, which is why
   * a failed import came up dimmed.
   */
  const keepImportSelectionRef = useRef(false);
  useEffect(() => {
    if (keepImportSelectionRef.current) {
      keepImportSelectionRef.current = false;
      return;
    }
    setActiveImportId(null);
  }, [activeNavIndex]);
  // Publish the setter through a ref in an effect rather than during render, so
  // the ref callers (`activeNavIndexResetRef.current?.(0)`) always read a value
  // from a committed render (setActiveNavIndex is stable, so this is a one-time
  // settle in practice).
  useEffect(() => {
    activeNavIndexResetRef.current = setActiveNavIndex;
  }, [setActiveNavIndex, activeNavIndexResetRef]);
  // Sheet index → its representative nav item index (the first nav item on it).
  const navIndexForSheet = useMemo(() => {
    const map = new Map<number, number>();
    navItems.forEach((navItem, index) => {
      if (!map.has(navItem.sheetIndex)) map.set(navItem.sheetIndex, index);
    });
    return map;
  }, [navItems]);
  /**
   * Deck zoom. 1 is "fit this window", which is where the deck has always sat;
   * the buttons step out from there in 10% notches. Deliberately not persisted:
   * it is how you are looking at the page right now, not a fact about the
   * document.
   */
  const [deckZoom, setDeckZoom] = useState(1);
  const stepDeckZoom = useCallback((direction: 1 | -1) => {
    setDeckZoom((current) =>
      Math.min(
        DECK_ZOOM_MAX,
        Math.max(DECK_ZOOM_MIN, Math.round((current + direction * 0.1) * 10) / 10),
      ),
    );
  }, []);
  const {
    canvasSide,
    setCanvasSide,
    deckScale,
    deckRef,
    slideRefs,
    goToSlide,
    goToDeckElement,
  } = useDeckScroller({
    activeNavIndex,
    setActiveNavIndex,
    // Scrolling onto an import card selects THAT card. The deck used to answer
    // with the nearest page instead, which both marked the recipe above it and
    // re-centred on that recipe, carrying you back off the thing you had just
    // scrolled down to read.
    onImportSlideChange: setActiveImportId,
    navItemsLength: cookbookView ? spreads.length : navItems.length,
    cardSize: previewCardSize,
    sheetsLength: sheets.length,
    continueOnBack,
    singleRecipePrintView,
    pageWidth: cookbookView ? spreadWidth : PAGE_DIMS[previewCardSize].w,
    pageHeight: cookbookView ? previewDims.h : PAGE_DIMS[previewCardSize].h,
    layoutKey: sidePanelsHidden ? "rp" : "",
    zoom: deckZoom,
    zoomRange: DECK_ZOOM_BOUNDS,
    onZoomChange: setDeckZoom,
  });
  // The page (sheet) inside the active spread the controls act on. Clicking a
  // page focuses it; defaults to the recto (right) page. Reset when the active
  // spread changes so focus never leaks across spreads.
  const [focusedSheetIndex, setFocusedSheetIndex] = useState<number | null>(null);
  // When a click navigates to another spread AND wants a specific page focused
  // (e.g. the left/verso page of a two-page spread — the dedication facing the
  // contents), the `activeNavIndex` change below would otherwise reset focus to
  // the default recto. Stash the intended page here so the reset honors it.
  const pendingFocusSheetRef = useRef<number | null>(null);
  useEffect(() => {
    if (pendingFocusSheetRef.current !== null) {
      setFocusedSheetIndex(pendingFocusSheetRef.current);
      pendingFocusSheetRef.current = null;
    } else {
      setFocusedSheetIndex(null);
    }
  }, [activeNavIndex]);
  // Focus a specific page within a spread, navigating there first if needed.
  // Direct focus when already on the spread; otherwise the ref survives the
  // navigation reset so the left page can be reached from another spread.
  /** Scroll the deck to an import's card, and mark its rail row as the one
      being shown. Both kinds carry their id on the slide, so the row points at
      its own card the same way a page row points at its page. */
  /** Navigate to a page, and give the "current" mark back from any import
      card that was holding it. The rail reaches `goToSlide` directly, so
      wrapping it here is what covers every row that navigates. */
  const goToPageSlide = (index: number) => {
    setActiveImportId(null);
    goToSlide(index);
  };
  const selectImport = (item: QueueItem) => {
    const selector =
      item.status === "error"
        ? `[data-failed-import-id="${item.id}"]`
        : `[data-pending-import-id="${item.id}"]`;
    if (goToDeckElement(selector)) setActiveImportId(item.id);
  };
  const focusSheetInSpread = (spreadIndex: number, sheetIndex: number | null) => {
    // Any call here means "show me a real page", so the import row gives the
    // mark back. Clearing on `activeNavIndex` alone was not enough: choosing
    // the page you were already on does not change the index, so the failed
    // row and the page row both read as current.
    setActiveImportId(null);
    if (spreadIndex === activeNavIndex) {
      if (sheetIndex != null) setFocusedSheetIndex(sheetIndex);
      return;
    }
    pendingFocusSheetRef.current = sheetIndex;
    goToSlide(spreadIndex, sheetIndex);
  };
  const activeSpread = cookbookView ? spreads[activeNavIndex] ?? null : null;
  const focusedSheet = cookbookView
    ? activeSpread &&
      focusedSheetIndex !== null &&
      (activeSpread.left === focusedSheetIndex || activeSpread.right === focusedSheetIndex)
      ? focusedSheetIndex
      : activeSpread
        ? // Default to the LEFT (verso) page — you read a spread left-to-right —
          // EXCEPT an image spread (full-bleed photo on the left) whose editable
          // recipe lives on the right, so focus follows the recipe there.
          activeSpread.left != null && sheets[activeSpread.left]?.layoutKind === "image"
          ? activeSpread.right ?? activeSpread.left
          : activeSpread.left ?? activeSpread.right
        : null
    : null;
  const activeNavItem: NavItem | null = cookbookView
    ? focusedSheet !== null && navIndexForSheet.has(focusedSheet)
      ? navItems[navIndexForSheet.get(focusedSheet)!]
      : null
    : navItems[activeNavIndex] ?? null;
  const activeRecipeId = activeNavItem?.recipeId ?? null;
  const activeRecipeItem =
    activeRecipeId && items
      ? items.find((item) => item.id === activeRecipeId && item.recipe)
      : null;
  // The page you're on counts as part of a multi-select: once at least one other
  // recipe is Cmd-clicked, the recipe currently open joins the group too — so a
  // selection of two others while viewing a third reads (and acts on) all three.
  const activeSelectableRecipeId =
    activeNavItem?.kind === "recipe" ? activeNavItem.recipeId : null;
  // Set when a recipe is moved by a placement change while being edited, so the
  // inline editor keeps it in edit mode as focus follows it to its new page.
  const keepEditingRef = useRef<string | null>(null);
  /**
   * Go and wait at the loading page.
   *
   * What people actually do here is verify: add one recipe, look at how it came
   * out, then add the next. The deck is where you look at it, so a deck that
   * stays on the previous card breaks that loop at exactly the moment it
   * matters — you asked for a recipe and got shown the one before it.
   *
   * This used to be mobile-only, on the reasoning that a desktop cook can see
   * the import running in the rail and moving the deck under them would be
   * taking their view away. That holds for something arriving unbidden. It does
   * not hold here: the placeholder is the direct answer to a thing they just
   * pressed, and following it is what they asked for. The rail still scrolls its
   * own pending row into view (see the effect above), so both halves now agree
   * about where the new recipe is.
   *
   * Where the placeholder goes is the add target's `afterRecipeId`'s business
   * (PrintDeck); this only follows it there.
   */
  useEffect(() => {
    const afterScaffold = followImportAfterScaffoldRef.current;
    followImportAfterScaffoldRef.current = false;
    if (parsingImportCount === 0) {
      // Already parsed by the time the book was built (a ready-made recipe, or
      // a fast parse): its page exists, so follow the page instead.
      if (afterScaffold) {
        const arrived = (items ?? []).filter((item) => isOursToAwait(item.id));
        const newest = arrived[arrived.length - 1];
        if (newest) setPendingFocusRecipeId(newest.id);
      }
      return;
    }
    // The placeholder mounts on the render that raises this count, so it is not
    // in the DOM during this pass. One frame is enough; the retry covers a
    // deck still re-measuring after the insert, which lands a frame or two
    // later and would otherwise leave the cook staring at the old page.
    let frame = 0;
    let attempts = 0;
    const tryScroll = () => {
      if (goToDeckElement("[data-pending-page]")) {
        // The placeholder is the current card while it loads, so it comes out
        // of the deck's dimmed state — and because a failure keeps the same
        // item id, the error card it becomes is readable the moment it
        // appears rather than sitting at 0.4 until someone finds it.
        keepImportSelectionRef.current = true;
        setActiveImportId(parsingImports[0]?.id ?? null);
        // Claim the slot the recipe is about to take, WITHOUT scrolling to it.
        //
        // This is what stops the deck moving again once the page arrives. The
        // placeholder is that recipe's page while it loads, so the cook is
        // already where they asked to be, and two things would otherwise
        // disagree: `useDeckScroller` re-centres on `activeNavIndex` whenever
        // the deck gains a page, and the just-added-recipe effect below jumps
        // to it. Both compare against `activeNavIndex` — pointing it at the
        // slot now makes the first a no-op and the second skip its scroll,
        // instead of bolting a "do not scroll" flag onto either.
        //
        // In a book that is the spread the loading page stands on
        // (`pendingBookPage`), which for a recipe opening a new spread is the
        // one after the anchor's. Parked on the anchor's own spread instead,
        // the deck snapped back up to it when the recipe landed, then scrolled
        // down again to a page that had appeared somewhere else.
        const slot = pendingSlotIndexIn(navItems, addTarget.afterRecipeId);
        const anchorNav = cookbookView ? navItems[slot - 1] : undefined;
        const bookPage = anchorNav
          ? pendingBookPage({
              spreads,
              sheets,
              anchorSheet: anchorNav.sheetIndex,
              anchorId: anchorNav.recipeId,
              fullPagePhotos: photoStyle === "full",
            })
          : null;
        setActiveNavIndex(
          bookPage?.spread ??
            deckIndexForPendingSlot({ cookbookView, slot, navItems, spreads }),
        );
        return;
      }
      if ((attempts += 1) > 8) return;
      frame = window.requestAnimationFrame(tryScroll);
    };
    frame = window.requestAnimationFrame(tryScroll);
    return () => window.cancelAnimationFrame(frame);
    // navItems/anchor are read at park time only; re-running on every layout
    // change would re-park a deck the cook has since scrolled away from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsingImportCount, followImportTick, goToDeckElement]);
  // Jump to a just-added recipe once its page actually exists in the deck
  // (mirrors PowerPoint landing on a freshly inserted slide).
  useEffect(() => {
    const pendingId = pendingFocusNavId ?? pendingFocusRecipeId;
    if (!pendingId) return;
    // Not against the frame still on screen. Choosing None for a Full page
    // recipe takes its photo page out, and the held layout still has it, so
    // the recipe's old page number landed on the NEXT recipe once the new
    // layout swapped in. An open Photo dialog went with it and showed (and
    // set) that recipe instead, which read as None needing two presses.
    if (!layoutCurrent) return;
    const landing = landingForRecipe({ cookbookView, recipeId: pendingId, navItems, spreads });
    if (!landing) return;
    const targetIndex = landing.slide;
    // If the recipe didn't actually move pages, no navigation reset fires to
    // consume the keep-editing ref, so clear it here to avoid a stale skip.
    if (targetIndex === activeNavIndex) keepEditingRef.current = null;
    // The loading card was the current one; the page it became is now. On
    // cards the deck is already parked on that slot, so `goToSlide` changes
    // nothing that would clear it, and the rail was left marking no page.
    setActiveImportId(null);
    // Select the arrived page itself, not just its spread (see
    // `landingForRecipe`).
    if (landing.sheet !== null) {
      if (targetIndex === activeNavIndex) setFocusedSheetIndex(landing.sheet);
      else pendingFocusSheetRef.current = landing.sheet;
    }
    goToSlide(targetIndex, landing.sheet);
    if (pendingFocusNavId) setPendingFocusNavId(null);
    if (pendingFocusRecipeId === pendingId) setPendingFocusRecipeId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingFocusNavId, pendingFocusRecipeId, navItems, cookbookView, spreads, layoutCurrent]);
  /**
   * The page being looked at stays the page being looked at. `activeNavIndex`
   * is a number, so when pages are added, removed, moved or undone elsewhere
   * in the book it came to mean a different page, and the view changed under
   * the cook with nothing said. After every new layout, go to where that page
   * is now, without a scroll to see.
   *
   * Not while something else decides where to go: a page just added
   * (`pendingFocus*`, above), or an import, whose slot the deck is parked on
   * before its page exists, or whose failed card is the one being read.
   */
  const lookingAtRef = useRef<{ navItems: NavItem[]; page: DeckPage | null }>({ navItems, page: null });
  const activeItemIndex = activeNavItem ? navItems.indexOf(activeNavItem) : -1;
  useEffect(() => {
    const { navItems: before, page } = lookingAtRef.current;
    const sentElsewhere = pendingFocusNavId !== null || pendingFocusRecipeId !== null || parsingImportCount > 0 || activeImportId !== null;
    const landing =
      before !== navItems && page && !sentElsewhere ? landingForDeckPage({ page, cookbookView, navItems, spreads }) : null;
    if (landing && (landing.slide !== activeNavIndex || (landing.sheet !== null && landing.sheet !== focusedSheet))) {
      lookingAtRef.current = { navItems, page };
      if (landing.slide === activeNavIndex) {
        setFocusedSheetIndex(landing.sheet);
        goToSlide(landing.slide, landing.sheet, false);
        return;
      }
      // Same page, so a line being typed on it stays open.
      keepEditingRef.current = page?.recipeId ?? null;
      pendingFocusSheetRef.current = landing.sheet;
      goToSlide(landing.slide, landing.sheet, false);
      return;
    }
    lookingAtRef.current = { navItems, page: deckPageAt(navItems, activeItemIndex) };
    // Per layout and per page chosen; the rest is read as it is then.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navItems, activeItemIndex, focusedSheet, activeNavIndex]);

  return { activeNavItem, activeRecipeId, activeSelectableRecipeId, activeRecipeItem, activeNavIndex, keepEditingRef, navIndexForSheet, focusedSheet, focusSheetInSpread, selectImport, activeImportId, goToPageSlide, canvasSide, setCanvasSide, deckScale, deckZoom, stepDeckZoom, setDeckZoom, deckRef, slideRefs, goToSlide };
}
