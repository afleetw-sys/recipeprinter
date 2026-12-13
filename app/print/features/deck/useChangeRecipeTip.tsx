"use client";

/**
 * Noticing a recipe replaced by hand, and the tip that points at Change
 * recipe when it happens (lib/replaceIntent; the state is
 * app/print/state/changeRecipeTip). One in, one out on a deck of one: delete
 * then import, import then delete, or a home import followed by deleting the
 * old project on Projects. Cookbooks never match.
 */
import { useEffect } from "react";
import dynamic from "next/dynamic";
import { useCookPilotAuth } from "@/components/CookPilotAuth";
import { track } from "@/lib/analytics";
import type { PendingDelete } from "@/lib/book/deletion";
import type { QueueItem } from "@/types/recipe";
import { isDeckMobile } from "@/lib/useDeckScroller";

/** Loaded when needed: none of it is in /print's first load (scripts/bundle-budget.mjs). */
const replaceIntent = () => import("@/lib/replaceIntent");
import {
  useAddDialogStore,
  useAddTargetStore,
  useChangeRecipeTipStore,
  usePendingDeleteStore,
  usePrintJobStore,
  useProjectMetaStore,
} from "@/app/print/state/stores";

/** Called once, by the page: earns and shows the tip, and says what the page reports to it. */
export function useChangeRecipeTip() {
  const tip = useChangeRecipeTipStore();
  const { items } = usePrintJobStore();
  const { meta } = useProjectMetaStore();
  const { pendingDelete } = usePendingDeleteStore();
  const { showAddRecipeDialog } = useAddDialogStore();
  const { swapRef } = useAddTargetStore();
  const { user, ready: authReady } = useCookPilotAuth();
  const cookbookMode = meta.cookbookMode;
  const { earned, showing, setEarned, setShowing, answer } = tip;

  const readyRecipeIds = () =>
    (items ?? []).filter((item) => item.status === "ready" && item.recipe).map((item) => item.id);

  /** A recipe arriving in, or leaving, a recipe-cards deck. A match is counted, and earns the tip. */
  function noteDeckChange(kind: "arrived" | "removed", recipeId: string, before: number, after: number) {
    const projectId = meta.projectId;
    if (cookbookMode || !projectId) return;
    const entry = { kind, at: Date.now(), owner: user?.uid ?? null, projectId, recipeId, before, after };
    void replaceIntent().then((intent) => {
      const match = intent.recordReplaceEntry(entry);
      if (!match) return;
      track("recipe_replaced_by_hand", { route: match.route, ...intent.changeRecipeTipHistory() });
      if (intent.changeRecipeTipEligible()) setEarned(match.route);
    });
  }

  // A tip earned on Projects (the old project deleted after a home import),
  // shown here, where Change recipe is. Only for the account that earned it.
  useEffect(() => {
    if (!authReady || cookbookMode || items === null) return;
    void replaceIntent().then((intent) => {
      const route = intent.takePendingChangeRecipeTip(user?.uid ?? null);
      if (route && intent.changeRecipeTipEligible()) setEarned(route);
    });
  }, [authReady, user, cookbookMode, items === null]); // eslint-disable-line react-hooks/exhaustive-deps

  // Shows an earned tip once the deck has settled on its one recipe, with no
  // dialog open over it and no import or swap still running.
  useEffect(() => {
    if (!earned || showing) return;
    if (cookbookMode || pendingDelete || showAddRecipeDialog || swapRef.current) return;
    const deck = items ?? [];
    if (deck.length !== 1 || deck[0]!.status !== "ready" || !deck[0]!.recipe) return;
    setEarned(null);
    const recipeId = deck[0]!.id;
    void replaceIntent().then((intent) => {
      if (!intent.changeRecipeTipEligible()) return;
      intent.markChangeRecipeTipSeen();
      setShowing({ route: earned, recipeId });
      track("change_recipe_tip_shown", { route: earned, surface: isDeckMobile() ? "phone" : "desktop" });
    });
    // `swapRef` is read at the moment; the dialogs and items re-run this.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [earned, showing, cookbookMode, pendingDelete, showAddRecipeDialog, items]);

  // The recipe the tip points at is gone (deleted, or the deck became a book).
  useEffect(() => {
    if (!showing) return;
    if (cookbookMode || !(items ?? []).some((item) => item.id === showing.recipeId)) answer("gone");
  }, [items, cookbookMode, showing, answer]);

  return {
    /** Change recipe pressed (state/changeRecipeTip). */
    pressed: tip.pressed,
    /** A delete is about to be confirmed. */
    noteDelete(pending: PendingDelete | null) {
      if (pending?.kind !== "recipe") return;
      const ready = readyRecipeIds();
      if (ready.includes(pending.id)) noteDeckChange("removed", pending.id, ready.length, ready.length - 1);
    },
    /** Recipes landed in the deck. A swap's arrival is Change recipe's, not a replacement by hand. */
    noteArrived(arrived: QueueItem[], swapped: boolean) {
      if (swapped || arrived.length === 0) return;
      // Only the first of a roundup: the deck size after covers the rest.
      const before = readyRecipeIds().length;
      noteDeckChange("arrived", arrived[0]!.id, before, before + arrived.length);
    },
  };
}

const ChangeRecipeTipCard = dynamic(() => import("./ChangeRecipeTipCard").then((m) => m.ChangeRecipeTipCard), { ssr: false });

/** The tip, beside the Change recipe button it points at; its code loads only once it shows. */
export function ChangeRecipeTip() {
  const { showing, answer } = useChangeRecipeTipStore();
  return showing ? <ChangeRecipeTipCard key={showing.recipeId} recipeId={showing.recipeId} onClose={answer} /> : null;
}
