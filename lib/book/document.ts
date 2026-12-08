/**
 * Edits to the working book, as pure functions (docs/print-architecture.md,
 * `lib/book/document.ts`; roadmap Initiative 1, step 8). The `BookStore`
 * applies them; nothing here touches React, storage or the page.
 *
 * First, the print job: the ordered ids of what the book prints, a list of
 * members rather than a second copy of the recipes (the queue owns content;
 * lib/queue.ts `projectPrintJob`). `null` is a job not yet read from storage,
 * which every edit treats as empty.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */

export type PrintJob = readonly string[] | null;

/** The job with these ids added at the end, in the order given. */
export function jobWithAdded(job: PrintJob, ids: readonly string[]): string[] {
  return [...(job ?? []), ...ids];
}

/** The job without these ids, everything else in its order. */
export function jobWithout(job: PrintJob, ids: Iterable<string>): string[] {
  const gone = new Set(ids);
  return (job ?? []).filter((id) => !gone.has(id));
}
