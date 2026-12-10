"use client";

/**
 * The print job on the print page (the `BookStore`'s first piece of content,
 * docs/print-architecture.md; roadmap Initiative 1, step 8): which recipes
 * and book pages the book prints, in order, as ids projected onto the queue's
 * live content. Moved out of the page unchanged: the same stored copy, the
 * same projection, the same `null` while it hydrates. Edits are the pure
 * functions in lib/book/document.ts.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { jobWithAdded, jobWithout } from "@/lib/book/document";
import { createCurrentPrintJob, projectPrintJob } from "@/lib/queue";
import type { QueueItem } from "@/types/recipe";

/** The job's state and actions without its effects (see `usePrintJob`). */
export function usePrintJobState(queueItems: QueueItem[]) {
  // The print job is an ordered list of member ids — NOT a second copy of the
  // recipes. `items` (below) projects these ids onto the live queue content, so
  // the queue is the sole content owner. `null` until the job hydrates, which
  // keeps the loading (`null`) vs empty (`[]`) vs populated distinction.
  const [jobIds, setJobIds] = useState<string[] | null>(null);
  /** The job as of the latest render, for the edit history to read. */
  const jobIdsRef = useRef(jobIds);
  jobIdsRef.current = jobIds;

  // The print job as live recipes: project each member id onto the queue's
  // content. An edit in the queue (the content owner) flows straight to the
  // deck here — there is no second copy to keep in step. Non-ready/absent ids
  // are dropped, matching what the job could ever render. `null` mirrors
  // `jobIds === null` so the loading guard still reads `items === null`.
  //
  // Kept as the same array while it holds the same recipes (see
  // `projectPrintJob`): everything the deck lays out hangs off its identity.
  const itemsRef = useRef<QueueItem[] | null>(null);
  const items = useMemo(
    () => (itemsRef.current = projectPrintJob(jobIds, queueItems, itemsRef.current)),
    [jobIds, queueItems],
  );


  /**
   * Recipes that just landed in the job, marked for a beat so each settles
   * into the slot its placeholder held instead of appearing already there
   * (`.is-settling` in print.css). Held just long enough for the animation to
   * finish: a lingering class would replay it on the next render the element
   * happens to survive.
   */
  const [settlingIds, setSettlingIds] = useState<ReadonlySet<string>>(new Set());

  // Stable, like the state setters they wrap, so callbacks that use them
  // don't change identity every render.
  const addToJob = useCallback((ids: readonly string[]) => setJobIds((current) => jobWithAdded(current, ids)), []);
  const removeFromJob = useCallback((ids: Iterable<string>) => setJobIds((current) => jobWithout(current, ids)), []);
  const markSettling = useCallback((ids: readonly string[]) => setSettlingIds(new Set(ids)), []);
  /**
   * Every queue id that already existed when this job was loaded (set by the
   * opener, app/print/state/openProject.ts), so "a queue item the cook didn't
   * pick for this job" can be told from "just added here": only the latter is
   * this deck's to wait for.
   */
  const initialQueueIdsRef = useRef<Set<string>>(new Set());
  /**
   * Whether an import is this deck's to wait for, i.e. started here.
   *
   * Deliberately does NOT include imports that were still parsing when we
   * arrived, even though those are arguably ours too. An import started on the
   * home page and previewed before it landed is dropped from the job (the id
   * filter keeps only `ready` items) and excluded from the merge that would
   * pick it up afterwards, so it never appears here at all.
   *
   * That is a real bug, and the obvious fix (widen this) makes it worse
   * rather than better. `useQueue` is per-instance React state with no
   * cross-instance sync: it hydrates from storage on mount, and a parse
   * started on the home page finishes inside THAT hook's closure. It writes
   * the result to storage, and this page's copy never hears. So adopting the
   * item buys a placeholder that spins forever instead of a recipe that
   * quietly never arrives. Verified against a held-open import on 2026-09-10.
   *
   * The fix belongs in lib/queue (one live queue per tab, or a write
   * notification instances can adopt), not in a membership predicate here.
   */
  const isOursToAwait = useCallback((id: string) => !initialQueueIdsRef.current.has(id), []);

  const printJob = {
    jobIds,
    jobIdsRef,
    items,
    /** The whole job at once: hydration, a project opening, undo. */
    replaceJob: setJobIds,
    addToJob,
    removeFromJob,
    settlingIds,
    markSettling,
    initialQueueIdsRef,
    isOursToAwait,
  };
  return [printJob, { jobIds, settlingIds, setSettlingIds }] as const;
}

type PrintJobLifecycle = ReturnType<typeof usePrintJobState>[1];

/** The job's two effects, unchanged: persist its ids, and end the settling
    mark after its animation. */
export function usePrintJobLifecycle({ jobIds, settlingIds, setSettlingIds }: PrintJobLifecycle) {
  // Persist the job's id list whenever membership changes, so a reopened tab or
  // a return to /print restores the same selection. `null` (not yet hydrated)
  // is skipped so hydration reads the stored job before this can overwrite it;
  // an emptied job intentionally leaves the last stored ids (parity with the
  // prior `createCurrentPrintJob`, which no-ops on an empty list).
  useEffect(() => {
    if (jobIds) createCurrentPrintJob(jobIds);
  }, [jobIds]);

  useEffect(() => {
    if (settlingIds.size === 0) return;
    const timer = window.setTimeout(() => setSettlingIds(new Set()), 500);
    return () => window.clearTimeout(timer);
  }, [settlingIds, setSettlingIds]);
}

export function usePrintJob(queueItems: QueueItem[]) {
  const [printJob, lifecycle] = usePrintJobState(queueItems);
  usePrintJobLifecycle(lifecycle);
  return printJob;
}
