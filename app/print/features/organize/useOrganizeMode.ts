"use client";

/**
 * The organizer (the `organize` feature, docs/print-architecture.md; roadmap
 * Initiative 1, A-3): opening and closing it with the rail's FLIP expansion,
 * and its "Move to" and "Remove from chapter" actions. Moved out of the page
 * unchanged. Whether it is open stays page state for now: the deck and rail
 * read it before this hook runs.
 */
import { MutableRefObject, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { track } from "@/lib/analytics";
import { organizeFlipProgress } from "@/lib/organizeFlip";
import { Section } from "@/types/recipe";
import { useBookSortStore, useProjectMetaStore } from "@/app/print/state/stores";

export interface OrganizeModeDeps {
  railScrollRef: MutableRefObject<HTMLElement | null>;
  itemIdsForSection: (sectionId: string) => string[];
  sections: Section[];
}

export function useOrganizeMode({ railScrollRef, itemIdsForSection, sections, allowReorder = () => true }: OrganizeModeDeps & { allowReorder?: () => boolean }) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { markCustomOrder } = useBookSortStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  // The organizer's own state, owned here since A-3 (it sat in the print page).
  const [organizeMode, setOrganizeMode] = useState(false);
  // `organizeWide` drives the panel width, `organizeMode` the rail's internal
  // grid layout. They toggle together, but entering/leaving runs a FLIP first
  // (see enterOrganizeMode) so the recipe tiles physically slide between their
  // page-list positions and their organizer-grid positions — a rearrange, not
  // a fade. `organizeAnimating` marks that window so the width can snap to its
  // target instantly (the FLIP is what animates), instead of transitioning.
  const [organizeWide, setOrganizeWide] = useState(false);
  const [organizeAnimating, setOrganizeAnimating] = useState(false);
  const organizeTimers = useRef<number[]>([]);
  // Organize is now an in-page MODE (the rail expands to a full drag-drop
  // surface, center + right panels collapse), not a modal. Entering it never
  // computes or applies a suggestion — the user's live sections are the truth.
  //
  // Entering/leaving plays a FLIP WHILE the panel expands: the shell's columns
  // animate (CSS transition, so the rail visibly grows to the right), and every
  // frame each recipe tile is re-projected from its old page-list position
  // toward wherever it currently lays out — so the tiles slide and resize into
  // their new grid cells in step with the expansion, a rearrange rather than a
  // fade. Chrome that exists in only one mode (the organizer header, add-recipe
  // cards) fades in behind the moving tiles.
  const ORGANIZE_FLIP_MS = 460;
  // The in-flight FLIP (its rAF id + a finalizer that clears the tiles' inline
  // transforms), so a rapid re-toggle can cancel and clean up before restarting.
  const organizeFlipRef = useRef<{ raf: number; finalize: () => void } | null>(null);
  useEffect(
    () => () => {
      organizeTimers.current.forEach((id) => window.clearTimeout(id));
      organizeFlipRef.current?.finalize();
    },
    [],
  );
  function clearOrganizeTimers() {
    organizeTimers.current.forEach((id) => window.clearTimeout(id));
    organizeTimers.current = [];
  }
  function organizeReducedMotion() {
    return (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }
  function runOrganizeFlip(mutate: () => void) {
    const shell = railScrollRef.current?.closest(".recipe-print-shell") as HTMLElement | null;
    if (!shell || organizeReducedMotion() || typeof document === "undefined") {
      mutate();
      return;
    }
    // Cancel + clean up any FLIP still running before measuring the "before".
    organizeFlipRef.current?.finalize();

    const parseCols = () =>
      window
        .getComputedStyle(shell)
        .gridTemplateColumns.split(" ")
        .map((v) => parseFloat(v));
    // Whether we can drive the 3-column expansion (desktop grid layout only).
    const fromCols = parseCols();
    const canAnimateWidth = fromCols.length === 3 && fromCols.every((v) => !Number.isNaN(v));

    const selector = "[data-organize-flip]";
    const firstRects = new Map<string, DOMRect>();
    shell.querySelectorAll<HTMLElement>(selector).forEach((node) => {
      firstRects.set(node.dataset.organizeFlip!, node.getBoundingClientRect());
    });

    // Apply the layout change (grid vs list, plus the --organize-wide end state).
    flushSync(() => {
      setOrganizeAnimating(true);
      mutate();
    });

    // Read the target column widths, then pin the columns back to their start so
    // the panel can be widened frame by frame instead of snapping. Done with the
    // shell's own transition suppressed so neither read nor pin animates.
    let toCols: number[] = [];
    const prevShellTransition = shell.style.transition;
    if (canAnimateWidth) {
      shell.style.transition = "none";
      shell.style.gridTemplateColumns = "";
      toCols = parseCols();
      shell.style.gridTemplateColumns = fromCols.map((v) => `${v}px`).join(" ");
      // Commit the pinned start width before the first frame paints.
      void shell.offsetWidth;
    }

    const nodes = Array.from(shell.querySelectorAll<HTMLElement>(selector))
      .map((el) => ({ el, prev: firstRects.get(el.dataset.organizeFlip!) }))
      .filter(
        (n): n is { el: HTMLElement; prev: DOMRect } =>
          Boolean(n.prev) && n.prev!.width > 0 && n.prev!.height > 0,
      );

    const widthOk = canAnimateWidth && toCols.length === 3 && toCols.every((v) => !Number.isNaN(v));
    if (nodes.length === 0 && !widthOk) {
      shell.style.gridTemplateColumns = "";
      shell.style.transition = prevShellTransition;
      setOrganizeAnimating(false);
      return;
    }

    // Suppress the tiles' own transform transition so our per-frame writes land
    // immediately instead of lagging behind.
    nodes.forEach((n) => {
      n.el.style.transition = "none";
    });

    const finalize = () => {
      if (organizeFlipRef.current) window.cancelAnimationFrame(organizeFlipRef.current.raf);
      // Hand the columns back to CSS (the --organize-wide / base class value).
      shell.style.gridTemplateColumns = "";
      shell.style.transition = prevShellTransition;
      nodes.forEach((n) => {
        n.el.style.transform = "";
        n.el.style.transformOrigin = "";
        n.el.style.transition = "";
      });
      organizeFlipRef.current = null;
      setOrganizeAnimating(false);
    };

    const start = performance.now();

    const frame = (nowTs: number) => {
      // One eased progress shared by the width expansion and the tile FLIP.
      const e = organizeFlipProgress(nowTs, start, ORGANIZE_FLIP_MS);
      // Widen (or narrow) the panel columns for this frame.
      if (widthOk) {
        shell.style.gridTemplateColumns = fromCols
          .map((from, i) => `${from + (toCols[i] - from) * e}px`)
          .join(" ");
      }
      // Clear transforms first so getBoundingClientRect reads each tile's true
      // laid-out position at the current (this-frame) width.
      nodes.forEach((n) => {
        n.el.style.transform = "";
      });
      const nowRects = nodes.map((n) => n.el.getBoundingClientRect());
      nodes.forEach((n, i) => {
        const now = nowRects[i];
        if (now.width === 0 || now.height === 0) return;
        // Rendered = lerp(old, live, e): exactly the old spot at t=0, the final
        // cell at t=1, tracking the expanding layout in between.
        const tx = (1 - e) * (n.prev.left - now.left);
        const ty = (1 - e) * (n.prev.top - now.top);
        const sx = e + (1 - e) * (n.prev.width / now.width);
        const sy = e + (1 - e) * (n.prev.height / now.height);
        n.el.style.transformOrigin = "top left";
        n.el.style.transform = `translate(${tx}px, ${ty}px) scale(${sx}, ${sy})`;
      });
      if (e < 1) {
        organizeFlipRef.current = { raf: window.requestAnimationFrame(frame), finalize };
      } else {
        finalize();
      }
    };

    organizeFlipRef.current = { raf: window.requestAnimationFrame(frame), finalize };
  }
  function enterOrganizeMode() {
    if (organizeMode) return;
    track("relayout_started", {});
    clearOrganizeTimers();
    runOrganizeFlip(() => {
      setOrganizeMode(true);
      setOrganizeWide(true);
    });
  }
  function exitOrganizeMode() {
    clearOrganizeTimers();
    runOrganizeFlip(() => {
      setOrganizeMode(false);
      setOrganizeWide(false);
    });
  }
  // The tile menu's "Move to" — the same commit a drag makes, for cooks who
  // would rather pick a section than drag across a long book. Moved recipes
  // land at the end of the receiving section, in book order.
  function moveRecipesToSection(ids: string[], sectionId: string) {
    if (ids.length === 0) return;
    // Rearranging a book is Studio's: refused, the Studio dialog opens.
    if (!allowReorder()) return;
    markCustomOrder();
    const moving = new Set(ids);
    projectMeta.moveItems(
      ids,
      sectionId,
      itemIdsForSection(sectionId).filter((itemId) => !moving.has(itemId)).length,
    );
    track("cookbook_recipes_moved_to_section", { count: ids.length, via: "tile_menu" });
  }
  /** Out of their chapter, into the recipes in no chapter: the book's group
      with no name, or a new one at the end when every recipe is in a
      chapter. */
  function removeRecipesFromChapter(ids: string[]) {
    if (!allowReorder()) return;
    const target = sections.find((section) => !section.title?.trim())?.id ?? projectMeta.addSection();
    moveRecipesToSection(ids, target);
  }

  return { organizeMode, organizeWide, organizeAnimating, enterOrganizeMode, exitOrganizeMode, moveRecipesToSection, removeRecipesFromChapter };
}
