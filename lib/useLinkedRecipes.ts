"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { QueueItem } from "@/types/recipe";
import {
  acceptOffer,
  applyRemoteFields,
  declineOffer,
  hasLocalChanges,
  madeFromLinks,
  undoneOffer,
  type AcceptedOffer,
} from "@/lib/linkedRecipes";
import type { LinkedOffer } from "@/lib/linkedRecipeStore";
import { rebaseRecipeFields, withoutHistory } from "@/lib/editHistory";
import { projectListTitle } from "@/lib/projectLibrary";

/** How long typing pauses before an edit to a linked recipe is written out.
    Matches the project autosave's own debounce. */
const SYNC_DEBOUNCE_MS = 1500;
/** Reads of the projects list spent on a name that isn't in it (the project
    was deleted, or hasn't been saved yet). */
const NAME_TRIES = 3;

/**
 * The /print end of linked recipes (lib/linkedRecipes, lib/linkedRecipeStore).
 *
 * Checks the shared records when the project opens, when the tab comes back
 * into view (the other project may have been edited in another tab), when it is
 * hidden (so an edit still inside the debounce is not left behind), and shortly
 * after an edit to a linked recipe. No live listener: Safari holds `print()`
 * while a request is open, and a long-lived Firestore stream is what once made
 * Safari print 20 seconds late.
 *
 * Independent of the project's own save on purpose: an edit made in an unsaved
 * card job is still offered to the cookbook.
 *
 * Nothing changed elsewhere is ever written here on its own. It comes back as
 * `offers`, and `apply` or `decline` answers all of them at once. Applying is
 * one step in the undo history, like any edit.
 */
export function useLinkedRecipes({
  uid,
  savedProjectId,
  madeFromProjectId,
  ready,
  items,
  getQueue,
  commitQueue,
}: {
  uid: string | null;
  /** The project's id once it is saved to the account, else null. */
  savedProjectId: string | null;
  /** The project this one was made from, when it remembers. */
  madeFromProjectId: string | null;
  /** The project has loaded: its items are the ones to check. */
  ready: boolean;
  /** The project's recipes. */
  items: QueueItem[] | null;
  getQueue: () => QueueItem[];
  commitQueue: (next: QueueItem[]) => void;
}) {
  const [offers, setOffers] = useState<LinkedOffer[]>([]);
  const [projectNames, setProjectNames] = useState<Record<string, string>>({});
  const latest = useRef({ uid, savedProjectId, madeFromProjectId, ready, items, getQueue, commitQueue });
  latest.current = { uid, savedProjectId, madeFromProjectId, ready, items, getQueue, commitQueue };
  const running = useRef(false);
  const again = useRef(false);
  /** Moves on when the cook answers, so a check already under way can't bring
      the question back. */
  const answered = useRef(0);
  /** Offers accepted on this page, for telling an Undo from an edit. */
  const accepted = useRef(new Map<string, AcceptedOffer>());
  const names = useRef<{ uid: string | null; byId: Record<string, string>; tries: Record<string, number> }>({
    uid: null,
    byId: {},
    tries: {},
  });

  const loadNames = useCallback(async (owner: string, ids: string[]) => {
    if (names.current.uid !== owner) names.current = { uid: owner, byId: {}, tries: {} };
    const known = names.current;
    const missing = ids.filter((id) => !known.byId[id] && (known.tries[id] ?? 0) < NAME_TRIES);
    if (missing.length === 0) return;
    for (const id of missing) known.tries[id] = (known.tries[id] ?? 0) + 1;
    try {
      const { loadPrintProjectSummaries } = await import("@/lib/printProjects");
      const summaries = await loadPrintProjectSummaries(owner);
      known.byId = Object.fromEntries(summaries.map((summary) => [summary.id, projectListTitle(summary)]));
      if (names.current === known) setProjectNames(known.byId);
    } catch {
      // The offer still shows, without the name.
    }
  }, []);

  const run = useCallback(async () => {
    const current = latest.current;
    if (!current.uid || !current.ready || !current.items) return;
    const linkedHere = current.items.some((item) => item.link);
    // Nothing linked, and nothing that could be: an unsaved project with no
    // linked recipe has no record anywhere to agree with.
    if (!linkedHere && !current.savedProjectId) return;
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    const asked = answered.current;
    try {
      // An accepted offer the cook has since undone is a change turned down,
      // not an edit to send back to the project it came from.
      const undone = new Map<string, QueueItem["link"]>();
      for (const item of current.items) {
        const was = accepted.current.get(item.id);
        const link = was && item.recipe && item.link ? undoneOffer(item.recipe, item.link, was) : null;
        if (link) undone.set(item.id, link);
      }
      const relink = (item: QueueItem) => (undone.has(item.id) ? { ...item, link: undone.get(item.id) } : item);
      if (undone.size > 0) withoutHistory(() => current.commitQueue(current.getQueue().map(relink)));

      const { reconcileLinkedRecipes } = await import("@/lib/linkedRecipeStore");
      const result = await reconcileLinkedRecipes(current.uid, current.savedProjectId, current.items.map(relink));
      // The project changed under the check (another one opened): its answer
      // belongs to that project and nothing here applies.
      if (latest.current.savedProjectId !== current.savedProjectId || latest.current.uid !== current.uid) return;
      if (answered.current !== asked) {
        again.current = true;
        return;
      }
      if (result.updates.length > 0) {
        const byId = new Map(result.updates.map((update) => [update.itemId, update]));
        const next = latest.current.getQueue().map((item) => {
          const update = byId.get(item.id);
          if (!update || !item.recipe) return item;
          rebaseRecipeFields(item.id, update.settled as Record<string, unknown>);
          const updated: QueueItem = { ...item, recipe: applyRemoteFields(item.recipe, update.settled) };
          if (update.link) updated.link = update.link;
          else delete updated.link;
          return updated;
        });
        withoutHistory(() => latest.current.commitQueue(next));
      }
      setOffers(result.offers);
      const ids = result.offers.flatMap((offer) => (offer.from ? [offer.from] : []));
      if (current.madeFromProjectId) ids.push(current.madeFromProjectId);
      // Made before that was remembered: the names say which project a link's
      // record is named after (`madeFromLinks`).
      else if (linkedHere && names.current.uid !== current.uid) {
        const link = current.items.find((item) => item.link)!.link!;
        if (!current.savedProjectId || !link.id.startsWith(`${current.savedProjectId}_`)) ids.push(link.id);
      }
      await loadNames(current.uid, Array.from(new Set(ids)));
    } catch (error) {
      // Best effort, like autosave's flush: the copy keeps the edit, and its
      // link still knows what it last agreed with, so the next run sends it.
      console.warn("RecipePrinter: could not check linked recipes", error);
    } finally {
      running.current = false;
      if (again.current) {
        again.current = false;
        void runRef.current();
      }
    }
  }, [loadNames]);
  const runRef = useRef(run);
  runRef.current = run;

  // Another project, or another account: these offers were for the last one.
  useEffect(() => {
    setOffers([]);
    accepted.current.clear();
  }, [ready, uid, savedProjectId]);

  // Opening a project, signing in, or the project being saved for the first
  // time (it becomes a member of what it shares).
  useEffect(() => {
    if (ready && uid) void runRef.current();
  }, [ready, uid, savedProjectId]);

  // An edit to a linked recipe: written out once typing pauses.
  const pendingEdit = Boolean(items?.some((item) => hasLocalChanges(item.recipe, item.link)));
  useEffect(() => {
    if (!pendingEdit || !ready || !uid) return;
    const timer = window.setTimeout(() => void runRef.current(), SYNC_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [items, pendingEdit, ready, uid]);

  useEffect(() => {
    const onVisibility = () => void runRef.current();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onVisibility);
    };
  }, []);

  /** Answers every offer: takes the changes, or turns them down. */
  const answer = useCallback(
    (take: boolean) => {
      answered.current += 1;
      const byId = new Map(offers.map((offer) => [offer.itemId, offer]));
      setOffers([]);
      const next = latest.current.getQueue().map((item): QueueItem => {
        const offer = byId.get(item.id);
        if (!offer || !item.recipe || !item.link) return item;
        if (!take) return { ...item, link: declineOffer(item.recipe, item.link, offer.fields) };
        const { recipe, link, accepted: was } = acceptOffer(item.recipe, item.link, offer.fields);
        accepted.current.set(item.id, was);
        return { ...item, recipe, link, title: recipe.title || item.title };
      });
      if (take) latest.current.commitQueue(next);
      else withoutHistory(() => latest.current.commitQueue(next));
    },
    [offers],
  );

  // A recipe deleted since has nothing left to update.
  const live = offers.filter((offer) => items?.some((item) => item.id === offer.itemId));
  const madeFromId = madeFromProjectId ?? madeFromLinks(items ?? [], Object.keys(projectNames), savedProjectId);
  const madeFromName = madeFromId ? projectNames[madeFromId] : undefined;

  return {
    offers: live,
    projectNames,
    apply: useCallback(() => answer(true), [answer]),
    decline: useCallback(() => answer(false), [answer]),
    /** The saved project these recipes came from, while it still exists. */
    madeFrom: madeFromId && madeFromName ? { id: madeFromId, name: madeFromName } : null,
  };
}
