"use client";

import type { AddTarget } from "@/lib/book/landing";
import { NOT_IN_A_CHAPTER, NOT_IN_A_CHAPTER_LABEL, recipeMoveDestinations } from "@/lib/recipeMoveDestinations";
import { useNearViewport } from "@/lib/useNearViewport";
import { fallBackFromPreview, PhotoPreviewContext, previewSrc } from "@/lib/photoPreview";
import {
  Fragment,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  type ReactNode,
  type SetStateAction,
} from "react";
import { createPortal, flushSync } from "react-dom";
import { MoveToSectionMenu } from "@/components/print/MoveToSectionMenu";
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  FilterIcon,
  MoreHorizontalIcon,
  PencilIcon,
  GripIcon,
  ICON_SIZE,
  PagePlusIcon,
  PlusIcon,
  ReplaceIcon,
  SlidersIcon,
  SortIcon,
  TrashIcon,
  XIcon,
} from "@/components/icons";
import { IconButton } from "@/components/Controls";
import { ProBadge } from "@/components/ProBadge"; import { StudioCrown, useMutedThumb } from "@/components/print/StudioFieldGate";
import { ScaledPage } from "@/components/print/ScaledPage";
import { PendingImportRows } from "@/components/print/PendingImportRows";
import { BACK_COVER_NAV_ID, pendingAnchorIndex, sectionDrawsNestingLine } from "@/lib/railPending";
import { PAGE_DIMS } from "@/lib/printGeometry";
import { useMenuDismiss } from "@/lib/useMenuDismiss";
import type { PrintCardSize, RecipePrintTemplate } from "@/components/RecipeCardPrint";
import type { FontScale } from "@/lib/fontScale";
import type { PhotoScale } from "@/lib/photoScale";
import type { NavItem, usePrintSheets } from "@/lib/usePrintSheets";
import type { useProjectMeta } from "@/lib/project";
import type { useRailDrag } from "@/lib/useRailDrag";
import type { useRailSelection } from "@/lib/useRailSelection";
import type { QueueItem, Recipe, Section, RailSortMode } from "@/types/recipe";
import {
  DEFAULT_REPLACE_OPTIONS,
  isNarrowedSearch,
  planRecipeReplace,
  REPLACE_SCOPE_OPTIONS,
  type RecipeReplacePlan,
  type ReplaceOptions,
} from "@/lib/organizeReplace";
import { ChapterAddSplit, type ChapterAddFrom } from "@/components/print/ChapterAddSplit";
import { SearchField } from "@/components/SearchField";
import { BUY_AND_ADD_RECIPES } from "@/lib/bookCapAdd";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { ChapterNameInput } from "@/components/print/ChapterNameInput";
import {
  ORGANIZE_FILTER_OPTIONS,
  isOrganizeViewActive,
  matchesFilter,
  matchesOrganizeView,
  organizerPhoto,
  type OrganizeFilter,
  type OrganizeRecipeContext,
} from "@/lib/organizeFilter";

// Rail thumbnails target a fixed width so they always fit the rail column,
// regardless of page aspect ratio (letter portrait vs. 6x4 landscape).
const RAIL_THUMB_WIDTH = 112;
// The rail thumbnail zooms past fit-to-width and crops (see the
// `.recipe-page-rail__thumb .recipe-page-scaler` rule) so it reads as a real
// mini card — the top-left of the page — rather than a whole card shrunk to a
// stamp. Keep the crop box (74px) in sync with the CSS.
const RAIL_THUMB_ZOOM = 1.7;
const RAIL_SCALE: Record<PrintCardSize, number> = {
  letter: (RAIL_THUMB_WIDTH / PAGE_DIMS.letter.w) * RAIL_THUMB_ZOOM,
  "card-6x4": (RAIL_THUMB_WIDTH / PAGE_DIMS["card-6x4"].w) * RAIL_THUMB_ZOOM,
};

// How far outside the rail's scroll viewport a thumbnail starts rendering, so it
// is ready before it scrolls into view (no visible pop-in).
const RAIL_THUMB_OVERSCAN = "600px 0px";
// How far outside it a drawn thumbnail is let go again. Wider than the overscan,
// so a row near the edge doesn't flicker between the two.
const RAIL_THUMB_RELEASE = "1800px 0px";

// Re-exported for the print page, which has always imported it from here.
export { NOT_IN_A_CHAPTER_LABEL } from "@/lib/recipeMoveDestinations";

/** How the organizer orders the recipes inside each section: the cook's own
    arrangement, or A–Z by recipe title. Section order is never touched. */
// Owned by types/recipe.ts now that it is saved with the book; re-exported
// here so the rail's existing importers are untouched.
export type { RailSortMode };

const RAIL_SORT_OPTIONS: Array<{ value: RailSortMode; label: string }> = [
  { value: "custom", label: "Custom order" },
  { value: "title", label: "A–Z by title" },
];

// A thumbnail is the bulk of a rail row's DOM (a full scaled card render, plus
// its own column-split measurement) and there can be dozens in one book. This
// mounts the real thumbnail only once its row nears the viewport, holding the
// exact same footprint until then with an empty `.recipe-page-scaler` box (the
// rail CSS pins that box to a fixed 112×74, independent of content — so row
// height and drag/hit geometry are unchanged). Windowed: a thumbnail scrolled
// well away (RAIL_THUMB_RELEASE) is let go and redrawn the overscan's distance
// before it comes back, exactly as it was drawn the first time. It used to be
// kept forever once shown, and a long book's every miniature then made each
// theme change slower (2.2 s to 5.3 s at 175 recipes; docs/perf-audit-2026-12).
// The row shells and every `data-rail-*` hook the drag/selection code reads
// stay mounted throughout — only the heavy paint comes and goes.
export function LazyRailThumb({
  scrollRef,
  className,
  placeholder,
  children,
}: {
  scrollRef: MutableRefObject<HTMLElement | null>;
  className: string;
  placeholder: ReactNode;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const shown = useNearViewport(ref, scrollRef, { showMargin: RAIL_THUMB_OVERSCAN, hideMargin: RAIL_THUMB_RELEASE });
  return (
    <span ref={ref} className={className}>
      {shown ? <PhotoPreviewContext.Provider value="preview">{children}</PhotoPreviewContext.Provider> : placeholder}
    </span>
  );
}

/** A page a cookbook can go without, and the one control that puts it back:
    the rail's short "Add …" button standing where it would be. */
export type BookPageSlot = "cover" | "dedication" | "toc" | "back-cover";

export const BOOK_PAGE_ADD_LABEL: Record<BookPageSlot, string> = {
  cover: "Add cover",
  dedication: "Add dedication",
  toc: "Add table of contents",
  "back-cover": "Add back cover",
};

/** The front of the book, in the order it prints. A missing one's button sits
    after the last of these that is still there. */
const FRONT_PAGES: Array<{ page: BookPageSlot; isPage: (nav: NavItem | null) => boolean }> = [
  { page: "cover", isPage: (nav) => nav?.recipeId === "cover-front" },
  { page: "dedication", isPage: (nav) => nav?.recipeId === "cover-dedication" },
  { page: "toc", isPage: (nav) => nav?.kind === "toc" },
];

interface PageRailProps {
  /** Whether the queue already holds — or is already fetching — at least one
      recipe. The header's Add action reads "Add more recipes" once it does,
      "Add recipe" (singular: there's exactly one thing to add to a blank
      project) for a genuinely empty project (see the matching empty-state
      button in PrintDeck.tsx, which always says "Add recipe" since it's
      never shown once anything exists, loading or not).

      Counts an in-flight import on purpose, the same way
      `multiRecipeAddLocked` does: the two are read off the same count at the
      call site so the label and the Pro badge next to it always change
      together. Reading only settled recipes here left a window, for the
      whole time recipe #1 was parsing, where the label still said "Add
      recipe" (singular) while the badge had already appeared beside it —
      neither of this button's two intended states. */
  hasRecipes: boolean;
  /** A cookbook's recipe count and save state, shown above Add recipes. Absent
      for recipe cards. */
  bookHeader?: ReactNode;
  /** An unbought cookbook's free preview is full: adding goes to checkout
      first, and the button says so. */
  bookCapReached?: boolean;
  /** A redeemed gift will pay for the book, so the capped button unlocks rather than buys. */
  bookUnlockIsGift?: boolean;
  /** Buys this cookbook, then runs `then` (app/print/page.tsx
      `buyBookThenAdd`, the same checkout the Add button above goes through).
      Organize's chapter Add buttons use it while `bookCapReached`. */
  buyBookThenAdd: (then: () => void) => void;
  /** Whether the NEXT recipe added here would be the one that requires Pro —
      true once a project already has a recipe and the customer lacks Pro
      ("several_recipes" in lib/access/plans.ts).
      Purely visual: it only decides whether this header button shows a
      `ProBadge`. The actual gate lives once, in `openAddRecipeBelow` in
      app/print/page.tsx, which this button still calls unconditionally — so
      the badge and the gate can never disagree about when Add more recipes
      is restricted. */
  multiRecipeAddLocked: boolean;
  railScrollRef: MutableRefObject<HTMLElement | null>;
  railDrag: ReturnType<typeof useRailDrag>;
  railSelection: ReturnType<typeof useRailSelection>;
  previewCardSize: PrintCardSize;
  cardSize: PrintCardSize;
  previewTemplate: RecipePrintTemplate;
  /** The text size the displayed sheets were measured at (`previewConfig`). */
  previewFontScale: FontScale;
  previewPhotoScale: PhotoScale;
  continueOnBack: boolean;
  previewDescriptionOn: boolean;
  organizeMode: boolean;
  enterOrganizeMode: () => void;
  /** Recipe cards only: open the Add dialog to replace the recipe on screen,
      keeping the deck and its settings. The other half of "Add more recipes",
      and the free one. */
  exitOrganizeMode: () => void;
  projectMeta: ReturnType<typeof useProjectMeta>;
  cookbookView: boolean;
  navItems: ReturnType<typeof usePrintSheets>["navItems"];
  navIndexForSheet: Map<number, number>;
  railRows: Array<{ header?: string; navItem: NavItem; index: number }>;
  sheets: ReturnType<typeof usePrintSheets>["sheets"];
  spreads: ReturnType<typeof usePrintSheets>["spreads"];
  sections: Section[];
  sectionForNavItem: (navItem: NavItem | null) => { id: string; index: number } | null;
  sectionAndIndexForItem: (itemId: string) => { sectionId: string; index: number } | null;
  sectionTitleForId: (sectionId: string) => string;
  itemIdsForSection: (sectionId: string) => string[];
  renameSectionEverywhere: (sectionId: string, value: string) => void;
  requestDeleteSection: (sectionId: string) => void;
  activeNavIndex: number;
  focusedSheet: number | null;
  focusSheetInSpread: (spreadIndex: number, sheetIndex: number | null) => void;
  /** Scrolls the deck to an import that is still loading, or that failed. */
  onSelectImport: (item: QueueItem) => void;
  /** Which of those the deck is currently showing. */
  activeImportId: string | null;
  /** Recipes that just finished parsing, for the beat they settle in. */
  settlingIds: ReadonlySet<string>;
  goToSlide: (index: number) => void;
  railShake: { recipeId: string; nonce: number } | null;
  pendingAddAfterRecipeId: string | null;
  /** The section an in-flight add is targeting, even when it holds no recipe
      yet to sit under. See `pendingAnchorRowIndex`. */
  pendingAddSectionId: string | null;
  pendingImportItems: QueueItem[];
  /** Where the next import lands (lib/book/landing.ts). */
  aimAdd: (target: AddTarget) => void;
  setShowAddRecipeDialog: Dispatch<SetStateAction<boolean>>;
  /** Which way the Add dialog opens: new imports, or this book's recipes. */
  setAddDialogFrom: (from: ChapterAddFrom) => void;
  openAddRecipeBelow: (navItem?: NavItem | null) => void;
  addSectionDivider: () => void;
  /** Adds a blank page after the page being looked at (cookbook only). */
  addBlankPage?: () => void;
  /** Moves a whole chapter one place up (-1) or down (1) in the book. */
  moveSectionInBook: (sectionId: string, direction: -1 | 1) => void;
  makeSectionFromSelection: (selection?: ReadonlySet<string>) => void;
  /** Tile-menu move: drops `ids` at the end of `sectionId`, in book order. */
  moveRecipesToSection: (ids: string[], sectionId: string) => void;
  /** Moves recipes into the group in no chapter. */
  removeRecipesFromChapter: (ids: string[]) => void;
  railSortMode: RailSortMode;
  applyRailSort: (mode: RailSortMode) => void;
  addMenuOpen: boolean;
  setAddMenuOpen: Dispatch<SetStateAction<boolean>>;
  addMenuRef: MutableRefObject<HTMLDivElement | null>;
  /** The book's optional pages that have been deleted. Each gets a short
      "Add …" button in the rail where the page would be, in place of a
      thumbnail. Cookbook view only. */
  missingBookPages: readonly BookPageSlot[];
  onAddBookPage: (page: BookPageSlot) => void;
  /** "Also in Family Cookbook" under a recipe linked into other projects, or
      null. See lib/linkedRecipes. */
  linkedNote?: (recipeId: string) => string | null;
  /** A cookbook's "Print as recipe cards", from a tile's right-click menu. */
  printAsCards?: (recipeIds: string[]) => void;
  /** The organizer's Replace: writes every changed recipe as one edit (one
      undo step, one toast with Undo). See lib/organizeReplace. */
  replaceInRecipes?: (changes: Array<{ id: string; recipe: Recipe }>, count: number) => void;
}

// The left rail: a scrollable page list (reorder / structure) plus the
// add-recipe / add-section / organize footer. Hidden on phones (see the
// MobileStructureSheet). Two render paths — the cookbook spread view (grouped
// mini two-page thumbnails, pointer-drag reorder + multi-select) and the flat
// card view (single-page thumbnails, HTML5 drag-and-drop).
export function PageRail(props: PageRailProps) {
  const {
    hasRecipes,
    bookHeader,
    bookCapReached = false,
    bookUnlockIsGift = false,
    buyBookThenAdd,
    multiRecipeAddLocked,
    railScrollRef,
    railDrag,
    railSelection,
    previewCardSize,
    cardSize,
    previewTemplate,
    previewFontScale,
    previewPhotoScale,
    continueOnBack,
    previewDescriptionOn,
    organizeMode,
    enterOrganizeMode,
    exitOrganizeMode,
    projectMeta,
    cookbookView,
    navItems,
    navIndexForSheet,
    railRows,
    sheets,
    spreads,
    sections,
    sectionForNavItem,
    sectionAndIndexForItem,
    sectionTitleForId,
    itemIdsForSection,
    renameSectionEverywhere,
    requestDeleteSection,
    activeNavIndex,
    focusedSheet,
    focusSheetInSpread,
    onSelectImport,
    activeImportId,
    settlingIds,
    goToSlide,
    missingBookPages,
    onAddBookPage,
    linkedNote,
    printAsCards,
    replaceInRecipes,
    railShake,
    pendingAddAfterRecipeId,
    pendingAddSectionId,
    pendingImportItems,
    aimAdd,
    setShowAddRecipeDialog,
    setAddDialogFrom,
    openAddRecipeBelow,
    addSectionDivider,
    addBlankPage,
    moveSectionInBook,
    makeSectionFromSelection,
    moveRecipesToSection,
    removeRecipesFromChapter,
    railSortMode,
    applyRailSort,
    addMenuOpen,
    setAddMenuOpen,
    addMenuRef,
  } = props;
  const {
    selectedRailIds,
    effectiveRailSelection,
    setRailAnchorId,
    toggleRailSelection,
    selectRailRange,
    clearRailSelection,
    orderedRailSelection,
  } = railSelection;

  /**
   * Which section the recipes currently importing are landing in, and whether
   * that section draws the nesting line.
   *
   * Read from the TARGET section rather than from the row the spinner happens
   * to sit under, because the two disagree in exactly the case that was broken:
   * adding the FIRST recipe to a section leaves `pendingAddAfterRecipeId` null
   * (there is no recipe to sit after), and the row it then anchors to is the
   * chapter opener — which is not itself a section child.
   */
  const pendingSectionId = pendingAddAfterRecipeId
    ? (sectionAndIndexForItem(pendingAddAfterRecipeId)?.sectionId ?? null)
    : pendingAddSectionId;
  // Same test `isSectionChild` makes per row: a section only draws the line
  // once it is a real, named chapter.
  const pendingNested = sectionDrawsNestingLine(pendingSectionId, sections, sectionTitleForId);

  /**
   * The row the spinners hang under: the LAST one belonging to that recipe, not
   * every one of them — a recipe that runs to two pages is two rows carrying
   * the same `recipeId`, so a plain equality test drew the spinner under both.
   *
   * With no recipe to sit after, fall back to the last row of the target
   * section (its chapter opener, at minimum). Without that, the first recipe
   * added to a section showed its spinner at the very bottom of the rail,
   * outside the chapter it was being added to.
   */
  const pendingAnchorRowIndex = pendingAnchorIndex(railRows, {
    afterRecipeId: pendingAddAfterRecipeId,
    sectionId: pendingSectionId,
    recipeIdOf: (row) => (row.navItem.kind === "recipe" ? row.navItem.recipeId : null),
    sectionIdOf: (row) => sectionForNavItem(row.navItem)?.id ?? null,
  });
  /**
   * With nothing to anchor to, an import lands at the end of the last section,
   * which prints BEFORE the back cover. So its rows go just above the back
   * cover, not at the bottom of the rail under it. Same rule as the deck's
   * `pendingAnchorIndexIn`.
   */
  const pendingBeforeBackCover =
    pendingAnchorRowIndex === -1 &&
    railRows.some((row) => row.navItem.recipeId === BACK_COVER_NAV_ID);
  const pendingRows = (
    <PendingImportRows
      items={pendingImportItems}
      nested={pendingNested}
      onSelect={onSelectImport}
      activeId={activeImportId}
    />
  );

  // A drag that started on a selected recipe carries every selected recipe, so
  // every one of them is a source and dims — not just the card under the
  // pointer (see `resolveRailDrop`).
  const draggingSelection =
    railDrag.draggingKind === "recipe" &&
    railDrag.draggingId != null &&
    effectiveRailSelection.has(railDrag.draggingId);
  const isDragSource = (recipeId: string | null | undefined) =>
    Boolean(recipeId) &&
    railDrag.draggingKind === "recipe" &&
    (railDrag.draggingId === recipeId || (draggingSelection && effectiveRailSelection.has(recipeId!)));


  // Search and readiness filter: a VIEW of the organizer, never a change to
  // the book. Both clear on leaving the organizer, so the page rail never
  // comes back with recipes quietly missing from it.
  const [searchQuery, setSearchQuery] = useState("");
  const [organizeFilters, setOrganizeFilters] = useState<OrganizeFilter[]>([]);
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const filterMenuRef = useRef<HTMLDivElement | null>(null);
  // Find and replace (lib/organizeReplace). The search box above is the Find
  // half; opening Replace makes it an exact phrase in the printed text.
  const [replaceOpen, setReplaceOpen] = useState(false);
  const [replaceText, setReplaceText] = useState("");
  const [replaceOptions, setReplaceOptions] = useState<ReplaceOptions>(DEFAULT_REPLACE_OPTIONS);
  /** Matching recipes the cook unticked: the replace leaves them alone. */
  const [replaceSkipped, setReplaceSkipped] = useState<ReadonlySet<string>>(new Set());
  const [replaceMenuOpen, setReplaceMenuOpen] = useState(false);
  const replaceMenuRef = useRef<HTMLDivElement | null>(null);
  const closeReplaceMenu = useCallback(() => setReplaceMenuOpen(false), []);
  const searchInputRef = useRef<HTMLDivElement | null>(null);
  /** Recipes the last replace changed, with how many pages each ran to
      before, so a tile can say when longer words pushed it onto a second. */
  const [replacedPageCounts, setReplacedPageCounts] = useState<ReadonlyMap<string, number>>(new Map());
  const closeFilterMenu = useCallback(() => setFilterMenuOpen(false), []);
  const [sortMenuOpen, setSortMenuOpen] = useState(false);
  const sortMenuRef = useRef<HTMLDivElement | null>(null);
  const closeSortMenu = useCallback(() => setSortMenuOpen(false), []);
  const [utilityMenuOpen, setUtilityMenuOpen] = useState(false);
  const utilityMenuRef = useRef<HTMLDivElement | null>(null);
  const closeUtilityMenu = useCallback(() => setUtilityMenuOpen(false), []);
  // Which chapter's ••• menu is open, if any; one at a time.
  const [chapterMenuId, setChapterMenuId] = useState<string | null>(null);
  const chapterMenuRef = useRef<HTMLDivElement | null>(null);
  const closeChapterMenu = useCallback(() => setChapterMenuId(null), []);
  // Chapters folded down to their headings in the organizer, so a long book's
  // chapters fit on screen to be dragged into a new order. Opens fresh each
  // time: folding is for the rearrange in hand, not a setting.
  const [collapsedSections, setCollapsedSections] = useState<ReadonlySet<string>>(new Set());
  const namedSectionIds = sections.filter((section) => section.title?.trim()).map((section) => section.id);
  const allSectionsCollapsed =
    namedSectionIds.length > 0 && namedSectionIds.every((id) => collapsedSections.has(id));
  /**
   * Folds or unfolds chapters with their height animating, rather than the
   * list jumping. Each chapter is measured before and after the change, then
   * slides between the two. A chapter that is folding keeps its recipes shown
   * (`--folding`) while it closes over them, so they are clipped away rather
   * than vanishing first and leaving an empty box to shrink.
   */
  const foldAnimations = useRef<Animation[]>([]);
  const changeCollapsed = (next: ReadonlySet<string>) => {
    const rail = railScrollRef.current;
    const still =
      typeof window === "undefined" ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      typeof Element.prototype.animate !== "function";
    if (!rail || still) {
      setCollapsedSections(next);
      return;
    }
    foldAnimations.current.forEach((animation) => animation.finish());
    foldAnimations.current = [];
    const groups = () => Array.from(rail.querySelectorAll<HTMLElement>("[data-rail-section]"));
    const before = new Map(groups().map((group) => [group.dataset.railSection!, group.offsetHeight]));
    flushSync(() => setCollapsedSections(next));
    groups().forEach((group) => {
      const from = before.get(group.dataset.railSection!);
      const to = group.offsetHeight;
      if (from === undefined || Math.abs(from - to) < 1) return;
      const folding = to < from;
      if (folding) group.classList.add("recipe-page-rail__section-group--folding");
      group.style.overflow = "hidden";
      const animation = group.animate([{ height: `${from}px` }, { height: `${to}px` }], {
        duration: 220,
        easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
      });
      const done = () => {
        group.style.overflow = "";
        group.classList.remove("recipe-page-rail__section-group--folding");
      };
      animation.onfinish = done;
      animation.oncancel = done;
      foldAnimations.current.push(animation);
    });
  };
  const toggleSectionCollapsed = (sectionId: string) => {
    const next = new Set(collapsedSections);
    if (next.has(sectionId)) next.delete(sectionId);
    else next.add(sectionId);
    changeCollapsed(next);
  };
  useEffect(() => {
    if (organizeMode) return;
    setCollapsedSections(new Set());
    setSearchQuery("");
    setOrganizeFilters([]);
    setFilterMenuOpen(false);
    setSortMenuOpen(false);
    setReplaceOpen(false);
    setReplaceText("");
    setReplaceOptions(DEFAULT_REPLACE_OPTIONS);
    setReplaceSkipped(new Set());
    setReplaceMenuOpen(false);
    setReplacedPageCounts(new Map());
    setChapterMenuId(null);
    setUtilityMenuOpen(false);
  }, [organizeMode]);

  const organizeView = { query: searchQuery, filters: organizeFilters };
  const toggleOrganizeFilter = (filter: OrganizeFilter) =>
    setOrganizeFilters((current) =>
      current.includes(filter) ? current.filter((entry) => entry !== filter) : [...current, filter],
    );
  const organizeFiltering = organizeMode && cookbookView && isOrganizeViewActive(organizeView);
  /** Everything the search and filters read about each recipe, by item id. */
  const organizeContexts = new Map<string, OrganizeRecipeContext>();
  if (organizeMode && cookbookView) {
    const pageCounts = new Map<string, number>();
    navItems.forEach((nav) => {
      if (nav.kind === "recipe") pageCounts.set(nav.recipeId, (pageCounts.get(nav.recipeId) ?? 0) + 1);
    });
    sections.forEach((section) => {
      section.items.forEach((item) => {
        organizeContexts.set(item.id, {
          item,
          chapterTitle: section.title ?? "",
          placement: projectMeta.meta.itemPlacements?.[item.id],
          ownPhotosOnly: projectMeta.meta.ownPhotosOnly,
          websitePhotos: projectMeta.meta.websitePhotos,
          pageCount: pageCounts.get(item.id) ?? 1,
        });
      });
    });
  }
  /** Some finished recipe sits outside this chapter, so it could be brought in. */
  const canPickFromBook = (sectionId: string) =>
    sections.some(
      (section) =>
        section.id !== sectionId && section.items.some((item) => !item.pageKind && item.status === "ready"),
    );
  /** Opens the Add recipe dialog aimed at the end of one chapter. */
  const openAddToSection = (sectionId: string, from: ChapterAddFrom = "new") => {
    setAddDialogFrom(from);
    // Anchor to the LAST recipe already in the chapter, same as everywhere else
    // a recipe lands — but a chapter with none yet has no recipe to anchor to,
    // and falling back to `null` reads as "no anchor at all", which drops the
    // incoming loading/error placeholder at the very end of the book (behind
    // the back cover) instead of in this chapter. The chapter's own opener is
    // anchor enough (see `addRecipeTarget`'s divider case, which this mirrors).
    aimAdd({
      sectionId,
      index: itemIdsForSection(sectionId).length,
      afterRecipeId: itemIdsForSection(sectionId).at(-1) ?? sectionId,
    });
    setShowAddRecipeDialog(true);
  };
  /** The search options menu (Figma's find): choosing Replace, or narrowing
      where to look or how to match, makes the search an exact phrase in the
      printed text, and each matching recipe has a plan showing the match (and
      what a replace would do to it). Untouched, the search stays the loose
      every-word-anywhere one that finds a recipe by its source or tags too. */
  const phraseSearch =
    organizeMode &&
    cookbookView &&
    searchQuery.trim() !== "" &&
    (replaceOpen || isNarrowedSearch(replaceOptions));
  const replacing = phraseSearch && replaceOpen;
  const replacePlans = new Map<string, RecipeReplacePlan>();
  if (phraseSearch) {
    organizeContexts.forEach((context, id) => {
      if (context.item.status !== "ready" || context.item.pageKind) return;
      if (!matchesOrganizeView({ query: "", filters: organizeFilters }, context)) return;
      const plan = planRecipeReplace(context.item.recipe, searchQuery, replaceText, replaceOptions);
      if (plan) replacePlans.set(id, plan);
    });
  }
  const replaceTargets = replacing
    ? Array.from(replacePlans.entries()).filter(([id, plan]) => !replaceSkipped.has(id) && !plan.wouldEmpty)
    : [];
  const replaceTargetCount = replaceTargets.reduce((sum, [, plan]) => sum + plan.count, 0);
  const runReplace = () => {
    if (!replaceInRecipes || replaceTargets.length === 0) return;
    setReplacedPageCounts(
      new Map(replaceTargets.map(([id]) => [id, organizeContexts.get(id)?.pageCount ?? 1])),
    );
    replaceInRecipes(
      replaceTargets.map(([id, plan]) => ({ id, recipe: plan.next })),
      replaceTargetCount,
    );
    // Both fields stay, and so do the unticked recipes: what is left showing
    // is only what was left alone, still unticked, so the button is off until
    // the cook ticks one. Clearing the replacement instead would have turned
    // the next press into deleting the word from those recipes.
  };
  const setSearchMode = (replace: boolean) => {
    const opening = replace;
    setReplaceMenuOpen(false);
    if (opening === replaceOpen) return;
    setReplaceOpen(opening);
    setReplaceSkipped(new Set());
    if (!opening) setReplaceText("");
    requestAnimationFrame(() => {
      const selector = opening && searchQuery.trim() ? ".recipe-organize-bar__replace-input" : ".search-field__input";
      searchInputRef.current?.closest(".recipe-organize-bar")?.querySelector<HTMLInputElement>(selector)?.focus();
    });
  };
  // ⌘⌥F / Ctrl+Alt+F opens Replace, the shortcut Word and Pages use. Only
  // while organizing a cookbook, where there is a Replace to open.
  useEffect(() => {
    if (!organizeMode || !cookbookView || !replaceInRecipes) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "KeyF" || !event.altKey || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      if (!replaceOpen) setSearchMode(true);
      else
        searchInputRef.current
          ?.closest(".recipe-organize-bar")
          ?.querySelector<HTMLInputElement>(".recipe-organize-bar__replace-input")
          ?.focus();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });
  const recipeShownInOrganizer = (recipeId: string) => {
    if (!organizeFiltering) return true;
    if (phraseSearch) return replacePlans.has(recipeId);
    const context = organizeContexts.get(recipeId);
    return context ? matchesOrganizeView(organizeView, context) : false;
  };
  /** While searching or filtering, the cook's own folding steps aside: a
      chapter with a match opens on just its matches, and one without folds to
      its heading. It stays in the list, so a recipe found by searching can
      still be dragged into it. */
  const sectionFolded = (sectionId: string | null) => {
    if (!organizeMode || !sectionId) return false;
    if (!organizeFiltering) return collapsedSections.has(sectionId);
    const section = sections.find((entry) => entry.id === sectionId);
    return !section?.items.some((item) => !item.pageKind && recipeShownInOrganizer(item.id));
  };
  const filterCount = (filter: OrganizeFilter) =>
    Array.from(organizeContexts.values()).filter((context) => matchesFilter(filter, context)).length;
  // The organizer is a list of names: which recipe goes where reads from the
  // title, and a column of page pictures only made the book longer to scroll.
  const showThumbs = !organizeMode;

  // Right-clicking a tile in the organizer offers the drag's destinations as a
  // list — the same moves, for a book too long to drag across. The ids are
  // captured when the menu opens so it acts on what was right-clicked even if
  // the selection changes underneath it.
  const [tileMenu, setTileMenu] = useState<
    { x: number; y: number; ids: string[]; label: string } | null
  >(null);
  const addMenuTriggerRef = useRef<HTMLButtonElement | null>(null);
  const addMenuPanelRef = useRef<HTMLDivElement | null>(null);

  function openTileMenu(event: ReactMouseEvent, recipeId: string, label: string) {
    event.preventDefault();
    // Right-clicking outside the selection acts on that one recipe (and drops
    // the selection), the way file managers have always behaved.
    const inSelection = effectiveRailSelection.has(recipeId);
    if (!inSelection) clearRailSelection();
    const ids = inSelection ? orderedRailSelection() : [recipeId];
    setTileMenu({
      x: event.clientX,
      y: event.clientY,
      ids,
      label: ids.length > 1 ? `Move ${ids.length} recipes to` : `Move ${label} to`,
    });
  }

  /* The Add overflow is portalled to the body and placed by hand.
     It used to be an absolutely-positioned child of the add row, which put it
     inside `.recipe-page-rail` — and that is the rail's scroll container
     (`overflow-y: auto`, which forces overflow-x to compute to auto too), so
     the menu was clipped at the rail's edge and never actually seen. It also
     opened UPWARD, from when Add was pinned to the BOTTOM of the rail; with the
     button at the top, that put the menu off the top of the panel.

     Now: fixed, below the caret, right edge aligned to it, clamped to the
     viewport. Reposition on scroll and resize so it tracks the trigger. */
  useLayoutEffect(() => {
    if (!addMenuOpen) return;
    function place() {
      const panel = addMenuPanelRef.current;
      const trigger = addMenuTriggerRef.current;
      if (!panel || !trigger) return;
      const t = trigger.getBoundingClientRect();
      const p = panel.getBoundingClientRect();
      panel.style.left = `${Math.max(8, Math.min(t.right - p.width, window.innerWidth - p.width - 8))}px`;
      panel.style.top = `${Math.max(8, Math.min(t.bottom + 6, window.innerHeight - p.height - 8))}px`;
    }
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [addMenuOpen]);

  /** The chapter name a recipe is under, or nothing when it is in none. */
  const sectionTitleOfItem = (itemId: string) => {
    const at = sectionAndIndexForItem(itemId);
    return at ? sections.find((section) => section.id === at.sectionId)?.title?.trim() : undefined;
  };
  // The recipes in no chapter are a group with no name, offered first as
  // "Not in a chapter", the organizer's own heading for them, rather than as
  // a chapter called "Untitled". There may be no such group yet (every
  // recipe in a chapter), so it is not a section id but its own value.
  const tileMenuSections = tileMenu
    ? recipeMoveDestinations(tileMenu.ids, sections, itemIdsForSection, sectionTitleOfItem)
    : [];

  /**
   * The page number a thumbnail stands for.
   *
   * Not its position in the rail. Those are different numbers and they drift
   * apart in both directions: the rail counts the cover and the contents,
   * which print no folio, so it runs ahead — and a facing full-page photo has
   * no tile of its own, so it runs behind.
   *
   * Front matter says nothing rather than borrowing a position and calling it
   * a page.
   */
  const railPageLabel = (navItem: NavItem): string => {
    const page = sheets[navItem.sheetIndex]?.pageNumber;
    return page === undefined ? "" : String(page);
  };

  /**
   * Up and down walk the rail.
   *
   * The tiles were reachable by Tab and clickable by mouse, but a vertical list
   * of pages that only answers to the mouse is one you have to keep reaching
   * for the mouse to read — arrows are what anyone expects of a list like this,
   * and holding one down is the fastest way to page through a book.
   *
   * Scoped to a tile, not to the `<nav>`: the rail also holds a section-title
   * input and three menus in organize mode, and none of them should lose their
   * own arrow behaviour to this. Reading the tiles out of the DOM rather than
   * indexing `navItems` is deliberate too — organize mode renders the same
   * pages grouped by chapter, so DOM order is the only order that is right in
   * both modes, and clicking the tile reuses whatever that tile's own click
   * already does instead of re-deriving it here.
   */
  const onRailKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    // Leave the modified combinations alone: those are the browser's and the
    // OS's (jump to top, switch desktops), not ours to take.
    if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
    const from = (event.target as HTMLElement | null)?.closest<HTMLButtonElement>(
      ".recipe-page-rail__item-main",
    );
    if (!from) return;
    const tiles = Array.from(
      railScrollRef.current?.querySelectorAll<HTMLButtonElement>(
        ".recipe-page-rail__item-main",
      ) ?? [],
    );
    const index = tiles.indexOf(from);
    if (index === -1) return;
    // Swallow the key at both ends, so the rail never falls back to the
    // browser's scroll and slides out from under a held arrow at the last page.
    event.preventDefault();
    const next = tiles[index + (event.key === "ArrowDown" ? 1 : -1)];
    // Stop rather than wrap. In a book of eighty pages, "down" from the last
    // one landing back on the cover reads as a glitch rather than as a loop.
    if (!next) return;
    next.focus();
    next.click();
  };

  const renderAddPages = (pages: readonly BookPageSlot[]) =>
    pages.map((page) => (
      <button
        key={`add-page-${page}`}
        type="button"
        className="recipe-page-rail__add-page"
        onClick={() => onAddBookPage(page)}
      >
        <PlusIcon size={ICON_SIZE.sm} />
        <span>{BOOK_PAGE_ADD_LABEL[page]}</span>
      </button>
    ));
  const showBookPageAdds = Boolean(projectMeta.meta.cookbookMode) && !organizeMode; const mutedThumb = useMutedThumb();

  return (
        <nav
          ref={railScrollRef}
          className={`recipe-page-rail recipe-page-rail--${previewCardSize} no-print ${
            railDrag.draggingId ? "recipe-page-rail--dragging" : ""
          }`}
          aria-label="Pages"
          onKeyDown={onRailKeyDown}
        >
          {/* What is in this project, and the two things you do to it as a
              WHOLE — add to it, and rearrange it. They were at the very bottom
              of the rail, below every thumbnail, which put "Add recipes" an
              entire book's worth of scrolling away from the top of the list it
              adds to. Sticky rather than moved outside the scroller: this
              `<nav>` IS the scroll container (`railScrollRef`, which the deck's
              scroll-sync reads), and lifting the header out of it would mean
              restructuring that relationship for a visual result sticky already
              gives. */}
          {!organizeMode && (
            <div className="recipe-page-rail__head">
              {bookHeader}
              {/* Adding a recipe gets the rail's full width. It had been
                  squeezed onto one line beside a recipe count, which cost the
                  primary action of this panel most of its size to state a
                  number you can also just see in the list underneath. */}
              <div className="recipe-page-rail__head-actions">
            <div className="recipe-page-rail__add-row" ref={addMenuRef}>
              <button
                type="button"
                /* `btn-compact` like every other button in the chrome; it was
                   the only one without it and sat a size larger than Save and
                   Print for no visible reason. */
                /* In a cookbook this is the page's first job (a book is built by
                   filling it), so it wears the ink primary, top left where the
                   eye starts. */
                className={`btn btn-compact recipe-page-rail__add-main ${
                  projectMeta.meta.cookbookMode ? "btn-primary recipe-page-rail__add-main--paired" : "btn-neutral"
                }`}
                onClick={() => {
                  setAddMenuOpen(false);
                  openAddRecipeBelow();
                }}
              >
                {/* `md`, the size Save and Buy & download use for theirs. The type
                    already matched them; the icon was a step down, which made the
                    whole button read as smaller than the ones in the header. */}
                <PlusIcon size={ICON_SIZE.md} />
                {bookCapReached
                  ? bookUnlockIsGift ? "Unlock & add recipes" : BUY_AND_ADD_RECIPES
                  : projectMeta.meta.cookbookMode
                    ? "Add recipes"
                    : hasRecipes
                      ? (
                        // One span: the button is a flex row, and loose text
                        // nodes would each become their own spaced-out item.
                        <span>
                          Add<span className="recipe-page-rail__add-more"> more</span> recipes
                        </span>
                      )
                      : "Add recipe"}
                {multiRecipeAddLocked && (
                  <ProBadge variant="inline" label={false} tooltip="Adding more recipes is Pro" />
                )}
              </button>
              {/* "Add chapter" is NOT here. This whole header only renders when
                  `!organizeMode`, so the copy that used to sit at this spot was
                  gated on `organizeMode` inside a block that guarantees the
                  opposite — unreachable, and the button simply vanished from the
                  organizer. It lives in the organizer's own toolbar now, which
                  is the only place it was ever meant to appear. */}
              {projectMeta.meta.cookbookMode && !organizeMode && (
                <>
                  <button
                    ref={addMenuTriggerRef}
                    type="button"
                    className="recipe-page-rail__add-menu-trigger"
                    aria-haspopup="menu"
                    aria-expanded={addMenuOpen}
                    aria-label="More add options"
                    onClick={() => setAddMenuOpen((open) => !open)}
                  >
                    <ChevronDownIcon size={ICON_SIZE.sm} />
                  </button>
                  {addMenuOpen &&
                    createPortal(
                      <div
                        ref={addMenuPanelRef}
                        className="cp-menu recipe-page-rail__add-menu"
                        role="menu"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          className="cp-menu__item"
                          onClick={() => {
                            setAddMenuOpen(false);
                            addSectionDivider();
                          }}
                        >
                          <PlusIcon size={ICON_SIZE.sm} />
                          Add chapter <StudioCrown tool="chapters" tooltip="Chapters are part of Studio" />
                        </button>
                        {addBlankPage && (
                          <button
                            type="button"
                            role="menuitem"
                            className="cp-menu__item"
                            onClick={() => {
                              setAddMenuOpen(false);
                              addBlankPage();
                            }}
                          >
                            <PagePlusIcon size={ICON_SIZE.sm} />
                            Add blank page
                          </button>
                        )}
                      </div>,
                      document.body,
                    )}
                </>
              )}
            </div>
            </div>
            {/* The collapse arrow is NOT here. It lives on the rail's own edge
                (see `.recipe-panel-toggle`), where it stays put whether the
                rail is open or folded -- an arrow inside the panel can only be
                the one that closes it, so it has to be replaced by a different
                control somewhere else the moment it works. */}
            {projectMeta.meta.cookbookMode && (
                <button
                  type="button"
                  className="btn btn-secondary btn-compact recipe-page-rail__organize"
                  onClick={enterOrganizeMode}
                >
                  {/* Just "Organize". Stacked under "Add recipes" in a panel that
                      holds nothing but recipes, the second "recipes" said nothing
                      the first had not — and the view it opens announces itself as
                      "Organize recipes" once you are there. Add keeps its noun,
                      because there it separates the button from the "Add chapter"
                      in its own overflow. */}
                  <span>Organize</span><StudioCrown tool="chapters" tooltip="Chapters are part of Studio" />
                  <ChevronRightIcon size={ICON_SIZE.sm} />
                </button>
              )}
            </div>
          )}

          {organizeMode && (
            <div className="recipe-organize-bar">
              <div className="recipe-organize-bar__heading">
                {/* Leaving the organizer is a NAMED action, so it says its
                    name. It was a bare chevron sitting at the end of a row of
                    real buttons, one icon away from the arrow that folds the
                    whole panel — two different retreats, indistinguishable. */}
                <IconButton
                  className="icon-button--bare recipe-organize-bar__back"
                  onClick={exitOrganizeMode}
                  aria-label="Back to pages"
                  title="Back to pages"
                >
                  <ChevronLeftIcon size={ICON_SIZE.md} />
                </IconButton>
                <div className="recipe-organize-bar__titles">
                  <span className="recipe-organize-bar__title">Organize recipes</span>
                  {/* The two ways to move a recipe, said where the moving
                      happens. Both already work; neither announces itself. */}
                  <p className="recipe-organize-bar__hint">
                    Drag or right click to move recipes between chapters.
                  </p>
                </div>
              </div>
              {/* Second row, the one toolbar: search across, then the filter
                  icon, the overflow menu and Add chapter. */}
              <div className="recipe-organize-bar__find">
                <div className="recipe-organize-bar__search" ref={searchInputRef}>
                  <SearchField
                    size="compact"
                    placeholder={replaceOpen ? "Find" : "Search recipes"}
                    label={replaceOpen ? "Find" : "Search recipes"}
                    value={searchQuery}
                    onChange={(value) => {
                      setSearchQuery(value);
                      setReplaceSkipped(new Set());
                    }}
                    trailing={
                      replaceInRecipes && (
                        // The search's own options, Figma's find menu: Find or
                        // Replace, where to look, how to match. Inside the
                        // field, so it reads as the search's and not as a
                        // second filter beside the funnel.
                        <span className="recipe-organize-bar__sort" ref={replaceMenuRef}>
                          <IconButton
                            className="icon-button--bare recipe-organize-bar__search-options"
                            aria-label="Search options"
                            title="Find, replace and where to look"
                            aria-haspopup="menu"
                            aria-expanded={replaceMenuOpen}
                            selected={replaceMenuOpen || replaceOpen || isNarrowedSearch(replaceOptions)}
                            onClick={() => setReplaceMenuOpen((open) => !open)}
                          >
                            <SlidersIcon size={ICON_SIZE.md} />
                          </IconButton>
                          {replaceMenuOpen && (
                            <AnchoredMenu
                              anchorRef={replaceMenuRef}
                              onClose={closeReplaceMenu}
                              label="Search options"
                              className="recipe-organize-bar__sort-menu"
                              align="end"
                            >
                        <p className="cp-menu__heading">Search</p>
                        {(
                          [
                            [false, "Find"],
                            [true, "Replace"],
                          ] as const
                        ).map(([replace, label]) => (
                          <button
                            key={label}
                            type="button"
                            role="menuitemradio"
                            aria-checked={replaceOpen === replace}
                            aria-label={label}
                            className={`cp-menu__item ${replaceOpen === replace ? "is-active" : ""}`}
                            onClick={() => setSearchMode(replace)}
                          >
                            <span className="recipe-organize-bar__sort-check">
                              {replaceOpen === replace && <CheckIcon size={ICON_SIZE.sm} />}
                            </span>
                            <span className="recipe-organize-bar__filter-label">{label}</span>
                            {replace && <kbd className="recipe-organize-bar__kbd">⌘⌥F</kbd>}
                          </button>
                        ))}
                        <div className="recipe-organize-bar__menu-group">
                          <p className="cp-menu__heading">Look in</p>
                        </div>
                        {REPLACE_SCOPE_OPTIONS.map((option) => (
                          <button
                            key={option.value}
                            type="button"
                            role="menuitemradio"
                            aria-checked={replaceOptions.scope === option.value}
                            className={`cp-menu__item ${replaceOptions.scope === option.value ? "is-active" : ""}`}
                            onClick={() => setReplaceOptions((current) => ({ ...current, scope: option.value }))}
                          >
                            <span className="recipe-organize-bar__sort-check">
                              {replaceOptions.scope === option.value && <CheckIcon size={ICON_SIZE.sm} />}
                            </span>
                            {option.label}
                          </button>
                        ))}
                        <div className="recipe-organize-bar__menu-group" />
                        {(
                          [
                            ["matchCase", "Match case"],
                            ["wholeWord", "Whole words"],
                          ] as const
                        ).map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            role="menuitemcheckbox"
                            aria-checked={replaceOptions[key]}
                            className={`cp-menu__item ${replaceOptions[key] ? "is-active" : ""}`}
                            onClick={() => setReplaceOptions((current) => ({ ...current, [key]: !current[key] }))}
                          >
                            <span className="recipe-organize-bar__sort-check">
                              {replaceOptions[key] && <CheckIcon size={ICON_SIZE.sm} />}
                            </span>
                            {label}
                          </button>
                        ))}
                            </AnchoredMenu>
                          )}
                        </span>
                      )
                    }
                  />
                </div>
                {/* Sort and filter, a button each (Amelia, 2026-12-04): one
                    reorders the book, the other only hides recipes from view,
                    and sharing a button hid which of the two was on. */}
                <div className="recipe-organize-bar__sort" ref={sortMenuRef}>
                  <IconButton
                    aria-label={railSortMode !== "custom" ? "Sort recipes, sorted A to Z" : "Sort recipes"}
                    title="Sort"
                    aria-haspopup="menu"
                    aria-expanded={sortMenuOpen}
                    selected={sortMenuOpen || railSortMode !== "custom"}
                    onClick={() => setSortMenuOpen((open) => !open)}
                  >
                    <SortIcon size={ICON_SIZE.md} />
                  </IconButton>
                  {sortMenuOpen && (
                    <AnchoredMenu
                      anchorRef={sortMenuRef}
                      onClose={closeSortMenu}
                      label="Sort recipes"
                      className="recipe-organize-bar__sort-menu"
                    >
                      {/* Sort reorders the book itself, so "Custom order"
                          restores the order A-Z replaced. The note answers the
                          fear it raises: "will this shuffle my chapters?" */}
                      <p className="cp-menu__heading">Sort</p>
                      {RAIL_SORT_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          role="menuitemradio"
                          aria-checked={railSortMode === option.value}
                          className={`cp-menu__item ${railSortMode === option.value ? "is-active" : ""}`}
                          onClick={() => applyRailSort(option.value)}
                        >
                          <span className="recipe-organize-bar__sort-check">
                            {railSortMode === option.value && <CheckIcon size={ICON_SIZE.sm} />}
                          </span>
                          {option.label}
                        </button>
                      ))}
                      <p className="recipe-organize-bar__sort-note">
                        Within each chapter. Your chapters stay in the order you put them.
                      </p>
                    </AnchoredMenu>
                  )}
                </div>
                {/* The badge counts the filters that are on, so a narrowed
                    organizer never passes for the whole book. */}
                <div className="recipe-organize-bar__sort" ref={filterMenuRef}>
                  <IconButton
                    aria-label={
                      organizeFilters.length > 0
                        ? `Filter recipes, ${organizeFilters.length} filters applied`
                        : "Filter recipes"
                    }
                    title="Filter"
                    aria-haspopup="menu"
                    aria-expanded={filterMenuOpen}
                    selected={filterMenuOpen || organizeFilters.length > 0}
                    onClick={() => setFilterMenuOpen((open) => !open)}
                  >
                    <FilterIcon size={ICON_SIZE.md} />
                  </IconButton>
                  {organizeFilters.length > 0 && (
                    <span className="recipe-organize-bar__filter-badge" aria-hidden>
                      {organizeFilters.length}
                    </span>
                  )}
                  {filterMenuOpen && (
                    <AnchoredMenu
                      anchorRef={filterMenuRef}
                      onClose={closeFilterMenu}
                      label="Filter recipes"
                      className="recipe-organize-bar__sort-menu"
                    >
                      <div className="recipe-organize-bar__menu-head">
                        <p className="cp-menu__heading">Show recipes</p>
                        {organizeFilters.length > 0 && (
                          <button
                            type="button"
                            className="recipe-organize-bar__filter-clear"
                            onClick={() => setOrganizeFilters([])}
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      {/* Stays open on a tick: several can be on at once. */}
                      {ORGANIZE_FILTER_OPTIONS.map((option) => (
                        <button
                          key={option.value}
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={organizeFilters.includes(option.value)}
                          className={`cp-menu__item ${organizeFilters.includes(option.value) ? "is-active" : ""}`}
                          onClick={() => toggleOrganizeFilter(option.value)}
                        >
                          <span className="recipe-organize-bar__sort-check">
                            {organizeFilters.includes(option.value) && <CheckIcon size={ICON_SIZE.sm} />}
                          </span>
                          <span className="recipe-organize-bar__filter-label">{option.label}</span>
                          <span className="recipe-organize-bar__filter-count">
                            {filterCount(option.value)}
                          </span>
                        </button>
                      ))}
                    </AnchoredMenu>
                  )}
                </div>
                {/* Overflow: folding every chapter is useful (it fits a long
                    book's chapters on screen to be dragged into order) but is
                    not a main action. Hidden while searching or filtering,
                    which open every chapter. */}
                {namedSectionIds.length > 0 && !organizeFiltering && (
                  <div className="recipe-organize-bar__sort" ref={utilityMenuRef}>
                    <IconButton
                      aria-label="More organize options"
                      title="More"
                      aria-haspopup="menu"
                      aria-expanded={utilityMenuOpen}
                      selected={utilityMenuOpen}
                      onClick={() => setUtilityMenuOpen((open) => !open)}
                    >
                      <MoreHorizontalIcon size={ICON_SIZE.md} />
                    </IconButton>
                    {utilityMenuOpen && (
                      <AnchoredMenu
                        anchorRef={utilityMenuRef}
                        onClose={closeUtilityMenu}
                        label="More organize options"
                        align="end"
                      >
                        <button
                          type="button"
                          role="menuitem"
                          className="cp-menu__item"
                          onClick={() => {
                            setUtilityMenuOpen(false);
                            changeCollapsed(allSectionsCollapsed ? new Set() : new Set(namedSectionIds));
                          }}
                        >
                          {allSectionsCollapsed ? "Expand all chapters" : "Collapse all chapters"}
                        </button>
                      </AnchoredMenu>
                    )}
                  </div>
                )}
                {/* Sections are made in here, so the control to make one is in
                    here too. Two jobs, one button: with recipes selected it
                    wraps THOSE into a new section, and with nothing selected it
                    drops an empty one — which is why it sits beside the other
                    whole-book actions rather than on any single section. */}
                <button
                  type="button"
                  className="btn btn-primary btn-header recipe-organize-bar__add-section"
                  data-rail-new-section
                  onClick={() => {
                    if (effectiveRailSelection.size > 0) makeSectionFromSelection();
                    else addSectionDivider();
                  }}
                >
                  <PlusIcon size={ICON_SIZE.md} />
                  {/* One label, not one per branch. A label that changes with
                      the selection re-widths the button, and the toolbar it
                      shares a row with reflows around it — at which point
                      "Organize recipes" wraps to two lines every time you tick
                      a recipe. The behaviour still reads: you selected some
                      recipes, you pressed Add chapter, they are in it. */}
                  <span>Add chapter</span><StudioCrown tool="chapters" tooltip="Chapters are part of Studio" />
                </button>
              </div>
              {/* Replace: a second line under Find, so the two read as one
                  sentence ("find this, replace with that") and the tiles
                  below are its preview. */}
              {replaceOpen && replaceInRecipes && (
                <div className="recipe-organize-bar__replace">
                  <div className="search-field search-field--compact recipe-organize-bar__replace-field">
                    <ReplaceIcon size={ICON_SIZE.sm} />
                    <input
                      type="text"
                      className="search-field__input recipe-organize-bar__replace-input"
                      placeholder="Replace with"
                      aria-label="Replace with"
                      value={replaceText}
                      onChange={(event) => setReplaceText(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                          event.preventDefault();
                          runReplace();
                        } else if (event.key === "Escape" && replaceText) {
                          event.preventDefault();
                          setReplaceText("");
                        }
                      }}
                    />
                    {replaceText && (
                      <IconButton
                        className="icon-button--bare"
                        aria-label="Clear replacement"
                        title="Clear"
                        onClick={() => setReplaceText("")}
                      >
                        <XIcon size={ICON_SIZE.sm} />
                      </IconButton>
                    )}
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-header recipe-organize-bar__replace-run"
                    disabled={replaceTargets.length === 0}
                    onClick={runReplace}
                  >
                    {replaceTargets.length === 0
                      ? "Replace"
                      : `${replaceText ? "Replace in" : "Remove from"} ${replaceTargets.length} ${
                          replaceTargets.length === 1 ? "recipe" : "recipes"
                        }`}
                  </button>
                  <p className="recipe-organize-bar__replace-note" aria-live="polite">
                    {!searchQuery.trim()
                      ? "Type what to find above. The recipes it's in show here, with each change."
                      : replacePlans.size === 0
                        ? null
                        : replaceTargetCount === 1
                          ? "1 match. Untick a recipe to leave it as it is."
                          : `${replaceTargetCount} matches. Untick a recipe to leave it as it is.`}
                  </p>
                </div>
              )}
            </div>
          )}
          {cookbookView
            ? (() => {
                const navFor = (sheetIndex: number | null) =>
                  sheetIndex != null && navIndexForSheet.has(sheetIndex)
                    ? navItems[navIndexForSheet.get(sheetIndex)!]
                    : null;
                const namedSectionIdFor = (nav: NavItem | null) => {
                  // An opener page (divider) belongs to the section it titles, so
                  // it groups WITH that section's recipes — the whole block then
                  // drags as one unit and carries a single `data-rail-section`.
                  if (nav?.kind === "divider") {
                    const section = sections.find((entry) => entry.id === nav.recipeId);
                    return section && (organizeMode || section.title?.trim()) ? section.id : null;
                  }
                  const found = nav?.kind === "recipe" ? sectionForNavItem(nav) : null;
                  return found && (organizeMode || sections[found.index]?.title?.trim()) ? found.id : null;
                };
                // One rail entry per LOGICAL unit: an image-spread (a recipe's
                // full-page photo + the recipe) is ONE unit shown as a mini
                // two-page thumbnail; a spread of two independent pages
                // (dedication + contents, or two different recipes) splits into
                // one single-page thumbnail each.
                type RailUnit = {
                  /** The page this tile starts at. A tile can hold two pages —
                      a photo and its recipe, an opener and its facing photo —
                      and it is labelled with the first of them, so the numbers
                      down the rail read 8, 10, 12 rather than 8–9, 10–11. The
                      second page of a pair has no separate tile to sit on, so
                      naming it would be labelling something you cannot go to. */
                  num: string;
                  /** This tile's identity in the rail, and the only thing its
                      React key may be built from.
                      `index` cannot be: it is the SPREAD this tile sits on, and
                      a spread holding two independent pages (dedication facing
                      contents, say) emits two tiles that share it. Both went out
                      as `unit-1`, and React answered exactly as duplicate keys
                      say it will — "children may be duplicated and/or omitted".
                      The omitted one was the delete: leaving cookbook mode left
                      the dedication tile behind in the rail as DOM React no
                      longer owned, pointing at a page that was gone, and every
                      further trip through cookbook mode stranded another. */
                  key: string;
                  index: number;
                  focusSheet: number | null;
                  nav: NavItem | null;
                  thumbSheets: number[];
                  label: string;
                  soleUnit: boolean;
                  sectionId: string | null;
                };
                /** The first page a tile stands for, or nothing when it stands
                    for front matter that carries no folio. */
                const startPageLabel = (thumbSheets: number[]): string => {
                  const pages = thumbSheets
                    .map((sheetIndex) => sheets[sheetIndex]?.pageNumber)
                    .filter((page): page is number => page !== undefined);
                  return pages.length === 0 ? "" : String(Math.min(...pages));
                };
                const rawUnits: RailUnit[] = [];
                const addUnit = (unit: Omit<RailUnit, "num" | "key">) =>
                  rawUnits.push({
                    ...unit,
                    num: startPageLabel(unit.thumbSheets),
                    // The sheet this tile focuses is a page index, so no two
                    // tiles can share it. A tile with no sheet at all falls back
                    // to its own position, which is still unique among tiles.
                    key:
                      unit.focusSheet != null
                        ? `p${unit.focusSheet}`
                        : `s${unit.index}-${rawUnits.length}`,
                  });
                spreads.forEach((spread, index) => {
                  const leftNav = navFor(spread.left);
                  const rightNav = navFor(spread.right);
                  const leftIsImage = spread.left != null && sheets[spread.left]?.layoutKind === "image";
                  const rightIsImage = spread.right != null && sheets[spread.right]?.layoutKind === "image";
                  // A chapter opener paired with its real facing full-page/grid
                  // photo — like an image spread, shown as one rail unit (opener +
                  // photo thumbs) that focuses the opener.
                  const isSectionSpread =
                    leftNav?.kind === "divider" &&
                    spread.right != null &&
                    sheets[spread.right]?.layoutKind === "section-photo";
                  // Contents that runs onto its facing page is one opening — the
                  // reader sees a single list across two sheets — so it takes one
                  // rail tile, the way an image spread does. Contents that runs on
                  // to the NEXT spread is somewhere else you turn to, and keeps a
                  // tile of its own.
                  const isTocSpread = leftNav?.kind === "toc" && rightNav?.kind === "toc";
                  if (leftIsImage || rightIsImage) {
                    const recipeSheet = leftIsImage ? spread.right : spread.left;
                    const recipeNav = [rightNav, leftNav].find((item) => item?.kind === "recipe") ?? null;
                    addUnit({
                      index,
                      focusSheet: recipeSheet,
                      nav: recipeNav,
                      thumbSheets: [spread.left, spread.right].filter((s): s is number => s != null),
                      label: recipeNav?.label ?? "Recipe",
                      soleUnit: true,
                      sectionId: namedSectionIdFor(recipeNav),
                    });
                  } else if (isSectionSpread && spread.left != null) {
                    addUnit({
                      index,
                      focusSheet: spread.left,
                      nav: leftNav,
                      thumbSheets: [spread.left, spread.right].filter((s): s is number => s != null),
                      label: leftNav?.label ?? "Chapter",
                      soleUnit: true,
                      sectionId: namedSectionIdFor(leftNav),
                    });
                  } else if (isTocSpread && spread.left != null) {
                    addUnit({
                      index,
                      focusSheet: spread.left,
                      nav: leftNav,
                      thumbSheets: [spread.left, spread.right].filter((s): s is number => s != null),
                      label: leftNav?.label ?? "Contents",
                      soleUnit: true,
                      sectionId: null,
                    });
                  } else if (spread.single) {
                    const nav = rightNav ?? leftNav;
                    const sheet = spread.right ?? spread.left;
                    const isBlankLeaf =
                      sheet != null && sheets[sheet]?.slots.some((slot) => slot?.kind === "blank");
                    // A blank leaf is a page of the printed book, not one to go
                    // to: nothing on it to edit, and the preview already says
                    // why it is there. As a tile it read as a page left behind
                    // by a deleted one (a missing dedication left exactly that),
                    // which is what the "Add …" buttons now stand for instead.
                    if (!nav && isBlankLeaf) return;
                    addUnit({
                      index,
                      focusSheet: sheet,
                      nav,
                      thumbSheets: sheet != null ? [sheet] : [],
                      label: nav?.label ?? "Page",
                      soleUnit: true,
                      sectionId: namedSectionIdFor(nav),
                    });
                  } else {
                    const sides = [
                      { sheet: spread.left, nav: leftNav },
                      { sheet: spread.right, nav: rightNav },
                    ].filter((side) => side.sheet != null && side.nav);
                    sides.forEach(({ sheet, nav }) =>
                      addUnit({
                        index,
                        focusSheet: sheet,
                        nav,
                        thumbSheets: [sheet as number],
                        label: nav!.label ?? "Page",
                        soleUnit: sides.length === 1,
                        sectionId: namedSectionIdFor(nav),
                      }),
                    );
                  }
                });
                // In the organizer a recipe is ONE draggable thing, so it gets
                // one tile: a recipe that runs onto a second page shows as a
                // mini-spread of its two faces rather than two tiles that can't
                // be dragged apart (both carry the same recipe id, so dragging
                // either always moved the whole recipe anyway). The page rail
                // proper keeps a row per face — there each face is its own
                // page to navigate to.
                const units: RailUnit[] = [];
                rawUnits.forEach((unit) => {
                  const previous = units[units.length - 1];
                  const recipeId = unit.nav?.kind === "recipe" ? unit.nav.recipeId : null;
                  const previousRecipeId =
                    previous?.nav?.kind === "recipe" ? previous.nav.recipeId : null;
                  if (organizeMode && recipeId && recipeId === previousRecipeId) {
                    // Two faces already fill the thumb (see --spread); a third
                    // would overflow it, and adds nothing to a stand-in.
                    previous.thumbSheets = [...previous.thumbSheets, ...unit.thumbSheets].slice(0, 2);
                    // The merged tile now owns its whole spread position.
                    // The merged tile now starts where its first face does.
                    previous.num = startPageLabel(previous.thumbSheets);
                    previous.soleUnit = true;
                    return;
                  }
                  units.push({ ...unit });
                });
                const groups: Array<{ key: string; sectionId: string | null; units: RailUnit[] }> = [];
                units.forEach((unit) => {
                  const previous = groups[groups.length - 1];
                  if (previous && unit.sectionId && previous.sectionId === unit.sectionId) {
                    previous.units.push(unit);
                  } else {
                    groups.push({
                      key: unit.sectionId ? `${unit.sectionId}-${unit.key}` : `unit-${unit.key}`,
                      sectionId: unit.sectionId,
                      units: [unit],
                    });
                  }
                });
                // While searching or filtering, only the matching recipes show.
                // Every chapter stays, folded when nothing in it matches (see
                // `sectionFolded`), so a match can be dragged into any of
                // them. Grouped before filtering, so a chapter with no match
                // still has a group. Front pages, in no chapter, drop out.
                const shownGroups = organizeFiltering
                  ? groups
                      .map((group) => ({
                        ...group,
                        units: group.units.filter(
                          (unit) => unit.nav?.kind !== "recipe" || recipeShownInOrganizer(unit.nav.recipeId),
                        ),
                      }))
                      .filter(
                        (group) =>
                          group.sectionId || group.units.some((unit) => unit.nav?.kind === "recipe"),
                      )
                  : groups;
                const anyMatch = shownGroups.some((group) =>
                  group.units.some((unit) => unit.nav?.kind === "recipe"),
                );
                // Where each deleted front page's "Add …" button goes: after the
                // group holding the last front page before it that is still
                // there, or at the top of the rail when none is.
                const addsAfterGroup = new Map<number, BookPageSlot[]>();
                const addsAtTop: BookPageSlot[] = [];
                if (showBookPageAdds) {
                  FRONT_PAGES.forEach(({ page }, order) => {
                    if (!missingBookPages.includes(page)) return;
                    let anchor = -1;
                    for (let before = order - 1; before >= 0 && anchor === -1; before -= 1) {
                      const { isPage } = FRONT_PAGES[before];
                      groups.forEach((group, groupIdx) => {
                        if (group.units.some((unit) => isPage(unit.nav))) anchor = groupIdx;
                      });
                    }
                    if (anchor === -1) addsAtTop.push(page);
                    else addsAfterGroup.set(anchor, [...(addsAfterGroup.get(anchor) ?? []), page]);
                  });
                }
                return (
                  <>
                  {renderAddPages(addsAtTop)}
                  {organizeFiltering && !anyMatch && (
                    <p className="recipe-organize-empty">No recipes match.</p>
                  )}
                  {/* Nothing to organize yet (no recipes and no chapters):
                      say what to do instead of showing an empty panel. A
                      chapter alone is something to organize, and gets its own
                      empty state below. */}
                  {organizeMode && !hasRecipes && !sections.some((section) => section.title?.trim()) && (
                    <div className="recipe-organize-start">
                      <p className="recipe-organize-start__title">Nothing to organize yet</p>
                      <p className="recipe-organize-start__body">
                        Add recipes to your book, or set up chapters first and fill them as you go.
                      </p>
                      <div className="recipe-organize-start__actions">
                        <button
                          type="button"
                          className="btn btn-primary btn-header"
                          onClick={() => openAddRecipeBelow()}
                        >
                          <PlusIcon size={ICON_SIZE.md} />
                          Add recipes
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-header"
                          onClick={() => addSectionDivider()}
                        >
                          <PlusIcon size={ICON_SIZE.md} />
                          Add chapter <StudioCrown tool="chapters" tooltip="Chapters are part of Studio" />
                        </button>
                      </div>
                    </div>
                  )}
                  {shownGroups.map((group, groupIdx) => (
                  <Fragment key={group.key}>
                  <div
                    data-rail-section={group.sectionId ?? undefined}
                    className={`recipe-page-rail__section-group ${
                      group.sectionId ? "recipe-page-rail__section-group--nested" : ""
                    } ${organizeMode && group.sectionId && !sections.find((entry) => entry.id === group.sectionId)?.title?.trim()
                      ? "recipe-page-rail__section-group--ungrouped"
                      : ""} ${railDrag.draggingKind === "section" && railDrag.draggingId === group.sectionId ? "is-dragging" : ""} ${
                      sectionFolded(group.sectionId) ? "recipe-page-rail__section-group--collapsed" : ""
                    } ${phraseSearch ? "recipe-page-rail__section-group--replacing" : ""}`}
                  >
                  {/* The recipes in no chapter get a heading like a chapter's:
                      what they are, how many, and Add recipe at the right.
                      The heading is also where a recipe dragged here lands
                      when there are none left to drop beside. */}
                  {organizeMode &&
                    group.sectionId &&
                    !sections.find((entry) => entry.id === group.sectionId)?.title?.trim() && (
                    <div
                      className="recipe-page-rail__section-header recipe-page-rail__section-header--ungrouped"
                      data-rail-section-head={group.sectionId}
                    >
                      <span className="recipe-page-rail__section-name">
                        {namedSectionIds.length > 0 ? NOT_IN_A_CHAPTER_LABEL : "Recipes"}
                      </span>
                      <span className="recipe-page-rail__section-count">
                        {(() => {
                          const count =
                            sections.find((entry) => entry.id === group.sectionId)?.items.filter((item) => !item.pageKind)
                              .length ?? 0;
                          return count === 1 ? "1 recipe" : `${count} recipes`;
                        })()}
                      </span>
                      {!organizeFiltering && (
                        <ChapterAddSplit
                          canPickFromBook={canPickFromBook(group.sectionId!)}
                          onAdd={(from) => openAddToSection(group.sectionId!, from)}
                          buyBookFirst={bookCapReached ? buyBookThenAdd : undefined}
                        />
                      )}
                    </div>
                  )}
                  {(() => {
                  // Same rule as the flat rail below: anchor to the LAST unit
                  // for that recipe so a two-page recipe draws one spinner.
                  const pendingAnchorUnitIdx = pendingAddAfterRecipeId
                    ? group.units.reduce(
                        (last, entry, i) =>
                          (entry.nav?.kind === "recipe" || entry.nav?.kind === "divider") &&
                          entry.nav.recipeId === pendingAddAfterRecipeId
                            ? i
                            : last,
                        -1,
                      )
                    : -1;
                  return group.units.map((unit, unitIdx) => {
                const recipeNav = unit.nav?.kind === "recipe" ? unit.nav : null;
                const dividerNav = unit.nav?.kind === "divider" ? unit.nav : null;
                const dividerSection = dividerNav ? sectionForNavItem(dividerNav) : null;
                const section = unit.sectionId
                  ? sections.find((entry) => entry.id === unit.sectionId)
                  : undefined;
                const isFirstInSection =
                  Boolean(unit.sectionId) &&
                  (unitIdx === 0 || group.units[unitIdx - 1]?.sectionId !== unit.sectionId);
                // The opener page sits at the section's head (its title), so it
                // is NOT nested under the section's indent line — only recipes
                // are. The line then starts at the first recipe below it.
                const nested = Boolean(unit.sectionId) && unit.nav?.kind !== "divider";
                const previous = group.units[unitIdx - 1];
                const prevNested = Boolean(previous?.sectionId) && previous?.nav?.kind !== "divider";
                const isFirstNested = nested && !prevNested;
                // In organize mode, show the editable section heading above its
                // recipes. In normal mode the opener page itself is the heading.
                const showSectionHeader =
                  Boolean(section?.title?.trim()) &&
                  isFirstInSection &&
                  organizeMode;
                // A selected import takes the mark off the pages. `activeNavIndex`
                // keeps pointing at whatever page was last shown — an import card
                // has no index of its own — so without this the rail claimed two
                // current rows at once.
                // The organizer has no preview beside it, so no recipe in it is
                // the one on screen: none is marked. Selecting (Cmd/Ctrl or
                // Shift-click) still shows, as that is a choice made here.
                const isActive =
                  !organizeMode &&
                  !activeImportId &&
                  unit.index === activeNavIndex &&
                  (unit.soleUnit || focusedSheet === unit.focusSheet);
                const isSpreadThumb = unit.thumbSheets.length === 2;
                return (
                  <Fragment key={`rail-unit-${unit.key}`}>
                  {pendingBeforeBackCover && unit.nav?.recipeId === BACK_COVER_NAV_ID && pendingRows}
                  <div
                    data-rail-kind={unit.nav?.kind ?? "page"}
                    className={`recipe-page-rail__row ${
                      nested ? "recipe-page-rail__row--section-child" : ""
                    } ${isFirstNested ? "recipe-page-rail__row--section-first" : ""}`}
                  >
                    {showSectionHeader && section && (
                      <div
                        className="recipe-page-rail__section-header"
                        // The whole heading is a drop target: a recipe dropped
                        // on it goes to the top of this chapter, folded or not
                        // (see `resolveRailDrop`).
                        data-rail-section-head={section.id}
                        // Right-click opens the same menu as the ⋯ button, as
                        // it already does on a recipe. Left alone while the
                        // chapter name is being typed in, where the browser's
                        // own menu (paste, spelling) is the one wanted.
                        onContextMenu={(event) => {
                          if ((event.target as HTMLElement).closest("input, textarea")) return;
                          event.preventDefault();
                          setChapterMenuId(section.id);
                        }}
                      >
                        {!organizeFiltering && (
                          <button
                            type="button"
                            className="recipe-page-rail__section-fold"
                            aria-expanded={!collapsedSections.has(section.id)}
                            aria-label={`${collapsedSections.has(section.id) ? "Expand" : "Collapse"} ${section.title}`}
                            title={collapsedSections.has(section.id) ? "Expand chapter" : "Collapse chapter"}
                            onClick={(event) => {
                              event.stopPropagation();
                              toggleSectionCollapsed(section.id);
                            }}
                            onPointerDown={(event) => event.stopPropagation()}
                          >
                            <ChevronDownIcon size={ICON_SIZE.sm} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="recipe-page-rail__grip recipe-page-rail__grip--section"
                          aria-label={`Drag to reorder the ${section.title} chapter`}
                          onPointerDown={(event) => railDrag.start(event, "section", section.id)}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <GripIcon size={ICON_SIZE.sm} />
                        </button>
                        {organizeMode ? (
                          <ChapterNameInput
                            autosize
                            className="recipe-page-rail__section-title-input"
                            value={section.title ?? ""}
                            placeholder="Chapter name"
                            aria-label="Chapter name"
                            data-chapter-name-input={section.id}
                            onRename={(value) => renameSectionEverywhere(section.id, value)}
                            onPointerDown={(event) => event.stopPropagation()}
                          />
                        ) : (
                          <span>{section.title}</span>
                        )}
                        <span className="recipe-page-rail__section-count">
                          {(() => {
                            // Recipes only: a blank page in the chapter is not one.
                            const count = section.items.filter((item) => !item.pageKind).length;
                            return count === 1 ? "1 recipe" : `${count} recipes`;
                          })()}
                        </span>
                        {!organizeFiltering && !sectionFolded(section.id) && (
                          <ChapterAddSplit
                            canPickFromBook={canPickFromBook(section.id)}
                            onAdd={(from) => openAddToSection(section.id, from)}
                            buyBookFirst={bookCapReached ? buyBookThenAdd : undefined}
                          />
                        )}
                        {/* Move, rename and delete wait in a menu so the
                            chapter name stays the main thing. A folded chapter
                            shows its name and count only, but still answers a
                            right-click, so the menu is mounted for it with no
                            button showing. */}
                          <div
                            className="recipe-page-rail__section-menu"
                            ref={chapterMenuId === section.id ? chapterMenuRef : undefined}
                          >
                            {!sectionFolded(section.id) && (
                            <IconButton
                              className="icon-button--bare"
                              aria-label={`More actions for ${section.title}`}
                              title="More"
                              aria-haspopup="menu"
                              aria-expanded={chapterMenuId === section.id}
                              onClick={(event) => {
                                event.stopPropagation();
                                setChapterMenuId((open) => (open === section.id ? null : section.id));
                              }}
                              onPointerDown={(event) => event.stopPropagation()}
                            >
                              <MoreHorizontalIcon size={ICON_SIZE.md} />
                            </IconButton>
                            )}
                            {chapterMenuId === section.id && (
                              <AnchoredMenu
                                anchorRef={chapterMenuRef}
                                onClose={closeChapterMenu}
                                label={`Actions for ${section.title}`}
                                align="end"
                              >
                                {!organizeFiltering && (
                                  <>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="cp-menu__item"
                                      disabled={sections[0]?.id === section.id}
                                      onClick={() => {
                                        setChapterMenuId(null);
                                        moveSectionInBook(section.id, -1);
                                      }}
                                    >
                                      <ChevronDownIcon size={ICON_SIZE.sm} className="rotate-180" />
                                      Move chapter up
                                    </button>
                                    <button
                                      type="button"
                                      role="menuitem"
                                      className="cp-menu__item"
                                      disabled={sections[sections.length - 1]?.id === section.id}
                                      onClick={() => {
                                        setChapterMenuId(null);
                                        moveSectionInBook(section.id, 1);
                                      }}
                                    >
                                      <ChevronDownIcon size={ICON_SIZE.sm} />
                                      Move chapter down
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="cp-menu__item"
                                  onClick={() => {
                                    setChapterMenuId(null);
                                    const input = railScrollRef.current?.querySelector<HTMLInputElement>(
                                      `[data-chapter-name-input="${section.id}"]`,
                                    );
                                    input?.focus();
                                    input?.select();
                                  }}
                                >
                                  <PencilIcon size={ICON_SIZE.sm} />
                                  Rename chapter
                                </button>
                                <button
                                  type="button"
                                  role="menuitem"
                                  className="cp-menu__item cp-menu__item--danger"
                                  onClick={() => {
                                    setChapterMenuId(null);
                                    requestDeleteSection(section.id);
                                  }}
                                >
                                  <TrashIcon size={ICON_SIZE.sm} />
                                  Delete chapter
                                </button>
                              </AnchoredMenu>
                            )}
                          </div>
                      </div>
                    )}
                    <div
                      data-rail-recipe={recipeNav?.recipeId ?? undefined}
                      data-organize-flip={recipeNav?.recipeId ?? undefined}
                    className={`recipe-page-rail__item ${isActive ? "is-active" : ""} ${
                        recipeNav && settlingIds.has(recipeNav.recipeId) ? "is-settling" : ""
                      } ${
                        isDragSource(recipeNav?.recipeId) ? "is-dragging" : ""
                      } ${(recipeNav || dividerSection) ? "recipe-page-rail__item--draggable" : ""} ${
                        recipeNav && railShake?.recipeId === recipeNav.recipeId ? "is-shaking" : ""
                      } ${recipeNav && effectiveRailSelection.has(recipeNav.recipeId) ? "is-selected" : ""} ${
                        recipeNav && replacing && replacePlans.has(recipeNav.recipeId) ? "recipe-page-rail__item--replacing" : ""
                      } ${
                        recipeNav && phraseSearch && replacePlans.has(recipeNav.recipeId) ? "recipe-page-rail__item--found" : ""
                      } ${recipeNav && replaceSkipped.has(recipeNav.recipeId) ? "is-skipped" : ""}`}
                      /* Right-click moves a recipe to a section in the page
                         rail as well as in the organizer. It was gated on
                         organize mode, so the same gesture on the same tile
                         did something in one view and nothing in the other —
                         and the rail is where you spend your time, so it was
                         missing from the place people would try it first. */
                      onContextMenu={
                        recipeNav
                          ? (event) => openTileMenu(event, recipeNav.recipeId, `“${unit.label}”`)
                          : undefined
                      }
                  >
                      {/* Ticked recipes are the ones Replace changes. A sibling
                          of the tile's button, not inside it: a control inside a
                          button is neither valid nor reliably clickable. */}
                      {recipeNav && replacing && replacePlans.has(recipeNav.recipeId) && (
                        <input
                          type="checkbox"
                          className="table-check recipe-page-rail__replace-check"
                          checked={!replaceSkipped.has(recipeNav.recipeId) && !replacePlans.get(recipeNav.recipeId)!.wouldEmpty}
                          disabled={replacePlans.get(recipeNav.recipeId)!.wouldEmpty}
                          aria-label={`Replace in ${unit.label}`}
                          onChange={() =>
                            setReplaceSkipped((current) => {
                              const next = new Set(current);
                              if (next.has(recipeNav.recipeId)) next.delete(recipeNav.recipeId);
                              else next.add(recipeNav.recipeId);
                              return next;
                            })
                          }
                        />
                      )}
                      <button
                        type="button"
                        className="recipe-page-rail__item-main"
                        aria-current={isActive}
                        aria-pressed={recipeNav ? effectiveRailSelection.has(recipeNav.recipeId) : undefined}
                        onPointerDown={(event) => {
                          // Grab a recipe to reorder it; grab an opener page to
                          // reorder its whole section (carrying its recipes).
                          if (recipeNav) railDrag.start(event, "recipe", recipeNav.recipeId);
                          else if (dividerSection) railDrag.start(event, "section", dividerSection.id);
                        }}
                        onClick={(event) => {
                          // A completed drag isn't a click — don't also navigate.
                          if (railDrag.didDrag()) {
                            event.preventDefault();
                            return;
                          }
                          // Shift-click range-selects; Cmd/Ctrl-click toggles one;
                          // a plain click clears any selection and navigates.
                          if (recipeNav && event.shiftKey) {
                            event.preventDefault();
                            event.stopPropagation();
                            selectRailRange(recipeNav.recipeId);
                            return;
                          }
                          if (recipeNav && (event.metaKey || event.ctrlKey)) {
                            event.preventDefault();
                            event.stopPropagation();
                            toggleRailSelection(recipeNav.recipeId);
                            return;
                          }
                          if (selectedRailIds.size) clearRailSelection();
                          setRailAnchorId(recipeNav?.recipeId ?? null);
                          focusSheetInSpread(unit.index, unit.focusSheet);
                        }}
                      >
                        <span className="recipe-page-rail__num">{unit.num}</span>
                        {/* The organizer's picture: the recipe's own photo,
                            small, so the cards stay a list of names. One
                            without a photo keeps the empty square, so every
                            title starts in the same place. */}
                        {organizeMode && recipeNav && (() => {
                          const context = organizeContexts.get(recipeNav.recipeId);
                          const photo = context ? organizerPhoto(context) : undefined;
                          return (
                            <span className="recipe-page-rail__photo" aria-hidden>
                              {photo && (
                                <img
                                  src={previewSrc("preview", photo) ?? photo}
                                  alt=""
                                  loading="lazy"
                                  decoding="async"
                                  draggable={false}
                                  onError={(event) => fallBackFromPreview(event.currentTarget, photo)}
                                />
                              )}
                            </span>
                          );
                        })()}
                        {showThumbs && (
                        <LazyRailThumb
                          scrollRef={railScrollRef}
                          className={`recipe-page-rail__thumb ${
                            isSpreadThumb ? "recipe-page-rail__thumb--spread" : ""
                          }${unit.thumbSheets.every((i) => mutedThumb(sheets[i])) ? " is-muted" : ""}`}
                          // One empty scaler box per real page keeps the (single
                          // or side-by-side spread) footprint until it scrolls in.
                          placeholder={unit.thumbSheets.map((sheetIndex, thumbIdx) =>
                            sheets[sheetIndex] ? (
                              <div key={thumbIdx} className="recipe-page-scaler" aria-hidden />
                            ) : null,
                          )}
                        >
                          {unit.thumbSheets.map((sheetIndex, thumbIdx) =>
                            sheets[sheetIndex] ? (
                              <ScaledPage
                                key={thumbIdx}
                                sheet={sheets[sheetIndex]}
                                isLastSheet={sheetIndex === sheets.length - 1}
                                activeSlotIndex={0}
                                activeSide="front"
                                // Same zoom as a single thumb — a mini-spread just
                                // crops each page into a half-width window (see the
                                // --spread scaler rule) so both fit side by side.
                                scale={RAIL_SCALE[cardSize]}
                                size={previewCardSize}
                                template={previewTemplate}
                                fontScale={previewFontScale}
                                preset={projectMeta.meta.cookbookPreset}
                        pageLooks={projectMeta.meta.pageLooks}
                                sampleLines={projectMeta.meta.sampleLines}
                                photoScale={previewPhotoScale}
                                doubleSided={continueOnBack}
                                showDescription={previewDescriptionOn}
                                showCutLines={false}
                                // See the single-thumb note: flat stand-in only.
                                showDecoration={false}
                                cookbookMode
                              />
                            ) : null,
                          )}
                        </LazyRailThumb>
                        )}
                        <span className="recipe-page-rail__label">
                          <span className="recipe-page-rail__title">{unit.label}</span>
                          {recipeNav && organizeMode && (() => {
                            const plan = replacePlans.get(recipeNav.recipeId);
                            if (plan)
                              return (
                                <ReplacePreview
                                  plan={plan}
                                  replacing={replacing}
                                  linked={linkedNote?.(recipeNav.recipeId) ?? null}
                                />
                              );
                            const before = replacedPageCounts.get(recipeNav.recipeId);
                            const now = organizeContexts.get(recipeNav.recipeId)?.pageCount;
                            return before !== undefined && now !== undefined && now > before ? (
                              <span className="recipe-page-rail__replace-warn">Now runs onto a second page</span>
                            ) : null;
                          })()}
                        </span>
                      </button>
                    </div>
                  </div>
                  {unitIdx === pendingAnchorUnitIdx && (
                    <PendingImportRows
                      items={pendingImportItems}
                      nested={pendingNested}
                      onSelect={onSelectImport}
                      activeId={activeImportId}
                    />
                  )}
                  </Fragment>
                );
                  });
                  })()}
                  {/* A chapter with no recipes yet says so, and offers to add
                      one, instead of sitting there as a bare heading. */}
                  {organizeMode &&
                    group.sectionId &&
                    !organizeFiltering &&
                    !sectionFolded(group.sectionId) &&
                    sections.find((entry) => entry.id === group.sectionId)?.title?.trim() &&
                    itemIdsForSection(group.sectionId).length === 0 && (
                    // `data-rail-section-add` makes the whole empty area a
                    // drop target, since its words say to drag a recipe here.
                    <div
                      className="recipe-organize-chapter-empty"
                      data-rail-section-add={group.sectionId}
                    >
                      <span>
                        {canPickFromBook(group.sectionId!)
                          ? "Drag a recipe here, or add a new or existing one."
                          : "Drag a recipe here, or add a new one."}
                      </span>
                      <ChapterAddSplit
                        canPickFromBook={canPickFromBook(group.sectionId!)}
                        onAdd={(from) => openAddToSection(group.sectionId!, from)}
                        buyBookFirst={bookCapReached ? buyBookThenAdd : undefined}
                      />
                    </div>
                  )}
                  </div>
                  {renderAddPages(addsAfterGroup.get(groupIdx) ?? [])}
                  </Fragment>
                  ))}
                  </>
                );
              })()
            : (() => {
              // `pendingAnchorRowIndex` / `pendingNested` are computed once at
              // the top of the component, so this branch and the trailing
              // fallback below cannot disagree about where the spinner goes.
              return railRows.map(({ header, navItem, index }, rowIndex) => {
            const headerSectionId =
              header && navItem.kind === "recipe" ? sectionAndIndexForItem(navItem.recipeId)?.sectionId : null;
            const currentSection = sectionForNavItem(navItem);
            const isSectionChild =
              Boolean(currentSection && sections[currentSection.index]?.title?.trim()) &&
              navItem.kind === "recipe" &&
              Boolean(currentSection && sectionTitleForId(currentSection.id) !== "section");
            return (
              <Fragment key={`${sheets[navItem.sheetIndex]?.id}-${navItem.slotIndex}`}>
              {pendingBeforeBackCover && navItem.recipeId === BACK_COVER_NAV_ID && pendingRows}
              <div
                className={isSectionChild ? "recipe-page-rail__row recipe-page-rail__row--section-child" : "recipe-page-rail__row"}
              >
                {header && headerSectionId && (
                  <div className="recipe-page-rail__section-header">
                    <span>{header}</span>
                  </div>
                )}
                <div
                  data-rail-recipe={navItem.kind === "recipe" ? navItem.recipeId : undefined}
                  className={`recipe-page-rail__item ${
                    !activeImportId && index === activeNavIndex ? "is-active" : ""
                  } ${
                    navItem.recipeId && settlingIds.has(navItem.recipeId) ? "is-settling" : ""
                  } ${railDrag.draggingId === navItem.recipeId ? "is-dragging" : ""} ${
                    navItem.kind === "recipe" ? "recipe-page-rail__item--draggable" : ""
                  } ${
                    navItem.kind === "recipe" && railShake?.recipeId === navItem.recipeId
                      ? "is-shaking"
                      : ""
                  }`}
                >
                  <button
                    type="button"
                    className="recipe-page-rail__item-main"
                    aria-current={!activeImportId && index === activeNavIndex}
                    onPointerDown={(event) => {
                      if (navItem.kind === "recipe") railDrag.start(event, "recipe", navItem.recipeId);
                    }}
                    onClick={(event) => {
                      // A completed drag isn't a click — don't also navigate.
                      if (railDrag.didDrag()) {
                        event.preventDefault();
                        return;
                      }
                      goToSlide(index);
                    }}
                  >
                    <span className="recipe-page-rail__num">{railPageLabel(navItem)}</span>
                    <LazyRailThumb
                      scrollRef={railScrollRef}
                      className={`recipe-page-rail__thumb${mutedThumb(sheets[navItem.sheetIndex]) ? " is-muted" : ""}`}
                      placeholder={<div className="recipe-page-scaler" aria-hidden />}
                    >
                      <ScaledPage
                        sheet={sheets[navItem.sheetIndex]}
                        isLastSheet={navItem.sheetIndex === sheets.length - 1}
                        activeSlotIndex={navItem.slotIndex}
                        activeSide="front"
                        scale={RAIL_SCALE[cardSize]}
                        size={previewCardSize}
                        template={previewTemplate}
                        fontScale={previewFontScale}
                        preset={projectMeta.meta.cookbookPreset}
                        pageLooks={projectMeta.meta.pageLooks}
                        sampleLines={projectMeta.meta.sampleLines}
                        photoScale={previewPhotoScale}
                        doubleSided={continueOnBack}
                        showDescription={previewDescriptionOn}
                        showCutLines={false}
                        // Rail thumbnails paint a flat CSS stand-in for the
                        // decorative layer (print.css); rendering the real one
                        // at ~1/11 scale is thousands of masked-out DOM nodes.
                        showDecoration={false}
                        cookbookMode={Boolean(projectMeta.meta.cookbookMode)}
                      />
                    </LazyRailThumb>
                    <span className="recipe-page-rail__label">
                      <span className="recipe-page-rail__title">{navItem.label}</span>
                      <span className="recipe-page-rail__meta">{navItem.pageLabel}</span>
                      {navItem.kind === "recipe" && linkedNote?.(navItem.recipeId) && (
                        <span className="recipe-page-rail__linked">{linkedNote(navItem.recipeId)}</span>
                      )}
                    </span>
                  </button>
                </div>
              </div>
              {rowIndex === pendingAnchorRowIndex && (
                <PendingImportRows
                      items={pendingImportItems}
                      nested={pendingNested}
                      onSelect={onSelectImport}
                      activeId={activeImportId}
                    />
              )}
              </Fragment>
            );
          });
            })()}

          {/* Keep pending imports visible without pretending a page or image
              exists yet. The real page appears only once parsing completes. */}
          {pendingAnchorRowIndex === -1 && !pendingBeforeBackCover && pendingRows}

          {/* A book with every page deleted has no spreads, so the rail above
              drew nothing to anchor the front pages to; they all go here. */}
          {showBookPageAdds &&
            !cookbookView &&
            renderAddPages(missingBookPages.filter((page) => page !== "back-cover"))}
          {showBookPageAdds &&
            missingBookPages.includes("back-cover") &&
            renderAddPages(["back-cover"])}

          {/* Add one more, at the end of the list it joins. Not shown on an
              empty project, where the deck and the rail header are both already
              asking for the first recipe, and not in the organizer, which is
              for rearranging what is here rather than bringing more in. */}

          {tileMenu && (
            <MoveToSectionMenu
              anchor={tileMenu}
              heading={tileMenu.label}
              sections={tileMenuSections}
              onMove={(sectionId) =>
                sectionId === NOT_IN_A_CHAPTER
                  ? removeRecipesFromChapter(tileMenu.ids)
                  : moveRecipesToSection(tileMenu.ids, sectionId)
              }
              onNewSection={() => makeSectionFromSelection(new Set(tileMenu.ids))}
              onPrintAsCards={printAsCards ? () => printAsCards(tileMenu.ids) : undefined}
              onClose={() => setTileMenu(null)}
            />
          )}
        </nav>
  );
}

/**
 * One matching recipe's change, on its organizer tile: the first line it
 * touches with the old words struck and the new ones beside them, and how many
 * more. Seeing the change is what makes "Replace in 14 recipes" safe to press.
 */
function ReplacePreview({
  plan,
  replacing,
  linked,
}: {
  plan: RecipeReplacePlan;
  /** Finding only: the match is highlighted, with nothing struck or added. */
  replacing: boolean;
  linked: string | null;
}) {
  const first = plan.changes[0];
  if (!first) return null;
  if (!replacing) {
    return (
      <>
        <span className="recipe-page-rail__replace-preview">
          {first.before.slice(0, first.start)}
          <mark>{first.before.slice(first.start, first.end)}</mark>
          {first.before.slice(first.end)}
        </span>
        {plan.count > 1 && <span className="recipe-page-rail__replace-more">{plan.count - 1} more</span>}
      </>
    );
  }
  return (
    <>
      <span className="recipe-page-rail__replace-preview">
        {first.before.slice(0, first.start)}
        <del>{first.before.slice(first.start, first.end)}</del>
        {first.replacement && <ins>{first.replacement}</ins>}
        {first.before.slice(first.end)}
      </span>
      {plan.wouldEmpty ? (
        <span className="recipe-page-rail__replace-warn">Skipped: it would leave the recipe empty</span>
      ) : (
        (plan.count > 1 || linked) && (
          <span className="recipe-page-rail__replace-more">
            {[plan.count > 1 ? `${plan.count - 1} more` : null, linked].filter(Boolean).join(" · ")}
          </span>
        )
      )}
    </>
  );
}
