/*
 * The decisions the autosave loop and the leave-the-page flush make, lifted out
 * of app/print/page.tsx without changing them. They are pure so the rules can be
 * tested; the timers, refs and effects that call them stay on the page.
 */

/**
 * What `lastSavedFingerprint` holds for a book that was just opened from the
 * account rather than saved by this page.
 *
 * It says "there is no baseline yet": the first autosave pass after a load
 * replaces it with the fingerprint of what was loaded, so opening a project
 * does not immediately look like an edit and write itself back. It is compared
 * in three places on the page, so it has a name — a typo in one of them would
 * quietly turn autosave off or on for every opened project.
 */
export const LOADED_BASELINE = "__loaded__";

export type AutosaveVerdict = "unchanged" | "already-attempted" | "save";

/**
 * Once the edits have settled, whether this fingerprint is worth a save.
 *
 * `already-attempted` is the retry-storm guard: a failed save (a permissions
 * error, say) never advances `lastSavedFingerprint`, so every status flip
 * re-fires the debounce and would re-schedule the identical save forever. One
 * attempt per genuine content change; manual retry and the reconnect handler
 * call the save directly, so real retries are unaffected.
 */
export function autosaveVerdict(
  fingerprint: string,
  lastSavedFingerprint: string | null,
  lastAttemptedFingerprint: string | null,
): AutosaveVerdict {
  if (fingerprint === lastSavedFingerprint) return "unchanged";
  if (fingerprint === lastAttemptedFingerprint) return "already-attempted";
  return "save";
}

export interface FlushOnHideState {
  autosaveEnabledForCurrentMode: boolean;
  projectAttachChecked: boolean;
  itemCount: number;
  /** A cookbook is saved with no recipes too (`hasSomethingToSave`). */
  cookbook?: boolean;
  /** A write is in flight. */
  saveInFlight: boolean;
  /** A write is waiting its turn, holding a snapshot of the book. */
  saveQueued: boolean;
  lastSavedFingerprint: string | null;
  /** The account refused the last save as out of date ("Newer version
      found"). Only the cook's answer writes now: the autosave already stands
      down, and a save on the way out would only be refused again (six times in
      eight minutes for one cook switching tabs, 2026-12-20), uploading the
      book's new photos each time and counting as a fresh failure. */
  refusedAsOutOfDate?: boolean;
}

/**
 * Whether the tab going away should push a save to the account.
 *
 * It must never open the sign-in dialog on the way out, and must not write when
 * nothing changed, or every tab close would bump the revision other tabs are
 * editing against. The fingerprint is a `JSON.stringify` of the whole book, so
 * it is a callback that runs only once every cheaper check has passed.
 */
export function shouldFlushOnHide(state: FlushOnHideState, fingerprint: () => string): boolean {
  if (!state.autosaveEnabledForCurrentMode || !state.projectAttachChecked) return false;
  if (state.refusedAsOutOfDate) return false;
  if (!hasSomethingToSave({ itemCount: state.itemCount, cookbook: Boolean(state.cookbook) })) return false;
  // A save is already carrying this book — either in flight or waiting its
  // turn holding a snapshot of it.
  if (state.saveInFlight || state.saveQueued) return false;
  if (state.lastSavedFingerprint === LOADED_BASELINE) return false;
  return fingerprint() !== state.lastSavedFingerprint;
}

/**
 * Whether leaving through the logo should push a save to the account.
 *
 * It used to save unconditionally, so opening a book and going home again
 * wrote it back unchanged: a write per visit, and a bumped revision that sent
 * any other tab with the book open into a "newer version" conflict on its next
 * save. Unlike a closing tab (`shouldFlushOnHide`), this page keeps running
 * after a client navigation, so a save already under way still asks for one
 * more: the queue then carries the newest snapshot behind it, which is how an
 * edit made during that save reaches the account.
 */
export function shouldSaveOnLeave(
  state: Pick<FlushOnHideState, "saveInFlight" | "saveQueued" | "lastSavedFingerprint" | "refusedAsOutOfDate">,
  fingerprint: () => string,
): boolean {
  if (state.refusedAsOutOfDate) return false;
  if (state.saveInFlight || state.saveQueued) return true;
  if (state.lastSavedFingerprint === LOADED_BASELINE) return false;
  return fingerprint() !== state.lastSavedFingerprint;
}

/**
 * Whether a signed-in cook's job saves itself to Projects without being asked:
 * a cookbook from the moment it exists, a card job once it holds a second
 * recipe (one card is a quick print), and recipe cards made from a cookbook
 * ("Print as recipe cards", `ProjectMeta.cardsFromCookbook`) from the start,
 * since the cook made them on purpose from a book they keep.
 *
 * And any job that has been saved before (`askedToKeep`). Removing every
 * recipe deletes a card job's account copy (nothing writes an empty one), and without
 * this a single saved card brought back by Undo stayed unsaved: the cloud went
 * back to "not saved" over a card the cook had already saved, and nothing
 * wrote it again.
 */
export function keepsItself({
  cookbookMode,
  recipeCount,
  cardsFromCookbook,
  askedToKeep = false,
}: {
  cookbookMode: boolean;
  recipeCount: number;
  cardsFromCookbook?: boolean;
  askedToKeep?: boolean;
}): boolean {
  return (
    askedToKeep ||
    cookbookMode ||
    recipeCount >= 2 ||
    Boolean(cardsFromCookbook && recipeCount >= 1)
  );
}

/**
 * Whether the workspace is a document the account can hold at all. Every save
 * goes through this, the automatic ones and the ones a cook or a purchase asks
 * for alike.
 *
 * A cookbook is one from the moment it exists, recipes or not: its cover,
 * dedication and chapters are the cook's work too (Amelia, 2026-11-29). "No
 * recipes, nothing to save" had already lost a book bought before its first
 * recipe (2026-11-28). An empty card job is still nothing; one emptied after
 * saving is taken off the account (the emptied-project effect on the page).
 */
export function hasSomethingToSave({ itemCount, cookbook }: { itemCount: number; cookbook: boolean }): boolean {
  return cookbook || itemCount > 0;
}
