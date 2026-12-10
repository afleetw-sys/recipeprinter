import { sessionStore } from "@/lib/storage";
import { workingCopyStored } from "@/lib/workingCopyStored";

/*
 * This tab's save stamps that outlive a reload (see `ownSaves` in
 * lib/printProjects). Loaded with the save itself rather than with the module
 * that holds `savePrintProject`, which the home page imports.
 */

const KEPT = 50;
const PREFIX = "rp:ownSaves:";

function stored(writeKey: string): string[] {
  const ids = sessionStore.getJson<unknown>(PREFIX + writeKey);
  return Array.isArray(ids) ? ids.filter((id): id is string => typeof id === "string") : [];
}

/** Keeps `saveId` past a reload, but only while the tab's own copy is stored. */
export function keepOwnSaveStamp(writeKey: string, saveId: string): void {
  if (!workingCopyStored()) return;
  sessionStore.setJson(PREFIX + writeKey, [...stored(writeKey), saveId].slice(-KEPT));
}

/** Whether `saveId` is one this tab made before the page reloaded. */
export function hadOwnSaveStamp(writeKey: string, saveId: string): boolean {
  return stored(writeKey).includes(saveId);
}
