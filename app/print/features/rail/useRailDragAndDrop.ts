"use client";

/**
 * Drag to reorder in the rail (the `rail` feature, docs/print-architecture.md;
 * roadmap Initiative 1, A-3): the rows' geometry, measured once per drag, and
 * where a recipe or chapter dropped under the pointer lands, in the page list
 * and in the organizer's grid; and the rail scrolling a new import or chapter
 * into view. Moved out of the page unchanged.
 */
import { Dispatch, MutableRefObject, SetStateAction, useEffect, useRef } from "react";
import { useRailDrag, type RailDragKind, type RailDropResolved } from "@/lib/useRailDrag";
import { QueueItem } from "@/types/recipe";
import { NavItem } from "@/lib/usePrintSheets";
import { useBookSortStore, useDeckFocusStore, useProjectMetaStore } from "@/app/print/state/stores";

export interface RailDragAndDropDeps {
  /** The rail's scrolling list, which every drop is measured against. */
  railScrollRef: MutableRefObject<HTMLElement | null>;
  organizeAnimating: boolean;
  effectiveRailSelection: Set<string>;
  orderedRailSelection: (selection?: ReadonlySet<string>) => string[];
  organizeMode: boolean;
  clearRailSelection: () => void;
  setEditingSectionId: Dispatch<SetStateAction<string | null>>;
  setEditingSectionTitle: Dispatch<SetStateAction<string>>;
  setNewSectionTitleId: Dispatch<SetStateAction<string | null>>;
  itemIdsForSection: (sectionId: string) => string[];
  sectionAndIndexForItem: (itemId: string) => { sectionId: string; index: number; } | null;
  cookbookMode: boolean;
  enterOrganizeMode: () => void;
  navItems: NavItem[];
  pendingImportItems: QueueItem[];
  /** Whether this book's order may change: a cookbook without Studio's asks,
      and refused, the Studio dialog opens and nothing lifts. */
  allowReorder?: () => boolean;
}

export function useRailDragAndDrop({ railScrollRef, organizeAnimating, effectiveRailSelection, orderedRailSelection, organizeMode, clearRailSelection, setEditingSectionId, setEditingSectionTitle, setNewSectionTitleId, itemIdsForSection, sectionAndIndexForItem, cookbookMode, enterOrganizeMode, navItems, pendingImportItems, allowReorder = () => true }: RailDragAndDropDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { markCustomOrder } = useBookSortStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setPendingFocusNavId, pendingRailChapterFocusId, setPendingRailChapterFocusId } = useDeckFocusStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  // ── Rail geometry, measured once per drag rather than once per frame ──────
  // `useRailDrag` re-resolves the drop target on EVERY animation frame, so this
  // ran `querySelectorAll` + `getBoundingClientRect` over every rail row 60
  // times a second — on a 60-recipe book, well over a hundred forced layout
  // reads per frame, interleaved with the auto-scroll's writes to `scrollTop`
  // in the same frame. That read-after-write is the textbook layout thrash.
  //
  // Rows only move when the rail scrolls or its layout changes, never merely
  // because the pointer moved, so a snapshot is valid for the whole drag. The
  // shape mirrors `useDeckScroller`'s `slideCentersRef`/`centersDirtyRef`.
  interface RailGeometry {
    scroller: HTMLElement;
    scrollTop: number;
    recipes: Array<{ id: string; rect: DOMRect }>;
    sections: Array<{ id: string; rect: DOMRect }>;
    newSection: DOMRect | null;
    sectionAdds: Array<{ id: string; rect: DOMRect }>;
    sectionHeads: Array<{ id: string; rect: DOMRect }>;
  }
  const railGeometryRef = useRef<RailGeometry | null>(null);
  const railGeometryDirtyRef = useRef(true);
  const readAll = (scroller: HTMLElement, selector: string, key: string) =>
    Array.from(scroller.querySelectorAll<HTMLElement>(selector))
      .map((el) => ({ id: el.dataset[key] as string, rect: el.getBoundingClientRect() }))
      .filter((entry) => Boolean(entry.id));
  const railGeometry = (scroller: HTMLElement): RailGeometry => {
    const cached = railGeometryRef.current;
    // `scrollTop` is one property read against a hundred-plus rect reads, so
    // comparing it is far cheaper than re-measuring — and it catches both the
    // drag's own auto-scroll and the user scrolling the rail underneath.
    if (
      cached &&
      !railGeometryDirtyRef.current &&
      cached.scroller === scroller &&
      cached.scrollTop === scroller.scrollTop
    ) {
      return cached;
    }
    const newSection = scroller.querySelector<HTMLElement>("[data-rail-new-section]");
    const measured: RailGeometry = {
      scroller,
      scrollTop: scroller.scrollTop,
      recipes: readAll(scroller, "[data-rail-recipe]", "railRecipe"),
      sections: readAll(scroller, "[data-rail-section]", "railSection"),
      newSection: newSection?.getBoundingClientRect() ?? null,
      sectionAdds: readAll(scroller, "[data-rail-section-add]", "railSectionAdd"),
      sectionHeads: readAll(scroller, "[data-rail-section-head]", "railSectionHead"),
    };
    railGeometryRef.current = measured;
    // Entering the organizer runs a FLIP that re-projects every tile each frame
    // (see `runOrganizeFlip`), so during that window there is no stable geometry
    // to cache — stay dirty and keep measuring until it settles.
    railGeometryDirtyRef.current = organizeAnimating;
    return measured;
  };
  const resolveRailDrop = (
    kind: RailDragKind,
    id: string,
    clientX: number,
    clientY: number,
  ): RailDropResolved | null => {
    const scroller = railScrollRef.current;
    if (!scroller) return null;
    const geometry = railGeometry(scroller);
    const midpointIndex = (rects: DOMRect[]) => {
      const i = rects.findIndex((rect) => clientY < rect.top + rect.height / 2);
      return i === -1 ? rects.length : i;
    };
    if (kind === "recipe") {
      // Dragging a recipe that's part of the current selection carries the
      // whole selection, in book order — every tile the cook picked travels
      // with the one under the pointer. Dragging an unselected one moves it
      // alone, and leaves the selection where it is.
      const movingIds = effectiveRailSelection.has(id) ? orderedRailSelection() : [id];
      const moving = new Set(movingIds);
      // Nothing being carried can also be a drop target — a selection can't
      // land on itself, and neither can a single card.
      const rows = geometry.recipes.filter((row) => !moving.has(row.id));

      // The expanded organizer is a 2D card grid, so resolve against the card
      // nearest the pointer and use its left/right half as before/after. The
      // normal page rail below remains a vertical midpoint list.
      if (organizeMode) {
        const contains = (rect: DOMRect) =>
          clientX >= rect.left && clientX <= rect.right && clientY >= rect.top && clientY <= rect.bottom;
        const newSectionRect = geometry.newSection;
        if (newSectionRect) {
          const rect = newSectionRect;
          if (contains(rect)) {
            return {
              indicator: { top: rect.top, left: rect.left, width: rect.width },
              commit: () => {
                const sectionId = projectMeta.addSection("New chapter");
                projectMeta.moveItems(movingIds, sectionId, 0);
                clearRailSelection();
                setEditingSectionId(sectionId);
                setEditingSectionTitle("New chapter");
                setNewSectionTitleId(sectionId);
                setPendingFocusNavId(sectionId);
              },
            };
          }
        }

        // A chapter's header puts the recipe at the START of the chapter,
        // just under the header. Dragging a recipe up past the first one in
        // its own chapter crosses the header, and that is where it meant to
        // go; a folded or empty chapter still takes a drop here too.
        // A folded chapter is only its bar, with nowhere below the heading to
        // open a gap: the whole bar is the target, outlined (Amelia,
        // 2026-11-04).
        const foldedBar = (sectionId: string) =>
          railScrollRef.current
            ?.querySelector(`[data-rail-section-head="${sectionId}"]`)
            ?.closest<HTMLElement>(".recipe-page-rail__section-group--collapsed") ?? null;
        const sectionHead = geometry.sectionHeads.find((entry) => {
          if (contains(entry.rect)) return true;
          const bar = foldedBar(entry.id);
          return bar ? contains(bar.getBoundingClientRect()) : false;
        });
        // An empty chapter's "Drag a recipe here" box IS the target, outlined
        // where it stands. Opening a gap beside it pushed the box, which the
        // pointer was on, out from under the hand, and the whole chapter then
        // collapsed to a new height on the drop.
        const emptyChapterDrop = (sectionId: string) => {
          const add = geometry.sectionAdds.find((entry) => entry.id === sectionId);
          if (!add) return null;
          const rect = add.rect;
          return {
            indicator: { top: rect.top, left: rect.left, width: rect.width, height: rect.height, box: true },
            commit: () => projectMeta.moveItems(movingIds, sectionId, 0),
          };
        };
        if (sectionHead) {
          const sectionId = sectionHead.id;
          const empty = emptyChapterDrop(sectionId);
          if (empty) return empty;
          const bar = foldedBar(sectionId);
          if (bar) {
            const rect = bar.getBoundingClientRect();
            return {
              indicator: { top: rect.top, left: rect.left, width: rect.width, height: rect.height, box: true },
              commit: () => projectMeta.moveItems(movingIds, sectionId, 0),
            };
          }
          const rect = sectionHead.rect;
          return {
            indicator: { top: rect.bottom - 1, left: rect.left, width: rect.width, height: 3 },
            slot: { anchor: `[data-rail-section-head="${sectionId}"]`, place: "after" },
            commit: () => projectMeta.moveItems(movingIds, sectionId, 0),
          };
        }

        const sectionAdd = geometry.sectionAdds.find((entry) => contains(entry.rect));
        if (sectionAdd) return emptyChapterDrop(sectionAdd.id);

        const candidates = rows.filter((row) => row.rect.width > 0 && row.rect.height > 0);
        const distanceTo = (rect: DOMRect) => {
          const dx = Math.max(rect.left - clientX, 0, clientX - rect.right);
          const dy = Math.max(rect.top - clientY, 0, clientY - rect.bottom);
          return dx * dx + dy * dy;
        };

        // The chapter the pointer is in owns the drop: anywhere inside its
        // frame, cards or empty space, puts the recipe in that chapter. It used
        // to go to the nearest card in the whole book, so the space beside a
        // chapter's last card handed the recipe to the chapter above. Between
        // frames, the nearest chapter takes it, so there is no dead gap.
        const chapters = geometry.sections.filter((entry) => entry.rect.width > 0 && entry.rect.height > 0);
        const chapter =
          chapters.find((entry) => contains(entry.rect)) ??
          (chapters.length > 0
            ? chapters.reduce((closest, entry) =>
                distanceTo(entry.rect) < distanceTo(closest.rect) ? entry : closest,
              )
            : null);
        const inside = (outer: DOMRect, inner: DOMRect) => {
          const x = inner.left + inner.width / 2;
          const y = inner.top + inner.height / 2;
          return x >= outer.left && x <= outer.right && y >= outer.top && y <= outer.bottom;
        };
        const chapterRows = chapter ? candidates.filter((row) => inside(chapter.rect, row.rect)) : candidates;

        if (chapter) {
          const sectionId = chapter.id;
          const atEnd = () =>
            projectMeta.moveItems(
              movingIds,
              sectionId,
              itemIdsForSection(sectionId).filter((x) => !moving.has(x)).length,
            );
          // A folded chapter is its bar: the whole bar is the target.
          const bar = foldedBar(sectionId);
          if (bar) {
            const rect = bar.getBoundingClientRect();
            return {
              indicator: { top: rect.top, left: rect.left, width: rect.width, height: rect.height, box: true },
              commit: () => projectMeta.moveItems(movingIds, sectionId, 0),
            };
          }
          if (chapterRows.length === 0) {
            // Nothing to drop beside. An empty chapter outlines its own box;
            // one with no box (filtered, say) opens the gap under its heading.
            const empty = emptyChapterDrop(sectionId);
            if (empty) return empty;
            const head = geometry.sectionHeads.find((entry) => entry.id === sectionId);
            const rect = head?.rect ?? chapter.rect;
            return {
              indicator: { top: rect.top, left: rect.left, width: rect.width },
              slot: head ? { anchor: `[data-rail-section-head="${sectionId}"]`, place: "after" } : undefined,
              commit: atEnd,
            };
          }
          // Past the last card in reading order (beside it, or below its row):
          // the end of the chapter, not before some card in the row above.
          const last = chapterRows[chapterRows.length - 1]!;
          if (clientY > last.rect.bottom || (clientY >= last.rect.top && clientX > last.rect.right)) {
            return {
              indicator: {
                top: last.rect.top,
                left: last.rect.right + 1,
                width: 3,
                height: last.rect.height,
              },
              slot: { anchor: `[data-rail-recipe="${last.id}"]`, place: "after" },
              commit: atEnd,
            };
          }
        }

        if (chapterRows.length === 0) return null;
        const target = chapterRows.reduce((closest, row) =>
          distanceTo(row.rect) < distanceTo(closest.rect) ? row : closest,
        );
        // The organizer lays recipes out in a grid, in reading order. Over a
        // row, the left or right half of the nearest recipe decides before or
        // after it (a vertical line); between rows, its top or bottom half
        // does (a horizontal line).
        const useHorizontalEdge = clientY >= target.rect.top && clientY <= target.rect.bottom;
        const after = useHorizontalEdge
          ? clientX >= target.rect.left + target.rect.width / 2
          : clientY >= target.rect.top + target.rect.height / 2;
        const indicator = useHorizontalEdge
          ? {
              top: target.rect.top,
              left: after ? target.rect.right + 1 : target.rect.left - 4,
              width: 3,
              height: target.rect.height,
            }
          : {
              top: after ? target.rect.bottom - 1 : target.rect.top - 2,
              left: target.rect.left,
              width: target.rect.width,
              height: 3,
            };
        return {
          indicator,
          // The card makes room: an empty slot opens where it will land.
          slot: { anchor: `[data-rail-recipe="${target.id}"]`, place: after ? "after" : "before" },
          commit: () => {
            const location = sectionAndIndexForItem(target.id);
            if (!location) return;
            const ids = itemIdsForSection(location.sectionId).filter((x) => !moving.has(x));
            const targetIndex = ids.indexOf(target.id);
            projectMeta.moveItems(
              movingIds,
              location.sectionId,
              Math.max(0, targetIndex + (after ? 1 : 0)),
            );
          },
        };
      }

      // The flat list drops beside another recipe, so it needs one. The
      // organizer above doesn't: a book's only recipe still goes into an empty
      // chapter, which an early return here used to forbid.
      if (rows.length === 0) return null;
      const k = midpointIndex(rows.map((r) => r.rect));
      const before = k < rows.length ? rows[k] : rows[rows.length - 1];
      const indicator = {
        top: (k < rows.length ? before.rect.top : before.rect.bottom) - (k < rows.length ? 5 : -5),
        left: before.rect.left,
        width: before.rect.width,
      };
      const commit = () => {
        if (k < rows.length) {
          const target = sectionAndIndexForItem(rows[k].id);
          if (!target) return;
          const ids = itemIdsForSection(target.sectionId).filter((x) => !moving.has(x));
          const idx = ids.indexOf(rows[k].id);
          projectMeta.moveItems(movingIds, target.sectionId, idx < 0 ? ids.length : idx);
        } else {
          const last = sectionAndIndexForItem(rows[rows.length - 1].id);
          if (!last) return;
          projectMeta.moveItems(
            movingIds,
            last.sectionId,
            itemIdsForSection(last.sectionId).filter((x) => !moving.has(x)).length,
          );
        }
      };
      return { indicator, commit };
    }
    const groups = geometry.sections;
    if (groups.length === 0) return null;
    const k = midpointIndex(groups.map((g) => g.rect));
    const anchor = k < groups.length ? groups[k] : groups[groups.length - 1];
    const indicator = {
      top: (k < groups.length ? anchor.rect.top : anchor.rect.bottom) - (k < groups.length ? 6 : -6),
      left: anchor.rect.left,
      width: anchor.rect.width,
    };
    const targetId = k < groups.length ? groups[k].id : null;
    const commit = () => {
      const metaIds = projectMeta.meta.sections.map((section) => section.id);
      const from = metaIds.indexOf(id);
      if (from === -1) return;
      const without = metaIds.filter((x) => x !== id);
      const at = targetId && without.includes(targetId) ? without.indexOf(targetId) : without.length;
      projectMeta.reorderSections(from, at);
    };
    return { indicator, commit };
  };
  const railDrag = useRailDrag(
    railScrollRef,
    resolveRailDrop,
    (kind) => {
      // Only the cookbook rail opens the organizer on a recipe drag; the flat
      // (non-cookbook) rail reorders the card list in place via the same drag.
      if (kind === "recipe" && !organizeMode && cookbookMode) enterOrganizeMode();
      if (kind === "recipe") markCustomOrder();
    },
    (kind, id) =>
      kind === "recipe" && effectiveRailSelection.has(id) ? effectiveRailSelection.size : 1,
    () => {
      railGeometryDirtyRef.current = true;
    },
    () => !cookbookMode || allowReorder(),
  );
  // Everything that can move rail rows WITHOUT scrolling the rail — the drag
  // classes landing on the commit after `onBegin`, the organizer's grid/list
  // switch, and any change to the page list itself. Scroll-driven movement is
  // caught by the `scrollTop` comparison inside `railGeometry`.
  useEffect(() => {
    railGeometryDirtyRef.current = true;
  }, [railDrag.draggingId, organizeMode, organizeAnimating, navItems]);
  // Bring the pending status into view as soon as the dialog hands the import
  // to the queue. This also works for retries because the same row changes back
  // from error to parsing in place.
  useEffect(() => {
    if (pendingImportItems.length === 0) return;
    const frame = window.requestAnimationFrame(() => {
      railScrollRef.current
        ?.querySelector<HTMLElement>("[data-pending-import]")
        ?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingImportItems.length, railScrollRef]);
  // A freshly added chapter's rail row isn't reliably in the DOM by the next
  // frame — same race the pending-page scroll below retries for, since both
  // wait on a row that only exists once the rail has re-rendered off a
  // state update a few commits upstream of this effect. Retry across a
  // bounded run of frames rather than trusting the first one, then scroll to
  // the row and select the "New chapter" placeholder so typing a real name
  // replaces it outright.
  useEffect(() => {
    if (!pendingRailChapterFocusId) return;
    let frame = 0;
    let attempts = 0;
    const tryFocus = () => {
      const header = railScrollRef.current?.querySelector<HTMLElement>(
        `[data-rail-section="${pendingRailChapterFocusId}"] .recipe-page-rail__section-header`,
      );
      const input = header?.querySelector<HTMLInputElement>('input[aria-label="Chapter name"]');
      if (!header || !input) {
        attempts += 1;
        if (attempts < 30) frame = window.requestAnimationFrame(tryFocus);
        return;
      }
      header.scrollIntoView({ behavior: "smooth", block: "nearest" });
      input.focus();
      input.select();
      setPendingRailChapterFocusId(null);
    };
    frame = window.requestAnimationFrame(tryFocus);
    return () => window.cancelAnimationFrame(frame);
  }, [pendingRailChapterFocusId, setPendingRailChapterFocusId, railScrollRef]);

  return { railDrag };
}
