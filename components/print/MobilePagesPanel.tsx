"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BookIcon, CheckIcon, MoveToSectionIcon, ChevronLeftIcon, GripIcon, ICON_SIZE, MoreHorizontalIcon, PagePlusIcon, PlusIcon, TrashIcon, XIcon } from "@/components/icons";
import { ChapterNameInput } from "@/components/print/ChapterNameInput";
import { holdKeyboard } from "@/lib/keyboardHandoff";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { MoveToSectionMenu } from "@/components/print/MoveToSectionMenu";
import { ScaledPage } from "@/components/print/ScaledPage";
import type { PageLooks } from "@/lib/pageLooks";
import type { PhotoScale } from "@/lib/photoScale";
import { BOOK_PAGE_ADD_LABEL, type BookPageSlot } from "@/components/print/PageRail";
import type { PrintCardSize, RecipePrintTemplate } from "@/components/RecipeCardPrint";
import { coverSideOf } from "@/lib/pageDeletion";
import { PAGE_DIMS } from "@/lib/printGeometry";
import { getCookbookPreset, presetCardDims } from "@/lib/cookbookPresets";
import type { FontScale } from "@/lib/fontScale";
import { NOT_IN_A_CHAPTER, NOT_IN_A_CHAPTER_LABEL, recipeMoveDestinations } from "@/lib/recipeMoveDestinations";
import { useLongPress } from "@/lib/useLongPress";
import { useNearViewport } from "@/lib/useNearViewport";
import { PhotoPreviewContext } from "@/lib/photoPreview";
import type { NavItem, PageSheet } from "@/lib/usePrintSheets";
import type { CookbookPresetId, Section } from "@/types/recipe";
import { useStudioFieldGate } from "@/components/print/StudioFieldGate";
import { BookDesignerIntro } from "@/components/print/BookDesigner";

/** Puts the page count back in the top bar once the sheet has gone. */
function clearPagesLift() {
  const root = document.documentElement;
  root.removeAttribute("data-pages-lift");
  root.style.removeProperty("--rp-pages-lift");
  root.style.removeProperty("--rp-pages-count-top");
  root.style.removeProperty("--rp-pages-count-h");
}

/** The smallest a thumbnail gets before a row loses a column. Three to a row
    on a phone (Amelia, 2026-11-10); more on a tablet's wider screen. */
const MIN_TILE = 96;
const GAP = 12;
/** A page tile's and a chapter mosaic's border (print.css), and the mosaic's
    gap: the page is drawn to fit inside them, never under them. */
const FRAME_BORDER = 1;
const MOSAIC_GAP = 2;
/** How long a dragged recipe rests on a chapter's back arrow before backing out. */
const BACK_HOLD_MS = 450;
/** How long a finger rests on a recipe, in Organize, before it's a drag. */
/** How long the sheet takes to open out of the tab, and to shrink back into it (print.css). */
const OPEN_MS = 320;
const CLOSE_MS = 200;
const DRAG_HOLD_MS = 350;

type Group = {
  key: string;
  /** The chapter this group is, or null for the front of the book, the
      recipes in no chapter, and the back. */
  sectionId: string | null;
  heading: string | null;
  tiles: Array<{ nav: NavItem; index: number } | { add: BookPageSlot }>;
};

/** Where a page sits among a book's optional pages, so a deleted one's "Add …"
    tile stands where it would be. */
function frontOrder(nav: NavItem): number {
  if (nav.kind === "toc") return 2;
  if (nav.kind !== "cover") return 3;
  const side = coverSideOf(nav);
  return side === "front" ? 0 : side === "dedication" ? 1 : 4;
}
const SLOT_ORDER: Record<BookPageSlot, number> = { cover: 0, dedication: 1, toc: 2, "back-cover": 4 };

/** Mounts a page only once it scrolls near the view: a long book would
    otherwise draw every page the moment the view opens. */
export function LazyThumb({ root, ready, children }: { root: HTMLElement | null; ready: boolean; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  // Not while the sheet is still opening: drawing a screenful of pages
  // took the frames the opening needed, so it stalled and then jumped.
  // Let go again once well out of view, so scrolling a long book doesn't
  // leave every page drawn behind it (docs/perf-audit-2026-12).
  const shown = useNearViewport(ref, root, { showMargin: "400px 0px", hideMargin: "1600px 0px", enabled: ready });
  return (
    <span ref={ref} className="recipe-pages-view__thumb">
      {shown ? <PhotoPreviewContext.Provider value="preview">{children}</PhotoPreviewContext.Provider> : null}
    </span>
  );
}

/**
 * A phone's Pages view (Amelia, 2026-11-10): opened from the page count's
 * caret or the Pages tile, it takes over the space between the top bar and the
 * bottom tools, so the book is the whole screen. Pages run left to right,
 * three to a row, a chapter's under its own heading the way a Pinterest
 * board's sections sit. Tap a page to go to it.
 *
 * It opens as a plain list of the book's pages (Amelia, 2026-11-29). A
 * cookbook's Organize button turns on the rest, the way Pinterest organizes
 * a board: tick recipes and move them to a chapter or delete them from the
 * bar at the bottom, or press and hold a recipe and drag it to a new spot.
 * Chapter names can be typed over, and each chapter's "⋯" holds its own
 * moves and Delete. Done, or closing the view, goes back to the list.
 */
export function MobilePagesPanel({
  open,
  onClose,
  navItems,
  sheets,
  sections,
  currentNavIndex,
  onGoToPage,
  cardSize,
  previewCardSize,
  preset,
  template,
  fontScale,
  pageLooks,
  sampleLines,
  photoScale,
  doubleSided,
  showDescription,
  cookbookMode,
  missingBookPages,
  onAddBookPage,
  onChapterMenu,
  sectionOfNav,
  itemIdsForSection,
  onRenameChapter,
  onMoveRecipes,
  onNewChapterFrom,
  onDeleteRecipes,
  onReorderRecipe,
  onAddChapter,
  onAddBlankPage,
  onAddToChapter,
  onAddRecipe,
  bookStatus,
  addRecipeLabel,
  onReorderChapter,
  onDeleteChapter,
}: {
  open: boolean;
  onClose: () => void;
  navItems: NavItem[];
  sheets: PageSheet[];
  sections: Section[];
  /** The page in view, marked in the grid. */
  currentNavIndex: number | null;
  onGoToPage: (navIndex: number) => void;
  cardSize: PrintCardSize;
  previewCardSize: PrintCardSize;
  /** The book's print format: a cookbook page is drawn as its sheet. */
  preset?: CookbookPresetId;
  template: RecipePrintTemplate;
  fontScale: FontScale;
  /** The book's own sizes for single parts (a dedication made smaller), its
      sample lines and its photo size: drawn here as on the pages, or the
      thumbnails don't look like them. */
  pageLooks?: PageLooks;
  sampleLines?: boolean;
  photoScale: PhotoScale;
  doubleSided: boolean;
  showDescription: boolean;
  cookbookMode: boolean;
  missingBookPages: readonly BookPageSlot[];
  onAddBookPage: (page: BookPageSlot) => void;
  /** A chapter's "⋯", or a long press on its heading: its menu. */
  onChapterMenu?: (point: { x: number; y: number }, sectionId: string) => void;
  /** The chapter (or the unnamed group) a page belongs to. */
  sectionOfNav: (nav: NavItem) => string | null;
  itemIdsForSection: (sectionId: string) => string[];
  onRenameChapter: (sectionId: string, name: string) => void;
  onMoveRecipes: (ids: string[], sectionId: string) => void;
  onNewChapterFrom: (ids: string[]) => void;
  onDeleteRecipes: (ids: string[]) => void;
  onReorderRecipe: (id: string, sectionId: string, index: number) => void;
  onAddChapter: () => void;
  /** A blank page after the page in view. The view closes, so the cook sees
      where it went. */
  onAddBlankPage: () => void;
  /** A chapter's "+": the add dialog aimed at the end of that chapter, for a
      new recipe or one already in the book. */
  onAddToChapter: (sectionId: string, from: "new" | "book") => void;
  /** Add's "Recipe" outside a chapter: the add dialog, as the toolbar opens it. */
  onAddRecipe: () => void;
  /** A free preview's "3 of 10 free · Buy now" line, under the title. */
  bookStatus?: ReactNode;
  /** Replaces the Add menu's Recipe / New recipe item: "Buy & add recipes" on
      a full free preview, where both of its adds go to checkout first. */
  addRecipeLabel?: string;
  /** A chapter dragged into place on the board: before `beforeId`, or last. */
  onReorderChapter: (sectionId: string, beforeId: string | null) => void;
  /** A ticked chapter's Delete: the confirm the chapter menu's Delete asks. */
  onDeleteChapter: (sectionId: string) => void;
}) {
  // Organize is a mode, off each time the view opens (Amelia, 2026-11-29).
  // Recipe cards have no chapters to organize, so theirs is only the list.
  const [organizeOn, setOrganizeOn] = useState(false);
  // Pages a customer can't design yet, as faint thumbnails.
  // Rearranging a book is Studio's (Amelia, 2026-12-11): a held tile asks
  // before it lifts, and refused, the Studio dialog opens and nothing moves.
  const askStudio = useStudioFieldGate();
  const askStudioRef = useRef(askStudio);
  askStudioRef.current = askStudio;
  const organizing = cookbookMode && organizeOn;
  // The page as the deck draws it (app/print/page.tsx `previewDims`): a
  // cookbook's is its format's sheet, not the letter card, which is a
  // different size. Scaled from the card, a book's pages overflowed their
  // tiles and lost their right edge (Amelia, 2026-12-03).
  const pageDims = cookbookMode ? presetCardDims(getCookbookPreset(preset)) : PAGE_DIMS[previewCardSize];
  const viewRef = useRef<HTMLElement | null>(null);
  const scrimRef = useRef<HTMLButtonElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  // The top bar's height: the sheet's first row is that row, so "Pages" sits
  // left of the page count and the X right of it (Amelia, 2026-11-30).
  const [barHeight, setBarHeight] = useState(0);
  // Where the page count sits, so the sheet grows out of exactly its width.
  const [tab, setTab] = useState({ scale: 0.3, shift: 0 });
  // The opening has finished, so the thumbnails can draw.
  const [settled, setSettled] = useState(false);
  // On screen while open, and for the close animation after. Set during
  // render on opening, so it is never a frame behind `open`.
  const [shown, setShown] = useState(open);
  if (open && !shown) setShown(true);
  const leaving = shown && !open;
  const [cols, setCols] = useState(3);
  const [tileW, setTileW] = useState(MIN_TILE);
  const [selected, setSelected] = useState<string[]>([]);
  const [moveAt, setMoveAt] = useState<{ x: number; y: number; above?: number } | null>(null);
  const [drop, setDrop] = useState<{
    recipeId?: string;
    chapterId?: string;
    after?: boolean;
    sectionId?: string;
    /** A recipe held over a chapter's board card: it goes in, last. */
    intoChapter?: string;
    /** Held over an open chapter's back arrow: back out to the board. */
    back?: boolean;
  } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  // A chapter opened from its board card (Amelia, 2026-11-30): its pages
  // alone, to look through and arrange. null = the whole book.
  const [openChapter, setOpenChapter] = useState<string | null>(null);
  // Holding a page drags it, in Organize and out of it: a hold in Pages
  // turns Organize on and carries on as that drag (Amelia, 2026-12-03).
  const arranging = cookbookMode;
  const organizingRef = useRef(organizing);
  organizingRef.current = organizing;
  // Organize on the board ticks one chapter at a time (its Delete asks about
  // that chapter's recipes); recipes tick in any number.
  const [selectedChapter, setSelectedChapter] = useState<string | null>(null);
  /** Something is ticked in Organize, so the floating bar carries its actions. */
  const ticked = organizing && (selected.length > 0 || selectedChapter !== null);
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const fabRef = useRef<HTMLDivElement | null>(null);
  // A chapter about to be made (Add's "Chapter", or Move to's "New
  // chapter"): the ids before it, so the one it makes can be opened, and the
  // keyboard already up for its name (lib/keyboardHandoff.ts).
  const awaitingNewChapter = useRef<{ before: Set<string>; keyboard: ReturnType<typeof holdKeyboard> } | null>(null);
  const expectNewChapter = () => {
    awaitingNewChapter.current = { before: new Set(sections.map((section) => section.id)), keyboard: holdKeyboard() };
  };

  // Covers the whole screen, the gift banner above the top bar included
  // (Amelia, 2026-12-03). The sheet's first row is the top bar's height, and
  // the page count rises from the bar to the top of the screen with it
  // (`html[data-pages-lift]`), so "Pages" sits left of the count and the X
  // on the right. It still grows out of the count (print.css,
  // `html[data-pages-view]`); the bottom tools step aside too.
  useLayoutEffect(() => {
    if (!open) return;
    // The count is measured in its tab shape (wider than the closed pill),
    // so the sheet starts exactly the tab's width.
    document.documentElement.setAttribute("data-pages-view", "");
    const bar = document.querySelector<HTMLElement>(".recipe-mobile-topbar");
    if (bar) {
      const box = bar.getBoundingClientRect();
      setBarHeight(box.height);
    }
    const count = bar?.querySelector<HTMLElement>(".recipe-deck-page-count__button");
    if (count) {
      const box = count.getBoundingClientRect();
      const width = window.innerWidth;
      setTab({
        scale: Math.min(1, Math.max(0.05, box.width / width)),
        shift: box.left + box.width / 2 - width / 2,
      });
    }
    const lift = bar ? Math.round(bar.getBoundingClientRect().top) : 0;
    const countBox = bar?.querySelector<HTMLElement>(".recipe-mobile-topbar__count")?.getBoundingClientRect();
    if (lift > 0 && countBox) {
      const root = document.documentElement;
      root.style.setProperty("--rp-pages-lift", `${lift}px`);
      root.style.setProperty("--rp-pages-count-top", `${countBox.top}px`);
      root.style.setProperty("--rp-pages-count-h", `${countBox.height}px`);
      root.setAttribute("data-pages-lift", "");
    }
  }, [open]);

  // Closing plays the opening backwards, back into the tab, before it goes.
  // The motion is CSS; this only keeps the sheet mounted until it ends.
  useEffect(() => {
    if (!leaving) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setShown(false), reduce ? 0 : CLOSE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  // Closing starts its animation at once and tells the page a frame later.
  // The page's re-render is long enough to hold the screen still for a
  // moment; this way the shrink is already running on the compositor while
  // it happens, instead of waiting behind it.
  const closeRequested = useRef(false);
  const requestClose = useCallback(() => {
    if (closeRequested.current) return;
    closeRequested.current = true;
    viewRef.current?.classList.add("is-closing");
    scrimRef.current?.classList.add("is-closing");
    document.documentElement.setAttribute("data-pages-view", "closing");
    requestAnimationFrame(() => window.setTimeout(onClose, 0));
  }, [onClose]);
  useEffect(() => {
    if (open) closeRequested.current = false;
  }, [open]);

  useEffect(() => {
    if (!open) {
      setSettled(false);
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timer = window.setTimeout(() => setSettled(true), reduce ? 0 : OPEN_MS);
    return () => window.clearTimeout(timer);
  }, [open]);

  // "" while open; "closing" while it shrinks back, when the top bar comes
  // back to full strength but the count stays the sheet's tab.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (!shown) {
      root.removeAttribute("data-pages-view");
      clearPagesLift();
      return;
    }
    root.setAttribute("data-pages-view", open ? "" : "closing");
  }, [open, shown]);
  useEffect(
    () => () => {
      document.documentElement.removeAttribute("data-pages-view");
      clearPagesLift();
    },
    [],
  );
  // Organize is a different mode, so it looks like one (Amelia, 2026-12-03):
  // the sheet and the tab it grows from both take its tint (print.css).
  useEffect(() => {
    const root = document.documentElement;
    if (organizing) root.setAttribute("data-pages-organizing", "");
    else root.removeAttribute("data-pages-organizing");
    return () => root.removeAttribute("data-pages-organizing");
  }, [organizing]);

  // Columns from the width: three on a phone, more on a tablet. Measured
  // before the first paint: measured after it, the grid painted at a guessed
  // size and then jumped, mid-animation.
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    if (!open || !scroller) return;
    const measure = () => {
      const width = scroller.clientWidth - 32;
      const next = Math.max(3, Math.floor((width + GAP) / (MIN_TILE + 44 + GAP)));
      setCols(next);
      setTileW(Math.floor((width - GAP * (next - 1)) / next));
      setMeasured(true);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(scroller);
    return () => observer.disconnect();
  }, [open, scroller]);

  // Opens on the page in view, once the grid is at its real size, and
  // before it's painted, so it never shows the top and then jumps.
  const scrolledToCurrent = useRef(false);
  useLayoutEffect(() => {
    if (!open) {
      scrolledToCurrent.current = false;
      setMeasured(false);
      return;
    }
    if (!scroller || !measured || scrolledToCurrent.current) return;
    scrolledToCurrent.current = true;
    const current = scroller.querySelector<HTMLElement>("[aria-current='page']");
    if (current) scroller.scrollTop = Math.max(0, current.offsetTop - scroller.clientHeight / 3);
  }, [open, scroller, measured]);

  useEffect(() => {
    if (!open) {
      setSelected([]);
      setOrganizeOn(false);
      setOpenChapter(null);
      setAddMenuOpen(false);
      awaitingNewChapter.current?.keyboard.handTo(null);
      awaitingNewChapter.current = null;
    }
  }, [open]);
  useEffect(() => {
    if (!organizing) {
      setSelected([]);
      setSelectedChapter(null);
      setMoveAt(null);
    }
  }, [organizing]);

  // The chapter Add just made opens, with its name ready to type over.
  useEffect(() => {
    const awaiting = awaitingNewChapter.current;
    if (!awaiting) return;
    const made = sections.find((section) => !awaiting.before.has(section.id));
    if (!made) return;
    awaitingNewChapter.current = null;
    setOpenChapter(made.id);
    // The opened chapter, and its name field, are drawn a render or two
    // later; waiting one frame found nothing, so the name never opened.
    let frames = 0;
    const handOver = () => {
      const field = document.querySelector<HTMLInputElement>(`.recipe-pages-view__chapter-title[data-chapter-name-input="${made.id}"]`);
      if (field || frames++ > 30) awaiting.keyboard.handTo(field);
      else requestAnimationFrame(handOver);
    };
    requestAnimationFrame(handOver);
  }, [sections]);

  // A recipe that's been deleted leaves the selection with it.
  useEffect(() => {
    setSelected((current) => {
      const next = current.filter((id) => navItems.some((nav) => nav.kind === "recipe" && nav.recipeId === id));
      return next.length === current.length ? current : next;
    });
  }, [navItems]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      // Not an Escape a dialog over the panel already took (the example
      // cookbook, from the Design your cookbook section).
      if (event.key === "Escape" && !event.defaultPrevented) requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, requestClose]);

  const pressChapter = useLongPress<string>((point, sectionId) => onChapterMenu?.(point, sectionId));

  // Press and hold a recipe (or a chapter's card) to drag it. Its own touch listeners,
  // not React's, so the scroll can be held still once a drag has begun.
  const dragState = useRef<{
    id: string;
    /** A recipe page, or a chapter's board card (Organize on the board). */
    kind: "recipe" | "chapter";
    tile: HTMLElement;
    startX: number;
    startY: number;
    timer: number | null;
    live: boolean;
    raf: number;
    x: number;
    y: number;
    /** What the finger first touched. Its touches keep coming to it even
     * once it has left the page, so the drag listens there. */
    source: EventTarget;
    /** Counting down to back out of the chapter. */
    backTimer: number | null;
    /** The tile is a copy carried over the board: its own left with its chapter. */
    ghost: boolean;
  } | null>(null);
  const dropRef = useRef(drop);
  dropRef.current = drop;
  const reorderRef = useRef({ onReorderRecipe, onReorderChapter, itemIdsForSection, sectionOfNav, navItems, sections });
  reorderRef.current = { onReorderRecipe, onReorderChapter, itemIdsForSection, sectionOfNav, navItems, sections };
  useEffect(() => {
    if (!open || !arranging || !scroller) return;
    const targetAt = (x: number, y: number, kind: "recipe" | "chapter") => {
      const hit = document.elementFromPoint(x, y);
      if (kind === "chapter") {
        const card = hit?.closest<HTMLElement>("[data-drag-chapter]");
        if (!card) return null;
        const box = card.getBoundingClientRect();
        return { chapterId: card.dataset.dragChapter!, after: x > box.left + box.width / 2 };
      }
      if (hit?.closest("[data-drag-back]")) return { back: true };
      // A chapter's card on the board takes a recipe in, at its end.
      const into = hit?.closest<HTMLElement>("[data-drag-chapter]");
      if (into) return { intoChapter: into.dataset.dragChapter! };
      const tile = hit?.closest<HTMLElement>("[data-drop-recipe]");
      if (tile) {
        const box = tile.getBoundingClientRect();
        // Organize's rows stack, so above or below; the grid's tiles sit side by side.
        const after =
          tile.dataset.dropAxis === "y" ? y > box.top + box.height / 2 : x > box.left + box.width / 2;
        return { recipeId: tile.dataset.dropRecipe!, after };
      }
      const head = hit?.closest<HTMLElement>("[data-drop-section]");
      if (head) return { sectionId: head.dataset.dropSection! };
      return hit ? besideTile(hit, x, y) : null;
    };
    // Empty space around the recipes, as the desktop organizer takes it: past
    // the last one is the end, a gap between two is the nearer one's side.
    // Before this a drop there snapped back (2026-12-22 recording).
    const besideTile = (hit: Element, x: number, y: number) => {
      const held = dragState.current;
      const tiles = Array.from(scroller.querySelectorAll<HTMLElement>("[data-drop-recipe]"));
      const end = tiles[tiles.length - 1];
      const group = end?.closest(".recipe-pages-view__group");
      if (!held || !end || !group) return null;
      // Below the recipes counts only when nothing else is listed there.
      const below =
        !group.nextElementSibling && scroller.contains(hit) && y > group.getBoundingClientRect().bottom;
      if (!group.contains(hit) && !below) return null;
      // Over the spot it was lifted from: it stays.
      if (hit.closest("li")?.contains(held.tile)) return null;
      const others = tiles
        .filter((tile) => tile.dataset.dropRecipe !== held.id)
        .map((tile) => ({ id: tile.dataset.dropRecipe!, box: tile.getBoundingClientRect() }));
      const last = others[others.length - 1];
      if (!last) return null;
      if (y > last.box.bottom || (y >= last.box.top && x > last.box.right)) {
        return end.dataset.dropRecipe === held.id ? null : { recipeId: last.id, after: true };
      }
      const distance = ({ box }: (typeof others)[number]) =>
        Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
      const near = others.reduce((best, tile) => (distance(tile) < distance(best) ? tile : best));
      return { recipeId: near.id, after: x > near.box.left + near.box.width / 2 };
    };
    const autoScroll = () => {
      const state = dragState.current;
      if (!state?.live) return;
      const box = scroller.getBoundingClientRect();
      const edge = 56;
      if (state.y < box.top + edge) scroller.scrollTop -= 8;
      else if (state.y > box.bottom - edge) scroller.scrollTop += 8;
      state.raf = requestAnimationFrame(autoScroll);
    };
    // Held over the back arrow, a recipe leaves its chapter for the board,
    // where every chapter's card takes it in. The chapter's grid goes, and
    // the tile with it, so a copy of the tile carries on under the finger.
    const springBack = (state: NonNullable<typeof dragState.current>) => {
      state.backTimer = null;
      if (dragState.current !== state || state.ghost) return;
      const box = state.tile.getBoundingClientRect();
      const dx = state.x - state.startX;
      const dy = state.y - state.startY;
      const ghost = state.tile.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-drop-recipe");
      ghost.style.cssText = `position:fixed;left:${box.left - dx}px;top:${box.top - dy}px;width:${box.width}px;margin:0;z-index:1000;pointer-events:none;transform:translate(${dx}px, ${dy}px);`;
      state.tile.style.transform = "";
      state.tile.classList.remove("is-dragging");
      document.body.appendChild(ghost);
      state.tile = ghost;
      state.ghost = true;
      setDrop(null);
      setSelected([]);
      setOpenChapter(null);
      scroller.scrollTop = 0;
    };
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const card = (event.target as Element | null)?.closest<HTMLElement>("[data-drag-chapter]");
      const tile = card ?? (event.target as Element | null)?.closest<HTMLElement>("[data-drop-recipe]");
      if (!touch || !tile || event.touches.length !== 1) return;
      const state = {
        id: card ? card.dataset.dragChapter! : tile.dataset.dropRecipe!,
        kind: (card ? "chapter" : "recipe") as "recipe" | "chapter",
        tile,
        startX: touch.clientX,
        startY: touch.clientY,
        timer: null as number | null,
        live: false,
        raf: 0,
        x: touch.clientX,
        y: touch.clientY,
        source: event.target ?? scroller,
        backTimer: null as number | null,
        ghost: false,
      };
      state.source.addEventListener("touchmove", onMove as EventListener, { passive: false });
      state.source.addEventListener("touchend", onEnd as EventListener, { passive: false });
      state.source.addEventListener("touchcancel", onCancel);
      state.timer = window.setTimeout(() => {
        if (cookbookMode && !askStudioRef.current("chapters")) {
          finish(false);
          return;
        }
        state.live = true;
        tile.classList.add("is-dragging");
        setDragging(state.id);
        state.raf = requestAnimationFrame(autoScroll);
        if (organizingRef.current) return;
        // Held in Pages: into Organize, where dragging lives. Its hint comes
        // in and the "Add cover" tiles go, so the page shifts; move where the
        // drag counts from by the same amount, so it stays under the finger.
        const before = tile.getBoundingClientRect();
        setOrganizeOn(true);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (dragState.current !== state) return;
            const shifted = tile.style.transform;
            tile.style.transform = "";
            const after = tile.getBoundingClientRect();
            tile.style.transform = shifted;
            state.startX += after.left - before.left;
            state.startY += after.top - before.top;
            tile.style.transform = `translate(${state.x - state.startX}px, ${state.y - state.startY}px)`;
          }),
        );
      }, DRAG_HOLD_MS);
      dragState.current = state;
    };
    const onMove = (event: TouchEvent) => {
      const state = dragState.current;
      const touch = event.touches[0];
      if (!state || !touch) return;
      state.x = touch.clientX;
      state.y = touch.clientY;
      if (!state.live) {
        // Moved before the hold: it's a scroll.
        if (Math.hypot(touch.clientX - state.startX, touch.clientY - state.startY) > 10) finish(false);
        return;
      }
      event.preventDefault();
      state.tile.style.transform = `translate(${touch.clientX - state.startX}px, ${touch.clientY - state.startY}px)`;
      const target = targetAt(touch.clientX, touch.clientY, state.kind);
      if (target?.back) {
        state.backTimer ??= window.setTimeout(() => springBack(state), BACK_HOLD_MS);
      } else if (state.backTimer) {
        window.clearTimeout(state.backTimer);
        state.backTimer = null;
      }
      setDrop(target && target.recipeId !== state.id && target.chapterId !== state.id ? target : null);
    };
    const finish = (commit: boolean) => {
      const state = dragState.current;
      dragState.current = null;
      if (!state) return;
      if (state.timer) window.clearTimeout(state.timer);
      if (state.backTimer) window.clearTimeout(state.backTimer);
      state.source.removeEventListener("touchmove", onMove as EventListener);
      state.source.removeEventListener("touchend", onEnd as EventListener);
      state.source.removeEventListener("touchcancel", onCancel);
      cancelAnimationFrame(state.raf);
      state.tile.style.transform = "";
      state.tile.classList.remove("is-dragging");
      if (state.ghost) state.tile.remove();
      setDragging(null);
      const target = dropRef.current;
      setDrop(null);
      if (!commit || !state.live || !target) return;
      const {
        onReorderRecipe: reorder,
        onReorderChapter: reorderChapter,
        itemIdsForSection: idsOf,
        sectionOfNav: sectionOf,
        navItems: navs,
        sections: book,
      } = reorderRef.current;
      if (state.kind === "chapter") {
        if (!target.chapterId) return;
        // Placed before the chapter it lands in front of, or at the end.
        const order = book.filter((section) => section.title?.trim() && section.id !== state.id).map((section) => section.id);
        const at = order.indexOf(target.chapterId);
        if (at === -1) return;
        reorderChapter(state.id, order[at + (target.after ? 1 : 0)] ?? null);
        return;
      }
      if (target.intoChapter) {
        const ids = idsOf(target.intoChapter).filter((id) => id !== state.id);
        reorder(state.id, target.intoChapter, ids.length);
        return;
      }
      if (target.sectionId) {
        reorder(state.id, target.sectionId, 0);
        return;
      }
      const onto = navs.find((nav) => nav.kind === "recipe" && nav.recipeId === target.recipeId);
      const sectionId = onto ? sectionOf(onto) : null;
      if (!sectionId || !target.recipeId) return;
      const ids = idsOf(sectionId).filter((id) => id !== state.id);
      const at = ids.indexOf(target.recipeId);
      if (at === -1) return;
      reorder(state.id, sectionId, at + (target.after ? 1 : 0));
    };
    const onEnd = (event: TouchEvent) => {
      if (dragState.current?.live) event.preventDefault();
      finish(true);
    };
    const onCancel = () => finish(false);
    scroller.addEventListener("touchstart", onStart, { passive: true });
    return () => {
      scroller.removeEventListener("touchstart", onStart);
      finish(false);
    };
  }, [open, arranging, scroller]);

  if (!shown) return null;

  // Group the book: the front matter, then each chapter (or the recipes in no
  // chapter) under its heading, then the back cover.
  const named = sections.filter((section) => section.title?.trim());
  const groups: Group[] = [];
  // A missing cover, dedication or contents page is put back from the list:
  // it's a page, not something to organize.
  const missing = cookbookMode && !organizeOn ? [...missingBookPages] : [];
  const groupFor = (nav: NavItem): { key: string; sectionId: string | null; heading: string | null } => {
    if (!cookbookMode) return { key: "all", sectionId: null, heading: null };
    if (nav.kind === "toc" || (nav.kind === "cover" && coverSideOf(nav) !== "back")) {
      return { key: "front", sectionId: null, heading: null };
    }
    if (nav.kind === "cover") return { key: "back", sectionId: null, heading: null };
    const sectionId = sectionOfNav(nav);
    const section = sectionId ? sections.find((entry) => entry.id === sectionId) : undefined;
    const title = section?.title?.trim();
    if (sectionId && title) return { key: sectionId, sectionId, heading: title };
    return { key: "loose", sectionId: sectionId ?? null, heading: named.length > 0 ? NOT_IN_A_CHAPTER_LABEL : null };
  };
  navItems.forEach((nav, index) => {
    if (!sheets[nav.sheetIndex]) return;
    const at = groupFor(nav);
    let group = groups[groups.length - 1];
    if (!group || group.key !== at.key) {
      group = { key: at.key, sectionId: at.sectionId, heading: at.heading, tiles: [] };
      groups.push(group);
    }
    if (at.key === "front" || at.key === "back") {
      const order = frontOrder(nav);
      missing
        .filter((page) => SLOT_ORDER[page] < order)
        .forEach((page) => {
          missing.splice(missing.indexOf(page), 1);
          group.tiles.push({ add: page });
        });
    }
    group.tiles.push({ nav, index });
  });
  // An empty chapter still has a heading to drop onto, in book order.
  named.forEach((section) => {
    if (groups.some((group) => group.key === section.id)) return;
    const backAt = groups.findIndex((group) => group.key === "back");
    const empty: Group = { key: section.id, sectionId: section.id, heading: section.title!.trim(), tiles: [] };
    if (backAt === -1) groups.push(empty);
    else groups.splice(backAt, 0, empty);
  });
  if (missing.length) {
    const last = groups.find((group) => group.key === "back") ?? (() => {
      const back: Group = { key: "back", sectionId: null, heading: null, tiles: [] };
      groups.push(back);
      return back;
    })();
    missing.forEach((page) => last.tiles.push({ add: page }));
  }

  // Inside the tile's border: scaled to the tile's outside, a page ran under
  // its right and bottom edges.
  const pageW = tileW - 2 * FRAME_BORDER;
  const scale = pageW / pageDims.w;
  const tileH = Math.round(pageW * (pageDims.h / pageDims.w)) + 2 * FRAME_BORDER;
  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((entry) => entry !== id) : [...current, id]));
  const destinations = moveAt
    ? recipeMoveDestinations(selected, sections, itemIdsForSection, (itemId) => {
        const nav = navItems.find((entry) => entry.kind === "recipe" && entry.recipeId === itemId);
        const sectionId = nav ? sectionOfNav(nav) : null;
        return sectionId ? sections.find((section) => section.id === sectionId)?.title?.trim() : undefined;
      })
    : [];

  // Board view (Amelia, 2026-11-30): once a book has chapters, the page list
  // shows each chapter as a card, the way a Pinterest board shows its
  // sections: a mosaic of its first pages, its name and how many recipes.
  // Covers, contents and recipes in no chapter stay pages. A card opens the
  // chapter's own grid, where its recipes are seen and arranged.
  // In Organize too: on the board it reorders chapters (Amelia, 2026-11-30).
  const boards = cookbookMode && named.length > 0;
  const isChapter = (group: Group) => Boolean(group.sectionId && group.key === group.sectionId && group.heading);
  const openGroup = openChapter ? groups.find((group) => group.key === openChapter && isChapter(group)) : undefined;
  type Block = { kind: "group"; group: Group } | { kind: "chapters"; groups: Group[] };
  const blocks: Block[] = [];
  groups.forEach((group) => {
    if (boards && isChapter(group)) {
      const last = blocks[blocks.length - 1];
      if (last?.kind === "chapters") last.groups.push(group);
      else blocks.push({ kind: "chapters", groups: [group] });
    } else {
      blocks.push({ kind: "group", group });
    }
  });
  const recipeIdsOf = (group: Group) =>
    Array.from(
      new Set(
        group.tiles.flatMap((tile) => ("nav" in tile && tile.nav.kind === "recipe" ? [tile.nav.recipeId] : [])),
      ),
    );
  const recipeCountLabel = (group: Group) => {
    const count = recipeIdsOf(group).length;
    return count === 1 ? "1 recipe" : `${count} recipes`;
  };
  // A chapter card is the size of a page tile, in the same columns as the
  // pages (Amelia, 2026-11-30: "basically the size of the pages"); its mosaic
  // is a 2×2 of page thumbnails inside that.
  const cellW = Math.max(0, (tileW - 2 * FRAME_BORDER - MOSAIC_GAP) / 2);
  const cellH = Math.round(cellW * (pageDims.h / pageDims.w));
  const cellScale = cellW / pageDims.w;
  const thumbFor = (nav: NavItem, pageScale: number) => (
    <ScaledPage
      sheet={sheets[nav.sheetIndex]}
      isLastSheet={nav.sheetIndex === sheets.length - 1}
      activeSlotIndex={nav.slotIndex}
      activeSide="front"
      scale={pageScale}
      size={previewCardSize}
      preset={preset}
      template={template}
      fontScale={fontScale}
      pageLooks={pageLooks}
      sampleLines={sampleLines}
      photoScale={photoScale}
      doubleSided={doubleSided}
      showDescription={showDescription}
      showCutLines={false}
      showDecoration={false}
      cookbookMode={cookbookMode}
    />
  );
  const renderChapterCards = (chapterGroups: Group[]) => (
    <div key={`chapters-${chapterGroups[0]!.key}`} className="recipe-pages-view__group">
      <div className="recipe-pages-view__heading">
        <h3>Chapters</h3>
      </div>
      <ol className="recipe-pages-view__boards" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
        {chapterGroups.map((group) => {
          // The first page of each of its first four recipes; a chapter with
          // none yet shows its opener.
          const seen = new Set<string>();
          const firsts: NavItem[] = [];
          group.tiles.forEach((tile) => {
            if (!("nav" in tile) || tile.nav.kind !== "recipe" || seen.has(tile.nav.recipeId)) return;
            seen.add(tile.nav.recipeId);
            firsts.push(tile.nav);
          });
          const opener = group.tiles.find((tile) => "nav" in tile && tile.nav.kind !== "recipe");
          const shown = firsts.length > 0 ? firsts.slice(0, 4) : opener && "nav" in opener ? [opener.nav] : [];
          const picked = selectedChapter === group.key;
          const dropHere = drop?.chapterId === group.key;
          return (
            <li
              key={group.key}
              className={`${dropHere ? (drop?.after ? "is-drop-after" : "is-drop-before") : ""} ${
                dragging === group.key ? "is-dragging-source" : ""
              }`}
            >
              <button
                type="button"
                className={`recipe-pages-view__board rp-long-press ${picked ? "is-selected" : ""} ${
                  drop?.intoChapter === group.key ? "is-drop-target" : ""
                }`}
                // Organize: hold to drag the chapter into place, tap to tick it.
                data-drag-chapter={cookbookMode ? group.key : undefined}
                aria-pressed={organizing ? picked : undefined}
                onClick={() => {
                  if (organizing) {
                    setSelected([]);
                    setSelectedChapter(picked ? null : group.key);
                    return;
                  }
                  setOpenChapter(group.key);
                  if (scroller) scroller.scrollTop = 0;
                }}
              >
                {organizing && (
                  <span className={`recipe-pages-view__board-check ${picked ? "is-checked" : ""}`} aria-hidden>
                    {picked && <CheckIcon size={ICON_SIZE.sm} />}
                  </span>
                )}
                {/* As many cells as it has pages, up to four, never an empty
                    one (Amelia, 2026-12-03): one page fills the card, two sit
                    side by side, three are one tall and two stacked. A tall
                    cell draws its page at full size, its left side showing. */}
                <span
                  className="recipe-pages-view__mosaic"
                  data-count={Math.max(shown.length, 1)}
                  style={{ height: cellH * 2 + MOSAIC_GAP + 2 * FRAME_BORDER }}
                >
                  {(shown.length > 0 ? shown : [null]).map((nav, slot) => (
                    <span key={slot} className="recipe-pages-view__mosaic-cell">
                      {nav && (
                        <LazyThumb root={scroller} ready={settled}>
                          {thumbFor(nav, shown.length === 4 || (shown.length === 3 && slot > 0) ? cellScale : scale)}
                        </LazyThumb>
                      )}
                    </span>
                  ))}
                </span>
                <span className="recipe-pages-view__board-name">{group.heading}</span>
                <span className="recipe-pages-view__board-count">{recipeCountLabel(group)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
  const renderGroup = (group: Group) => (
          <div key={group.key} className="recipe-pages-view__group">
            {group.heading && (
              <div
                className={`recipe-pages-view__heading rp-long-press ${
                  drop?.sectionId && drop.sectionId === group.sectionId ? "is-drop-target" : ""
                }`}
                data-drop-section={group.sectionId ?? undefined}
                {...(organizing && group.sectionId && group.key !== "loose" && onChapterMenu
                  ? pressChapter(group.sectionId)
                  : {})}
              >
                {organizing && group.sectionId && group.key !== "loose" ? (
                  <ChapterNameInput
                    data-chapter-name-input={group.sectionId}
                    className="recipe-pages-view__chapter-name"
                    value={sections.find((section) => section.id === group.sectionId)?.title ?? ""}
                    placeholder="Chapter name"
                    aria-label="Chapter name"
                    onRename={(value) => onRenameChapter(group.sectionId!, value)}
                  />
                ) : (
                  <h3>{group.heading}</h3>
                )}
                {organizing && group.sectionId && group.key !== "loose" && onChapterMenu && (
                  <button
                    type="button"
                    className="icon-button icon-button--bare recipe-pages-view__chapter-more"
                    aria-label={`Actions for ${group.heading}`}
                    onClick={(event) => {
                      const box = event.currentTarget.getBoundingClientRect();
                      onChapterMenu({ x: box.right - 200, y: box.bottom + 4 }, group.sectionId!);
                    }}
                  >
                    <MoreHorizontalIcon size={ICON_SIZE.md} />
                  </button>
                )}
              </div>
            )}
            {group.tiles.length === 0 ? (
              <p className="recipe-pages-view__empty" data-drop-section={group.sectionId ?? undefined}>
                {organizing ? "Drag a recipe here." : "No recipes yet."}
              </p>
            ) : (
              <ol className="recipe-pages-view__grid" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
                {group.tiles.map((tile) => {
                  if ("add" in tile) {
                    return (
                      <li key={`add-${tile.add}`}>
                        <button
                          type="button"
                          className="recipe-pages-view__add"
                          style={{ height: tileH }}
                          onClick={() => onAddBookPage(tile.add)}
                        >
                          <PlusIcon size={ICON_SIZE.sm} />
                          {BOOK_PAGE_ADD_LABEL[tile.add]}
                        </button>
                      </li>
                    );
                  }
                  const { nav, index } = tile;
                  const sheet = sheets[nav.sheetIndex];
                  const isRecipe = nav.kind === "recipe";
                  const picked = isRecipe && selected.includes(nav.recipeId);
                  const dropHere = isRecipe && drop?.recipeId === nav.recipeId;
                  return (
                    <li
                      key={`${nav.kind}-${nav.recipeId}-${nav.sheetIndex}-${nav.slotIndex}`}
                      className={`${dropHere ? (drop?.after ? "is-drop-after" : "is-drop-before") : ""} ${
                        dragging === nav.recipeId ? "is-dragging-source" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className={`recipe-pages-view__page rp-long-press ${picked ? "is-selected" : ""}`}
                        aria-current={index === currentNavIndex ? "page" : undefined}
                        data-drop-recipe={arranging && isRecipe ? nav.recipeId : undefined}
                        onClick={() => {
                          // In Organize a tap ticks (a page that can't be
                          // ticked stays put), as on Pinterest.
                          if (organizing) {
                            if (isRecipe) {
                              setSelectedChapter(null);
                              toggle(nav.recipeId);
                            }
                            return;
                          }
                          onClose();
                          onGoToPage(index);
                        }}
                      >
                        <span className="recipe-pages-view__frame" style={{ height: tileH }}>
                          <LazyThumb root={scroller} ready={settled}>
                            <ScaledPage
                              sheet={sheet}
                              isLastSheet={nav.sheetIndex === sheets.length - 1}
                              activeSlotIndex={nav.slotIndex}
                              activeSide="front"
                              scale={scale}
                              size={previewCardSize}
                              preset={preset}
                              template={template}
                              fontScale={fontScale}
                              pageLooks={pageLooks}
                              sampleLines={sampleLines}
                              photoScale={photoScale}
                              doubleSided={doubleSided}
                              showDescription={showDescription}
                              showCutLines={false}
                              showDecoration={false}
                              cookbookMode={cookbookMode}
                            />
                          </LazyThumb>
                        </span>
                        <span className="recipe-pages-view__label">{nav.label}</span>
                      </button>
                      {organizing && isRecipe && (
                        <button
                          type="button"
                          className={`recipe-pages-view__check ${picked ? "is-checked" : ""}`}
                          aria-pressed={picked}
                          aria-label={`Select ${nav.label}`}
                          onClick={() => toggle(nav.recipeId)}
                        >
                          {picked && <CheckIcon size={ICON_SIZE.sm} />}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
  );
  const renderBlock = (block: Block) =>
    block.kind === "chapters" ? renderChapterCards(block.groups) : renderGroup(block.group);

  return (
    <>
    {/* Everything outside the sheet dims and closes it when tapped, so the
        sheet is plainly what to look at. */}
    <button
      ref={scrimRef}
      type="button"
      className={`recipe-pages-view__scrim no-print ${open ? "" : "is-closing"}`}
      aria-label="Close pages"
      onClick={requestClose}
    />
    <section
      ref={viewRef}
      className={`recipe-pages-view no-print ${open ? "" : "is-closing"}`}
      style={
        {
          "--rp-tab-scale": tab.scale,
          "--rp-tab-shift": `${tab.shift}px`,
        } as CSSProperties
      }
      aria-label="Pages"
    >
      {/* Organize takes over the header (Amelia, 2026-12-03): its title and
          Done come down from the top in place of Pages and the X, and go
          back up when Done is tapped. Both rows stay mounted so either way
          animates; the one not in use is hidden from taps and screen readers. */}
      <div className="recipe-pages-view__head" style={{ minHeight: barHeight || undefined }}>
        <div className={`recipe-pages-view__head-row ${organizing ? "is-out-down" : ""}`} aria-hidden={organizing || undefined}>
          <h2 className="recipe-pages-view__title">Pages</h2>
          <button type="button" className="icon-close-btn" aria-label="Close pages" onClick={requestClose}>
            <XIcon size={ICON_SIZE.md} />
          </button>
        </div>
        {cookbookMode && (
          <div className={`recipe-pages-view__head-row ${organizing ? "" : "is-out-up"}`} aria-hidden={!organizing || undefined}>
            <h2 className="recipe-pages-view__title">Organize</h2>
            <button
              type="button"
              className="icon-close-btn recipe-pages-view__done"
              aria-label="Done organizing"
              onClick={() => setOrganizeOn(false)}
            >
              <CheckIcon size={ICON_SIZE.md} />
            </button>
          </div>
        )}
      </div>
      {!organizing && bookStatus ? <div className="recipe-pages-view__status">{bookStatus}</div> : null}
      {organizing && (
        <p className="recipe-pages-view__hint">
          {boards && !openGroup
            ? "Drag to reorder, or select one to delete it."
            : "Drag to reorder, or select to move into a chapter."}
        </p>
      )}
      <div ref={setScroller} className="recipe-pages-view__scroll">
        {cookbookMode && !organizing && !openGroup && <BookDesignerIntro className="book-designer--pages" />}
        {openGroup ? (
          <div className="recipe-pages-view__chapter-view">
            <div className="recipe-pages-view__chapter-bar">
              <button
                type="button"
                className={`icon-button icon-button--bare ${drop?.back ? "is-drop-target" : ""}`}
                aria-label="Back to all pages"
                data-drag-back
                onClick={() => {
                  setOpenChapter(null);
                  setSelected([]);
                  if (scroller) scroller.scrollTop = 0;
                }}
              >
                <ChevronLeftIcon size={ICON_SIZE.md} />
              </button>
              {/* The chapter's name, typed over in place. */}
              <ChapterNameInput
                data-chapter-name-input={openGroup.sectionId!}
                className="recipe-pages-view__chapter-title"
                value={sections.find((section) => section.id === openGroup.sectionId)?.title ?? ""}
                placeholder="Chapter name"
                aria-label="Chapter name"
                onRename={(value) => onRenameChapter(openGroup.sectionId!, value)}
              />
              <span className="recipe-pages-view__board-count">{recipeCountLabel(openGroup)}</span>
            </div>
            {renderGroup({ ...openGroup, heading: null })}
          </div>
        ) : blocks.map((block) => (
          renderBlock(block)
        ))}
      </div>
      {/* The floating bar (Amelia, 2026-11-30, reworked 2026-12-03): Add
          stays in it in Organize too, and anything ticked brings its actions
          into the same bar instead of a second one. Organize's Done is in
          the header, in place of the X (Amelia, 2026-12-03). */}
      {cookbookMode && (
        <div className="recipe-pages-view__fab" ref={fabRef}>
          {/* Always there, Organize included; just its + while something is
              ticked, so the ticked things' actions fit beside it. */}
          <button
            type="button"
            className={`recipe-pages-view__fab-button${ticked ? " recipe-pages-view__fab-button--icon" : ""}`}
            aria-label={ticked ? "Add" : undefined}
            aria-haspopup="menu"
            aria-expanded={addMenuOpen}
            onClick={() => setAddMenuOpen((value) => !value)}
          >
            <PlusIcon size={ICON_SIZE.md} />
            {!ticked && "Add"}
          </button>
          {organizing && selectedChapter ? (
            <>
              <button
                type="button"
                className="recipe-pages-view__fab-button recipe-pages-view__fab-button--danger"
                aria-label="Delete chapter"
                onClick={() => {
                  onDeleteChapter(selectedChapter);
                  setSelectedChapter(null);
                }}
              >
                <TrashIcon size={ICON_SIZE.md} />
              </button>
            </>
          ) : organizing && selected.length > 0 ? (
            <>
              <button
                type="button"
                className="recipe-pages-view__fab-button recipe-pages-view__fab-button--danger"
                aria-label="Delete"
                // The selection stays until they're gone: cancelling the
                // confirm keeps what was ticked.
                onClick={() => onDeleteRecipes(selected)}
              >
                <TrashIcon size={ICON_SIZE.md} />
              </button>
              {/* Outlined (Amelia, 2026-12-03). The tiles' own ticks say
                  what's picked, so the bar doesn't count them. */}
              <button
                type="button"
                className="recipe-pages-view__fab-button recipe-pages-view__fab-button--outline"
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  // Opens upward from the bar, so it never covers the bar.
                  const bar = fabRef.current?.getBoundingClientRect() ?? box;
                  setMoveAt({ x: box.right, y: box.top, above: bar.top - 8 });
                }}
              >
                Move to
              </button>
            </>
          ) : null}
          {!organizing && (
            <button type="button" className="recipe-pages-view__fab-button" onClick={() => setOrganizeOn(true)}>
              <GripIcon size={ICON_SIZE.md} />
              {/* No crown: Organize opens for everyone, and a change in it
                  is what asks for Studio (Amelia, 2026-12-11). */}
              <span className="inline-flex items-center gap-1">Organize</span>
            </button>
          )}
          {addMenuOpen && (
            <AnchoredMenu
              anchorRef={fabRef}
              onClose={() => setAddMenuOpen(false)}
              label="Add"
              className="recipe-pages-view__add-menu"
            >
              <button
                type="button"
                role="menuitem"
                className="cp-menu__item"
                onClick={() => {
                  setAddMenuOpen(false);
                  if (openGroup?.sectionId) onAddToChapter(openGroup.sectionId, "new");
                  else onAddRecipe();
                }}
              >
                <PlusIcon size={ICON_SIZE.sm} />
                {addRecipeLabel ?? (openGroup?.sectionId ? "New recipe" : "Recipe")}
              </button>
              {/* In a chapter, one the book already has, as its own item rather
                  than a switch inside the add dialog (Amelia, 2026-12-03). Only
                  when there's one outside this chapter to bring in. */}
              {openGroup?.sectionId &&
                navItems.some((nav) => nav.kind === "recipe" && sectionOfNav(nav) !== openGroup.sectionId) && (
                  <button
                    type="button"
                    role="menuitem"
                    className="cp-menu__item"
                    onClick={() => {
                      setAddMenuOpen(false);
                      onAddToChapter(openGroup.sectionId!, "book");
                    }}
                  >
                    <MoveToSectionIcon size={ICON_SIZE.sm} />
                    Existing recipe
                  </button>
                )}
              <button
                type="button"
                role="menuitem"
                className="cp-menu__item"
                onClick={() => {
                  setAddMenuOpen(false);
                  // The new chapter opens, its name ready to type.
                  expectNewChapter();
                  onAddChapter();
                }}
              >
                <BookIcon size={ICON_SIZE.sm} />
                Chapter
              </button>
              <button
                type="button"
                role="menuitem"
                className="cp-menu__item"
                onClick={() => {
                  setAddMenuOpen(false);
                  onAddBlankPage();
                }}
              >
                <PagePlusIcon size={ICON_SIZE.sm} />
                Blank page
              </button>
            </AnchoredMenu>
          )}
        </div>
      )}
      {moveAt && (
        <MoveToSectionMenu
          anchor={moveAt}
          heading={selected.length > 1 ? `Move ${selected.length} recipes to` : "Move to"}
          sections={destinations}
          onMove={(sectionId) => {
            onMoveRecipes(selected, sectionId === NOT_IN_A_CHAPTER ? NOT_IN_A_CHAPTER : sectionId);
            setSelected([]);
          }}
          onNewSection={() => {
            // Opens on the chapter it made, its name ready to type, as Add's
            // "Chapter" does.
            expectNewChapter();
            onNewChapterFrom(selected);
            setSelected([]);
          }}
          onClose={() => setMoveAt(null)}
        />
      )}
    </section>
    </>
  );
}
