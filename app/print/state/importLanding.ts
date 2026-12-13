"use client";

/**
 * Where imported recipes land, and Swap recipe, on the print page (the
 * `Workflows` owner, docs/print-architecture.md; roadmap Initiative 1, A-2).
 * Moved out of the page unchanged; the rules are lib/book/landing.ts.
 *
 * Two hooks, because the page needs the target and the swap early (the deck
 * draws the old recipe standing in) and the effects late, where they always
 * ran: effects run in the order they're declared, and the arrival effect
 * reads what the ones before it settled.
 */
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { track } from "@/lib/analytics";
import { withReplaceIntent } from "@/lib/withReplaceIntent";
import { replacementTarget } from "@/lib/addRecipeTarget";
import { addTargetFrom, NO_ADD_TARGET, planLanding, swapOutcome, type AddTarget, type Swap } from "@/lib/book/landing";
import type { QueueItem } from "@/types/recipe";
import { useAddTargetStore, useDeckFocusStore, usePrintJobStore, useQueueStore } from "./stores";

/**
 * The recipe Change recipe is replacing, while its replacement imports: that
 * recipe's own page shows the loading state, and no loading card of its own
 * is added beside it. `landedId` is set once the new recipe has taken the old
 * one's place, and this clears when that recipe has a page. State, unlike the
 * swap, because the deck draws from it.
 */
export interface Replacing {
  oldId: string;
  baseline: ReadonlySet<string>;
  landedId?: string;
}

/** The add target and the swap: what the next import is aimed at. */
export function useAddTarget() {
  const [addTarget, setAddTarget] = useState<AddTarget>(NO_ADD_TARGET);
  /**
   * The swap in progress. A ref, not state: the dialog adds and closes in one
   * click, and the close must see the add.
   */
  const swapRef = useRef<Swap | null>(null);
  const [replacing, setReplacing] = useState<Replacing | null>(null);

  /** Stable (a state setter). */
  const aimAdd = setAddTarget as (target: AddTarget) => void;

  /** Swap recipe opened: the next new recipe replaces `oldId`, and its loading card waits beside it. */
  const startSwap = useCallback((oldId: string, target: AddTarget) => {
    setAddTarget({ ...target, afterRecipeId: oldId });
    swapRef.current = { oldId, baseline: null };
  }, []);

  /** Another Add took over: nothing is being replaced. */
  const cancelSwap = useCallback(() => {
    swapRef.current = null;
  }, []);

  /** Something was committed in a Swap dialog: from here, the next new recipe replaces. */
  const armSwap = useCallback((queueIds: Iterable<string>) => {
    const swapping = swapRef.current;
    if (swapping && !swapping.baseline) {
      const baseline = new Set(queueIds);
      swapRef.current = { oldId: swapping.oldId, baseline };
      setReplacing({ oldId: swapping.oldId, baseline });
    }
  }, []);

  return { addTarget, aimAdd, setAddTarget, swapRef, replacing, setReplacing, startSwap, cancelSwap, armSwap };
}

/**
 * Pulls recipes added via the Add dialog into this print job once they
 * finish importing, keeps running after the dialog closes (a slow import
 * still lands here), completes or abandons a swap, and stops the old recipe
 * standing in once its replacement has a page.
 */
export function useImportArrival({ sections, navItems, isOursToAwait, itemIdsForSection, moveProjectItem, onArrived }: {
  sections: ReadonlyArray<{ id: string; items: ReadonlyArray<{ id: string }> }>;
  /** The deck's pages, in order. */
  navItems: ReadonlyArray<{ recipeId?: string }>;
  /** Imports this page started (not ones already queued before it opened). */
  isOursToAwait: (id: string) => boolean;
  itemIdsForSection: (sectionId: string) => string[];
  moveProjectItem: (id: string, sectionId: string, index: number) => void;
  /** After the recipes land: anything the page does with them (a cookbook shows a recipe's own photo). */
  onArrived: (arrived: QueueItem[], swapped: boolean) => void;
}) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const landing = useAddTargetStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setPendingFocusRecipeId } = useDeckFocusStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const queue = useQueueStore();
  const { items, addToJob, removeFromJob, markSettling } = usePrintJobStore();
  const { addTarget, aimAdd, setAddTarget, swapRef, replacing, setReplacing } = landing;
  const swapRefStable: MutableRefObject<Swap | null> = swapRef;

  useEffect(() => {
    const newlyReady = queue.items.filter(
      (item) =>
        item.status === "ready" &&
        item.recipe &&
        isOursToAwait(item.id) &&
        !(items ?? []).some((existing) => existing.id === item.id),
    );
    const swapping = swapRefStable.current;
    const plan = planLanding({
      newlyReady: newlyReady.map((item) => item.id),
      target: addTarget,
      sectionIds: sections.map((section) => section.id),
      sectionLength: (sectionId) => itemIdsForSection(sectionId).length,
      swap: swapping,
      navRecipeIds: navItems.map((navItem) => navItem.recipeId),
    });
    if (!plan) return;
    addToJob(plan.add);
    plan.moves.forEach((move) => moveProjectItem(move.id, move.sectionId, move.index));
    // Swap recipe: the first recipe the swap brought in has taken the old
    // one's place (it was moved to that index above), so the old one goes now.
    if (swapping && plan.swappedIn) {
      const swappedIn = plan.swappedIn;
      swapRefStable.current = null;
      setReplacing((current) => (current ? { ...current, landedId: swappedIn } : current));
      // Until the new recipe's page is drawn, its loading card stands where
      // the old one was: after the page before it.
      setAddTarget((current) => ({ ...current, afterRecipeId: plan.afterRecipeIdWhileSwapping }));
      removeFromJob([swapping.oldId]);
      queue.remove(swapping.oldId);
      setPendingFocusRecipeId(swappedIn);
      withReplaceIntent((intent) => track("change_recipe_completed", { tipSeen: intent.changeRecipeTipHistory().tipSeen }));
    }
    setPendingFocusRecipeId((current) => current ?? plan.focus);
    markSettling(plan.add);
    onArrived(newlyReady, Boolean(swapping && plan.swappedIn));
    // `onArrived` and the deck's pages are read at arrival time only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.items, items, itemIdsForSection, isOursToAwait, moveProjectItem, addTarget.index, addTarget.sectionId, sections]);

  // A swap whose dialog added nothing new (a link already in the deck) is over:
  // the current recipe stays. One whose import failed still replaces it: the
  // cook asked for the old recipe to go, so the failure takes its place, the
  // way "Try another way" puts its import where the failed card stood.
  useEffect(() => {
    const swapping = swapRefStable.current;
    const outcome = swapOutcome(swapping, queue.items);
    if (outcome === "over") swapRefStable.current = null;
    if (outcome !== "failed" || !swapping) return;
    swapRefStable.current = null;
    // Read before the remove, while the old recipe still has a place.
    aimAdd(addTargetFrom(replacementTarget(swapping.oldId, sections)));
    removeFromJob([swapping.oldId]);
    queue.remove(swapping.oldId);
    // `sections` is read only when a swap fails, at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.items]);

  // The old recipe stops standing in once the new one has its page, or once
  // the swap is off: the import failed, added nothing new, or was removed,
  // the old recipe went, or another Add took over (each clears the swap).
  useEffect(() => {
    if (!replacing) return;
    if (replacing.landedId) {
      const landedId = replacing.landedId;
      if (navItems.some((navItem) => navItem.recipeId === landedId) || !queue.items.some((item) => item.id === landedId)) {
        setReplacing(null);
      }
      return;
    }
    // Not "no import yet": a link is added to the queue a beat after the
    // swap is armed. The swap-over effect above decides that, on a queue change.
    // Functional, because the arrival effect clears the swap and marks the
    // landing in the same pass: a plain null here would undo that mark.
    if (!swapRefStable.current || !queue.items.some((item) => item.id === replacing.oldId)) {
      setReplacing((current) => (current?.landedId ? current : null));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replacing, navItems, queue.items]);
}

