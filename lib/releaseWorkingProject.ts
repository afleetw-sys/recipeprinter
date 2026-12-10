import { fileProjectLocally } from "@/lib/localProjects";
import type { ProjectMeta } from "@/lib/project";
import { accountHoldsWorkingCopy } from "@/lib/workingBase";
import type { QueueItem } from "@/types/recipe";

/**
 * Sets the open project aside so a NEW one can start from nothing.
 *
 * The recipe queue and the project identity are two separate stores, and
 * `startNewProject` only replaces the identity. Starting "new" without emptying
 * the queue therefore hands the fresh project every recipe the device was last
 * holding: a 70-recipe cookbook became a 70-card "new" recipe-cards project, and
 * once autosave ran, a second saved copy of the book.
 *
 * The working copy is filed to the on-device shelf first, in the same order the
 * front door uses when it releases a project (components/PrinterWorkspace), so
 * the previous book stays in the library under its own id. Returns whether the
 * queue was cleared. It is not when the shelf cannot be written to (private
 * mode, quota): the cook asked for a blank page, not for their book to be
 * deleted, and a slightly stale queue is the far better failure.
 *
 * A queue with nothing printable in it has nothing to file and nothing to lose,
 * so it is simply cleared. Nor does a book the account already holds exactly as
 * it is: a big one (a 1,400-recipe library) is more than the shelf can ever
 * take, and refusing to release it left every way of starting something new
 * doing nothing at all.
 */
export function releaseWorkingProject(
  items: QueueItem[],
  meta: ProjectMeta,
  clear: () => void,
): boolean {
  const hasPrintable = items.some((item) => item.status === "ready" && item.recipe);
  if (hasPrintable && !fileProjectLocally(items, meta) && !accountHoldsWorkingCopy(meta.projectId)) return false;
  if (items.length > 0) clear();
  return true;
}

/**
 * Starts a new project in place of the open one, or doesn't start it at all.
 *
 * `start` mints a fresh project id, and autosave writes whatever the queue
 * holds to that id. So a new project started while the open book is still in
 * the queue is a second saved copy of that book under a new id. "New
 * cookbook" on /projects did exactly that: it ignored the release's answer
 * (2026-12-09). Returns whether the new project started, so the caller can say
 * why it didn't.
 */
export function startInPlaceOfWorkingProject(
  items: QueueItem[],
  meta: ProjectMeta,
  clear: () => void,
  start: () => void,
): boolean {
  if (!releaseWorkingProject(items, meta, clear)) return false;
  start();
  return true;
}
