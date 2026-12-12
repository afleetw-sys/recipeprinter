/**
 * Which parts of the tab's working copy failed their last write to storage
 * (lib/workingBase explains why that matters). Its own module, with no
 * imports, so the save path (lib/printProjects) can ask without pulling the
 * working-copy code into every page's bundle.
 */
export type WorkingCopyPart = "queue" | "meta";

const unstoredParts = new Set<WorkingCopyPart>();

/** Records whether `part`'s latest write to storage succeeded. */
export function setWorkingCopyPartStored(part: WorkingCopyPart, stored: boolean): void {
  if (stored) unstoredParts.delete(part);
  else unstoredParts.add(part);
}

/** Whether every part of the tab's copy is stored, so the stored copy holds at
    least what the page holds now. */
export function workingCopyStored(): boolean {
  return unstoredParts.size === 0;
}
