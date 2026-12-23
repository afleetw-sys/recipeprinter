"use client";

/**
 * Linked recipes on the print page (the `BookStore`'s content,
 * docs/print-architecture.md). Recipes shared between a cookbook and the cards
 * made from it: an edit in one is offered to the other, in a small toast, and
 * only comes in when the cook takes it (lib/linkedRecipes,
 * lib/useLinkedRecipes). Also which project this one was made from, for the
 * line under its name (Amelia, 2026-12-23).
 */
import { useMemo } from "react";
import { linkedOfferMessage } from "@/lib/linkedOfferMessage";
import { useLinkedRecipes } from "@/lib/useLinkedRecipes";
import type { QueueItem } from "@/types/recipe";
import { useProjectMetaStore, useQueueStore } from "./stores";

/** The question the toast asks, and its two answers. */
export interface LinkedUpdates {
  message: string;
  apply: () => void;
  decline: () => void;
}

export function usePrintLinkedRecipes({ uid, savedProjectId, ready, items }: {
  uid: string | null;
  /** The project's id once it is saved to the account, else null. */
  savedProjectId: string | null;
  ready: boolean;
  items: QueueItem[] | null;
}) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const queue = useQueueStore();
  const { meta } = useProjectMetaStore();
  const { offers, projectNames, apply, decline, madeFrom } = useLinkedRecipes({
    uid,
    savedProjectId,
    madeFromProjectId: meta.madeFromProjectId ?? null,
    ready,
    items,
    getQueue: queue.getItems,
    commitQueue: queue.restoreItems,
  });
  const message = linkedOfferMessage(offers, items ?? [], projectNames);
  const linkedUpdates = useMemo<LinkedUpdates | null>(
    () => (message ? { message, apply, decline } : null),
    [message, apply, decline],
  );
  return { linkedUpdates, madeFrom };
}
