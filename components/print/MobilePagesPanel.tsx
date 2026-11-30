"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { BookIcon, CheckIcon, ChevronLeftIcon, ICON_SIZE, MoreHorizontalIcon, PagePlusIcon, PlusIcon, TrashIcon, XIcon } from "@/components/icons";
import { ChapterNameInput } from "@/components/print/ChapterNameInput";
import { MobileOrganizer } from "@/components/print/MobileOrganizer";
import { MoveToSectionMenu } from "@/components/print/MoveToSectionMenu";
import { ScaledPage } from "@/components/print/ScaledPage";
import { BOOK_PAGE_ADD_LABEL, type BookPageSlot } from "@/components/print/PageRail";
import type { PrintCardSize, RecipePrintTemplate } from "@/components/RecipeCardPrint";
import { coverSideOf } from "@/lib/pageDeletion";
import { PAGE_DIMS } from "@/lib/printGeometry";
import type { FontScale } from "@/lib/fontScale";
import { NOT_IN_A_CHAPTER, NOT_IN_A_CHAPTER_LABEL, recipeMoveDestinations } from "@/lib/recipeMoveDestinations";
import { useLongPress } from "@/lib/useLongPress";
import type { NavItem, PageSheet } from "@/lib/usePrintSheets";
import type { RailSortMode, RecipePagePlacement, Section } from "@/types/recipe";

/** The smallest a thumbnail gets before a row loses a column. Three to a row
    on a phone (Amelia, 2026-11-10); more on a tablet's wider screen. */
const MIN_TILE = 96;
const GAP = 12;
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
function LazyThumb({ root, ready, children }: { root: HTMLElement | null; ready: boolean; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    // Not while the sheet is still opening: drawing a screenful of pages
    // took the frames the opening needed, so it stalled and then jumped.
    if (shown || !ready) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") {
      setShown(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setShown(true);
          observer.disconnect();
        }
      },
      { root, rootMargin: "400px 0px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [root, shown, ready]);
  return (
    <span ref={ref} className="recipe-pages-view__thumb">
      {shown ? children : null}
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
  template,
  fontScale,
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
  placements,
  ownPhotosOnly,
  websitePhotos,
  sortMode,
  onSort,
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
  template: RecipePrintTemplate;
  fontScale: FontScale;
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
  /** What Organize's search and filters read (lib/organizeFilter). */
  placements?: Record<string, RecipePagePlacement>;
  ownPhotosOnly?: boolean;
  websitePhotos?: boolean;
  /** The book's recipe order within chapters, and how to change it. */
  sortMode: RailSortMode;
  onSort: (mode: RailSortMode) => void;
}) {
  // Organize is a mode, off each time the view opens (Amelia, 2026-11-29).
  // Recipe cards have no chapters to organize, so theirs is only the list.
  const [organizeOn, setOrganizeOn] = useState(false);
  const organizing = cookbookMode && organizeOn;
  const viewRef = useRef<HTMLElement | null>(null);
  const scrimRef = useRef<HTMLButtonElement | null>(null);
  const [scroller, setScroller] = useState<HTMLDivElement | null>(null);
  const [top, setTop] = useState(0);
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
  const [moveAt, setMoveAt] = useState<{ x: number; y: number } | null>(null);
  const [drop, setDrop] = useState<{ recipeId?: string; after?: boolean; sectionId?: string } | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  // A chapter opened from its board card (Amelia, 2026-11-30): its pages
  // alone, to look through and arrange. null = the whole book.
  const [openChapter, setOpenChapter] = useState<string | null>(null);
  // Holding a page drags it in Organize and inside an opened chapter.
  const arranging = organizing || openChapter !== null;
  const [innerW, setInnerW] = useState(0);

  // Starts at the top of the top bar, whose own buttons step aside while it's
  // open, so the sheet's first row is the bar's row: "Pages" left of the page
  // count, which stays where it is, and the X on the right. It still grows out
  // of the count (print.css, `html[data-pages-view]`) and runs to the bottom
  // of the screen; the bottom tools step aside too.
  useLayoutEffect(() => {
    if (!open) return;
    // The count is measured in its tab shape (wider than the closed pill),
    // so the sheet starts exactly the tab's width.
    document.documentElement.setAttribute("data-pages-view", "");
    const bar = document.querySelector<HTMLElement>(".recipe-mobile-topbar");
    if (bar) {
      const box = bar.getBoundingClientRect();
      setTop(box.top);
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
      return;
    }
    root.setAttribute("data-pages-view", open ? "" : "closing");
  }, [open, shown]);
  useEffect(() => () => document.documentElement.removeAttribute("data-pages-view"), []);

  // Columns from the width: three on a phone, more on a tablet. Measured
  // before the first paint: measured after it, the grid painted at a guessed
  // size and then jumped, mid-animation.
  const [measured, setMeasured] = useState(false);
  useLayoutEffect(() => {
    if (!open || !scroller) return;
    const measure = () => {
      const width = scroller.clientWidth - 32;
      setInnerW(width);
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
    }
  }, [open]);
  useEffect(() => {
    if (!organizing) {
      setSelected([]);
      setMoveAt(null);
    } else {
      setOpenChapter(null);
    }
  }, [organizing]);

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
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, requestClose]);

  const pressChapter = useLongPress<string>((point, sectionId) => onChapterMenu?.(point, sectionId));

  // Press and hold a recipe in Organize to drag it. Its own touch listeners,
  // not React's, so the scroll can be held still once a drag has begun.
  const dragState = useRef<{
    id: string;
    tile: HTMLElement;
    startX: number;
    startY: number;
    timer: number | null;
    live: boolean;
    raf: number;
    x: number;
    y: number;
  } | null>(null);
  const dropRef = useRef(drop);
  dropRef.current = drop;
  const reorderRef = useRef({ onReorderRecipe, itemIdsForSection, sectionOfNav, navItems });
  reorderRef.current = { onReorderRecipe, itemIdsForSection, sectionOfNav, navItems };
  useEffect(() => {
    if (!open || !arranging || !scroller) return;
    const targetAt = (x: number, y: number) => {
      const hit = document.elementFromPoint(x, y);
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
      return null;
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
    const onStart = (event: TouchEvent) => {
      const touch = event.touches[0];
      const tile = (event.target as Element | null)?.closest<HTMLElement>("[data-drop-recipe]");
      if (!touch || !tile || event.touches.length !== 1) return;
      const state = {
        id: tile.dataset.dropRecipe!,
        tile,
        startX: touch.clientX,
        startY: touch.clientY,
        timer: null as number | null,
        live: false,
        raf: 0,
        x: touch.clientX,
        y: touch.clientY,
      };
      state.timer = window.setTimeout(() => {
        state.live = true;
        tile.classList.add("is-dragging");
        setDragging(state.id);
        state.raf = requestAnimationFrame(autoScroll);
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
        if (Math.hypot(touch.clientX - state.startX, touch.clientY - state.startY) > 10) {
          if (state.timer) window.clearTimeout(state.timer);
          dragState.current = null;
        }
        return;
      }
      event.preventDefault();
      state.tile.style.transform = `translate(${touch.clientX - state.startX}px, ${touch.clientY - state.startY}px)`;
      const target = targetAt(touch.clientX, touch.clientY);
      setDrop(target && target.recipeId !== state.id ? target : null);
    };
    const finish = (commit: boolean) => {
      const state = dragState.current;
      dragState.current = null;
      if (!state) return;
      if (state.timer) window.clearTimeout(state.timer);
      cancelAnimationFrame(state.raf);
      state.tile.style.transform = "";
      state.tile.classList.remove("is-dragging");
      setDragging(null);
      const target = dropRef.current;
      setDrop(null);
      if (!commit || !state.live || !target) return;
      const { onReorderRecipe: reorder, itemIdsForSection: idsOf, sectionOfNav: sectionOf, navItems: navs } =
        reorderRef.current;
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
    scroller.addEventListener("touchmove", onMove, { passive: false });
    scroller.addEventListener("touchend", onEnd, { passive: false });
    scroller.addEventListener("touchcancel", onCancel);
    return () => {
      scroller.removeEventListener("touchstart", onStart);
      scroller.removeEventListener("touchmove", onMove);
      scroller.removeEventListener("touchend", onEnd);
      scroller.removeEventListener("touchcancel", onCancel);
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
  const missing = cookbookMode ? [...missingBookPages] : [];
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

  const scale = tileW / PAGE_DIMS[cardSize].w;
  const tileH = Math.round(tileW * (PAGE_DIMS[cardSize].h / PAGE_DIMS[cardSize].w));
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
  const boards = !organizing && cookbookMode && named.length > 0;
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
  // Two cards to a row; each mosaic is a 2×2 of page thumbnails.
  const boardW = Math.max(0, Math.floor((innerW - GAP) / 2));
  const cellW = Math.max(0, Math.floor((boardW - 2) / 2));
  const cellH = Math.round(cellW * (PAGE_DIMS[cardSize].h / PAGE_DIMS[cardSize].w));
  const cellScale = cellW / PAGE_DIMS[cardSize].w;
  const thumbFor = (nav: NavItem, pageScale: number) => (
    <ScaledPage
      sheet={sheets[nav.sheetIndex]}
      isLastSheet={nav.sheetIndex === sheets.length - 1}
      activeSlotIndex={nav.slotIndex}
      activeSide="front"
      scale={pageScale}
      size={previewCardSize}
      template={template}
      fontScale={fontScale}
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
      <ol className="recipe-pages-view__boards">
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
          return (
            <li key={group.key}>
              <button
                type="button"
                className="recipe-pages-view__board"
                onClick={() => {
                  setOpenChapter(group.key);
                  if (scroller) scroller.scrollTop = 0;
                }}
              >
                <span className="recipe-pages-view__mosaic" style={{ height: cellH * 2 + 2 }}>
                  {[0, 1, 2, 3].map((slot) => (
                    <span key={slot} className="recipe-pages-view__mosaic-cell">
                      {shown[slot] && (
                        <LazyThumb root={scroller} ready={settled}>
                          {thumbFor(shown[slot]!, cellScale)}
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
                          // Once something's ticked, taps tick more (a page
                          // that can't be ticked stays put), as on Pinterest.
                          if (selected.length > 0) {
                            if (isRecipe) toggle(nav.recipeId);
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
                              template={template}
                              fontScale={fontScale}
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
          top,
          "--rp-tab-scale": tab.scale,
          "--rp-tab-shift": `${tab.shift}px`,
        } as CSSProperties
      }
      aria-label="Pages"
    >
      <div className="recipe-pages-view__head" style={{ minHeight: barHeight || undefined }}>
        <h2 className="recipe-pages-view__title">Pages</h2>
        {cookbookMode && (
          <button
            type="button"
            className={`btn btn-compact ${organizing ? "btn-primary" : "btn-secondary"}`}
            aria-pressed={organizing}
            onClick={() => setOrganizeOn((on) => !on)}
          >
            {organizing ? "Done" : "Organize"}
          </button>
        )}
        <button type="button" className="icon-close-btn" aria-label="Close pages" onClick={requestClose}>
          <XIcon size={ICON_SIZE.md} />
        </button>
      </div>
      {organizing && (
        <p className="recipe-pages-view__hint">
          Tick recipes to move them, or hold one to drag it.
        </p>
      )}
      <div ref={setScroller} className="recipe-pages-view__scroll">
        {organizing ? (
          <MobileOrganizer
            sections={sections}
            navItems={navItems}
            placements={placements}
            ownPhotosOnly={ownPhotosOnly}
            websitePhotos={websitePhotos}
            selected={selected}
            onToggle={toggle}
            drop={drop}
            dragging={dragging}
            onRenameChapter={onRenameChapter}
            onChapterMenu={onChapterMenu}
            onAddToChapter={onAddToChapter}
            sortMode={sortMode}
            onSort={onSort}
          />
        ) : openGroup ? (
          <div className="recipe-pages-view__chapter-view">
            <div className="recipe-pages-view__chapter-bar">
              <button
                type="button"
                className="icon-button icon-button--bare"
                aria-label="Back to all pages"
                onClick={() => {
                  setOpenChapter(null);
                  if (scroller) scroller.scrollTop = 0;
                }}
              >
                <ChevronLeftIcon size={ICON_SIZE.md} />
              </button>
              <h3>{openGroup.heading}</h3>
              <span className="recipe-pages-view__board-count">{recipeCountLabel(openGroup)}</span>
            </div>
            <p className="recipe-pages-view__chapter-hint">Hold a recipe to drag it.</p>
            {renderGroup({ ...openGroup, heading: null })}
          </div>
        ) : blocks.map((block) => (
          renderBlock(block)
        ))}
      </div>
      {/* A book's own pages are added here, not from the toolbar's Add, which
          adds a recipe (Amelia, 2026-11-29). In the list as well as Organize. */}
      {cookbookMode && (
        <div className="recipe-pages-view__bar">
          {openGroup && !organizing ? (
            // Inside a chapter: add a recipe to this chapter.
            <button
              type="button"
              className="btn btn-secondary btn-compact"
              onClick={() => onAddToChapter(openGroup.sectionId!, "new")}
            >
              <PlusIcon size={ICON_SIZE.sm} />
              Add recipe
            </button>
          ) : organizing && selected.length > 0 ? (
            <>
              <span className="recipe-pages-view__count">
                {selected.length} selected
              </span>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={(event) => {
                  const box = event.currentTarget.getBoundingClientRect();
                  setMoveAt({ x: box.left, y: box.top - 8 });
                }}
              >
                Move to chapter
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-ghost--danger btn-compact"
                // The selection stays until they're gone: cancelling the
                // confirm keeps what was ticked.
                onClick={() => onDeleteRecipes(selected)}
              >
                <TrashIcon size={ICON_SIZE.sm} />
                Delete
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-secondary btn-compact"
                onClick={() => {
                  // Into Organize, where the new chapter's name can be typed.
                  setOrganizeOn(true);
                  onAddChapter();
                }}
              >
                <BookIcon size={ICON_SIZE.sm} />
                Add chapter
              </button>
              {/* A blank page is a page, not something to organize. */}
              {!organizing && (
                <button type="button" className="btn btn-secondary btn-compact" onClick={onAddBlankPage}>
                  <PagePlusIcon size={ICON_SIZE.sm} />
                  Add blank page
                </button>
              )}
            </>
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
