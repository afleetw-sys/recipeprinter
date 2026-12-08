/**
 * What the rail and the deck list, derived from the book (A-3, out of the print
 * page): chapter titles and lookups, the rail's rows, the first page of each
 * sheet, and the imports still arriving, standing in or failed. Memos only, no
 * effects, so where it is called changes no effect order.
 */
import { useCallback, useMemo } from "react";
import { type NavItem } from "@/lib/usePrintSheets";
import { Section } from "@/types/recipe";
import { useAddTargetStore, useQueueStore } from "@/app/print/state/stores";

export interface DeckModelDeps {
  sections: Section[];
  navItems: NavItem[];
  isOursToAwait: (id: string) => boolean;
}

export function useDeckModel({ sections, navItems, isOursToAwait }: DeckModelDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { replacing } = useAddTargetStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const queue = useQueueStore();
  // Per-recipe photo now travels baked into each slot's `showPhoto` (resolved
  // in usePrintSheets against the committed frame), so there's no global
  // preview-photo flag to thread to the faces anymore.

  // Every named section has an opener page, so its divider nav item carries the
  // title and recipe rows never need a synthetic section header.
  const sectionTitleByItemId = useMemo(() => {
    const map = new Map<string, { title?: string; showOpener: boolean }>();
    sections.forEach((section) =>
      section.items.forEach((item) =>
        map.set(item.id, {
          title: section.title,
          showOpener: Boolean(section.title?.trim()),
        }),
      ),
    );
    return map;
  }, [sections]);
  const railRows = useMemo(() => {
    const rows: Array<{ header?: string; navItem: NavItem; index: number }> = [];
    let lastSectionTitle: string | undefined = undefined;
    let seenFirstRecipe = false;
    navItems.forEach((navItem, index) => {
      let header: string | undefined;
      if (navItem.kind === "recipe") {
        const sectionMeta = sectionTitleByItemId.get(navItem.recipeId);
        const title = sectionMeta?.title;
        if (!sectionMeta?.showOpener && title && (!seenFirstRecipe || title !== lastSectionTitle)) {
          header = title;
        }
        lastSectionTitle = title;
        seenFirstRecipe = true;
      }
      rows.push({ header, navItem, index });
    });
    return rows;
  }, [navItems, sectionTitleByItemId]);
  // First nav index for each physical sheet, precomputed once. The deck render
  // needs "is this the first nav item on its sheet?" per slide; doing it inline
  // with `navItems.findIndex` was O(n²) on every render, and this component
  // re-renders on each scroll page-crossing as `activeNavIndex` updates.
  const firstNavIndexBySheet = useMemo(() => {
    const map = new Map<number, number>();
    navItems.forEach((navItem, index) => {
      if (!map.has(navItem.sheetIndex)) map.set(navItem.sheetIndex, index);
    });
    return map;
  }, [navItems]);
  // Precomputed once per `sections` change: recipe item id → its section id,
  // that section's index in `sections`, and the item's index within the
  // section; plus section id → section index. Replaces the per-call linear
  // scans the two lookups below used to do, which ran O(sections × items) for
  // every rail row on every render (i.e. every scroll-driven re-render).
  const sectionLookup = useMemo(() => {
    const byItemId = new Map<string, { sectionId: string; sectionIndex: number; itemIndex: number }>();
    const indexById = new Map<string, number>();
    sections.forEach((section, sectionIndex) => {
      indexById.set(section.id, sectionIndex);
      section.items.forEach((item, itemIndex) => {
        byItemId.set(item.id, { sectionId: section.id, sectionIndex, itemIndex });
      });
    });
    return { byItemId, indexById };
  }, [sections]);
  function sectionAndIndexForItem(itemId: string): { sectionId: string; index: number } | null {
    const hit = sectionLookup.byItemId.get(itemId);
    return hit ? { sectionId: hit.sectionId, index: hit.itemIndex } : null;
  }
  function sectionForNavItem(navItem: NavItem | null): { id: string; index: number } | null {
    if (!navItem) return null;
    if (navItem.kind === "divider") {
      const sectionIndex = sectionLookup.indexById.get(navItem.recipeId);
      return sectionIndex === undefined ? null : { id: navItem.recipeId, index: sectionIndex };
    }
    if (navItem.kind === "recipe") {
      const hit = sectionLookup.byItemId.get(navItem.recipeId);
      return hit ? { id: hit.sectionId, index: hit.sectionIndex } : null;
    }
    return null;
  }
  const itemIdsForSection = useCallback((sectionId: string): string[] => {
    return sections.find((section) => section.id === sectionId)?.items.map((item) => item.id) ?? [];
  }, [sections]);
  /**
   * Change recipe's import, while it runs and until its recipe has a page:
   * the recipe it replaces stands in for it (`replacingRecipe`), so it gets
   * no loading card or rail row of its own. A failure is never hidden: the
   * swap is over, and the failed import shows the usual way.
   */
  const replacingImportIds = useMemo(() => {
    if (!replacing) return null;
    const ids = queue.items
      .filter((item) => !replacing.baseline.has(item.id) && item.status !== "error")
      .map((item) => item.id);
    return ids.length > 0 ? new Set(ids) : null;
  }, [replacing, queue.items]);
  /**
   * Whether the old recipe still has a page to stand in on. After the new one
   * lands, the old page lasts until the sheets are rebuilt; from then until the
   * new page is drawn, the usual loading card holds the slot instead.
   */
  const oldPageShown = Boolean(replacing && navItems.some((navItem) => navItem.recipeId === replacing.oldId));
  const standingIn = Boolean(replacing && (!replacing.landedId || oldPageShown));
  const hiddenImportIds = standingIn ? replacingImportIds : null;
  const replacingRecipe = useMemo(() => {
    if (!replacing || !standingIn || !replacingImportIds) return null;
    const item = queue.items.find((candidate) => replacingImportIds.has(candidate.id));
    return item ? { recipeId: replacing.oldId, item } : null;
  }, [replacing, standingIn, replacingImportIds, queue.items]);
  // Imports started from this page stay in the rail until they either become a
  // real page or the cook removes them. In particular, an error must not vanish
  // merely because it is no longer in the parsing state.
  const pendingImportItems = queue.items.filter((item) =>
    !hiddenImportIds?.has(item.id) && (
    // A failure is TERMINAL, so it is always ours to show — including one that
    // arrived before this page did, or survived a reload. The `isOursToAwait`
    // caution exists because a parse can still be running inside another hook
    // instance we will never hear from; nothing is still running here, so the
    // card renders complete, with working actions, immediately. Left narrow,
    // a failed import reloads into being invisible-but-present in the queue,
    // which is the dead-import-nobody-can-see bug the old toast was chasing.
    item.status === "error"
      ? true
      : item.status === "parsing" && isOursToAwait(item.id)),
  );
  // Carried as items rather than a count so each placeholder is keyed by the
  // import it belongs to — which is what lets a page become that recipe in
  // place instead of one anonymous spinner leaving as another card arrives.
  const parsingImports = pendingImportItems.filter((item) => item.status === "parsing");
  /**
   * Still parsing, plus anything parsed whose page has not landed yet.
   *
   * The deck keeps one placeholder from the moment an import starts until the
   * page that replaces it is actually there. Without the second half the card
   * was pulled the instant parsing ended and the page arrived a beat later,
   * with nothing in between.
   */
  const deckPendingImports = useMemo(() => {
    const paged = new Set(navItems.map((navItem) => navItem.recipeId));
    // Derived, not stored. Holding this in state meant setting it from an
    // effect, which runs AFTER the render that dropped the item from
    // `parsingImports` — so there was still one frame with neither, and the
    // placeholder blinked out and back before the page arrived.
    const waitingForAPage = queue.items.filter(
      (item) =>
        item.status === "ready" &&
        item.recipe &&
        isOursToAwait(item.id) &&
        !paged.has(item.id) &&
        !hiddenImportIds?.has(item.id),
    );
    if (waitingForAPage.length === 0) return parsingImports;
    return [...parsingImports, ...waitingForAPage];
  }, [parsingImports, navItems, queue.items, isOursToAwait, hiddenImportIds]);
  const parsingImportCount = parsingImports.length;
  /**
   * Failures hold their slot instead of becoming a toast.
   *
   * A persistent card answers "what happened to the one I just added?" after
   * a toast would have expired. It deliberately offers one recovery route:
   * reopen the shared Add recipes sheet and choose another source. Repeating
   * the same parse is normally deterministic, and separate paste/photo buttons
   * only recreated part of that sheet here.
   */
  const failedImports = pendingImportItems.filter((item) => item.status === "error");
  const sectionTitleForId = useCallback((sectionId: string): string => {
    return sections.find((section) => section.id === sectionId)?.title?.trim() || "chapter";
  }, [sections]);

  return { itemIdsForSection, sectionTitleForId, parsingImportCount, parsingImports, sectionAndIndexForItem, pendingImportItems, railRows, sectionForNavItem, firstNavIndexBySheet, deckPendingImports, replacingRecipe, failedImports };
}
