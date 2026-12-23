import { track } from "@/lib/analytics";
import { sessionStore } from "@/lib/storage";
import { BASE_SESSION_KEY, QUEUE_SESSION_KEY, saveWorkingDraft } from "@/lib/workingDraft";
import { setWorkingCopyPartStored, workingCopyStored, type WorkingCopyPart } from "@/lib/workingCopyStored";

export { workingCopyStored };

// ─────────────────────────────────────────────────────────────────────────────
// Which saved version the working copy was last in step with.
//
// The working copy is mirrored to the device on every edit (lib/queue,
// lib/project), so an edit made a moment before the tab closes is safe there.
// The account copy is a beat behind: autosave waits for edits to settle, and
// Chrome tears a closing tab down before that save can land. Reopening the book
// then loaded the account copy over the device one, and the edit was gone.
//
// Knowing the device copy is newer is not a matter of clocks. It is newer when
// it was edited FROM the version the account still holds: nobody has saved
// since, so it is that version plus edits. If the account has moved on (a save
// from another tab or device), the device copy is a stale branch and must not
// be written over it. This records that base: the project's id and the account
// revision the working copy was loaded as or last saved as.
//
// Kept beside the working copy on the same terms: per tab in sessionStorage,
// and on the device inside the same one snapshot as the recipes and the book
// (lib/workingDraft), so a reopened tab gets back the base that belongs to the
// very copy it recovers. Two tabs on one book can never pair one tab's stale
// edits with the other tab's newer revision.
//
// It also says whether the working copy has edits the account hasn't received.
// Only such a copy carries its base revision onto the device shelf, which is
// what lets Projects keep exactly those copies when it clears away the ones the
// account already holds (`pruneLocalProjects`), instead of every copy filed on
// the way out matching its saved revision and lingering.
//
// Deliberately NOT part of ProjectMeta: the autosave fingerprint is the whole
// meta, so a field every save updates would make every save look like an edit.
// ─────────────────────────────────────────────────────────────────────────────

const WORKING_BASE_KEY = BASE_SESSION_KEY;

interface WorkingBase {
  projectId: string;
  revision: number;
  /** The working copy has changed since `revision` was loaded or saved. */
  unsaved?: boolean;
  /** Its save was refused because the account had moved on ("Newer version
      found"), and the cook hasn't answered yet. */
  refused?: boolean;
  /** Names the kept copy of the book as it was at `revision`
      (lib/agreedVersion), while there are unsaved edits to compare with it. A
      release from before it existed ignores it, and drops it on its next save. */
  agreed?: string;
}

function isWorkingBase(value: unknown): value is WorkingBase {
  const base = value as Partial<WorkingBase> | null;
  return Boolean(base) && typeof base!.projectId === "string" && Number.isFinite(base!.revision);
}

function writeWorkingBase(base: WorkingBase): void {
  sessionStore.setJson(WORKING_BASE_KEY, base);
  saveWorkingDraft();
}

// ─────────────────────────────────────────────────────────────────────────────
// When the tab can't store its copy.
//
// A big book can outgrow the tab's storage. Its write then fails, the stored
// copy stays at older content, and the page carries on from memory, saving to
// the account as it goes. If the base moved with those saves, a reload would
// take the old stored copy for "the account's version plus edits", open it and
// autosave it over the newer book. So while any part of the tab's copy isn't
// stored, the base stays where the stored copy really is, marked unsaved: a
// reload then opens the account copy, or a save of the stored copy asks
// ("Newer version found"). Never an overwrite. Per page: a reloaded page starts
// clean, and its first successful save moves the base on.
// ─────────────────────────────────────────────────────────────────────────────

let unstoredReported = false;

/** Called after every write of the tab's copy of the recipes or the book. */
export function noteWorkingCopyStored(part: WorkingCopyPart, stored: boolean): void {
  setWorkingCopyPartStored(part, stored);
  if (stored) return;
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  if (isWorkingBase(base) && !base.unsaved) {
    // The stored copy may no longer match the version it records. Marking it
    // unsaved keeps its claim honest: a save of it is checked against that
    // version. If even this small record can't be written, the stale recipes
    // make room (removing always works), which leaves nothing to restore.
    if (!sessionStore.setJson(WORKING_BASE_KEY, { ...base, unsaved: true })) {
      sessionStore.remove(QUEUE_SESSION_KEY);
      sessionStore.setJson(WORKING_BASE_KEY, { ...base, unsaved: true });
    }
    saveWorkingDraft();
  }
  if (!unstoredReported) {
    unstoredReported = true;
    track("working_copy_unstored", { part });
  }
}

/** The working copy is now in step with `revision` of `projectId` on the account. */
export function rememberWorkingBase(projectId: string, revision: number): void {
  // The account has the page's book, but the tab's stored copy doesn't: leave
  // the base where the stored copy is (see above).
  if (!workingCopyStored()) return;
  // Reopening unsaved edits records the same version again: what it was
  // hasn't changed, so its kept copy still belongs to it.
  const before = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  const agreed = isWorkingBase(before) && before.projectId === projectId && before.revision === revision ? before.agreed : undefined;
  writeWorkingBase({ projectId, revision, ...(agreed ? { agreed } : {}) });
}

/**
 * Whether the tab's stored copy is `revision` of `projectId` plus unsaved
 * edits. Not while part of it isn't stored: the stored copy is then older than
 * the page, and what the page last agreed on isn't what it was edited from.
 */
export function baseHoldsUnsavedEdits(projectId: string, revision: number): boolean {
  if (!workingCopyStored()) return false;
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  return isWorkingBase(base) && base.projectId === projectId && base.revision === revision && Boolean(base.unsaved);
}

/** The version the unsaved edits were made from is kept under `key`. */
export function noteAgreedVersion(projectId: string, revision: number, key: string): void {
  if (!baseHoldsUnsavedEdits(projectId, revision)) return;
  writeWorkingBase({ ...sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY)!, agreed: key });
}

/** Where the version this tab's edits to `projectId` were made from is kept. */
export function agreedVersionKey(projectId: string): string | null {
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  return isWorkingBase(base) && base.projectId === projectId && typeof base.agreed === "string" ? base.agreed : null;
}

/**
 * The account copy of `projectId` was renamed from Projects, which moved its
 * revision from `fromRevision` to `revision`. If this device's working copy was
 * in step with `fromRevision`, it is in step with the renamed one too (the
 * caller gives it the same name), so it keeps its claim to any unsaved edits
 * instead of turning into a stale branch of its own book.
 */
export function followRenamedRevision(projectId: string, fromRevision: number, revision: number): void {
  if (!workingCopyStored()) return;
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  if (!isWorkingBase(base) || base.projectId !== projectId || base.revision !== fromRevision) return;
  writeWorkingBase({ ...base, revision });
}

/** The working copy has just changed. Written once per run of edits, not per
    keystroke: only the first change after a save changes anything. */
export function markWorkingCopyEdited(): void {
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  if (!isWorkingBase(base) || base.unsaved) return;
  writeWorkingBase({ ...base, unsaved: true });
}

/** The account refused this working copy's save because another tab or device
    saved first. Kept until the cook answers, through a reload
    (lib/unsavedLocalCopy `refusedLocalCopy`). Any later base clears it. */
export function markWorkingCopyRefused(): void {
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  if (!isWorkingBase(base) || !base.unsaved || base.refused) return;
  writeWorkingBase({ ...base, refused: true });
}

/** Whether this tab's working copy of `projectId` holds edits the account
    refused and the cook hasn't answered about. */
export function workingCopyRefused(projectId: string | undefined): boolean {
  if (!projectId) return false;
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  return isWorkingBase(base) && base.projectId === projectId && Boolean(base.unsaved && base.refused);
}

/** The working copy has no saved version behind it any more (a new project). */
export function forgetWorkingBase(): void {
  sessionStore.remove(WORKING_BASE_KEY);
  saveWorkingDraft();
}

/** The account revision this tab's working copy of `projectId` was edited
    from, while it holds edits the account hasn't received. Null when it has
    none, or the base belongs to another project. */
export function unsavedEditsBase(projectId: string | undefined): number | null {
  if (!projectId) return null;
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  return isWorkingBase(base) && base.projectId === projectId && base.unsaved ? base.revision : null;
}

/**
 * The revision a working copy of `projectId` is attached at when the page
 * finds its document again without a `?project=` link (a reload, the Print
 * button, a return visit), and whether it holds edits the account hasn't
 * received. The account holds `accountRevision` now.
 *
 * Always the revision the copy was last in step with, never a newer one it
 * never saw. With one book in two tabs, the other tab can save while this one
 * sits unedited; attaching this tab's old copy at the account's revision
 * called it up to date, and its next save wrote over the other tab's
 * (2026-12-14). At its own revision that save is refused, and the cook is
 * asked ("Newer version found"), as when the tab hadn't been reloaded.
 */
export function reattachRevision(projectId: string, accountRevision: number): { revision: number; unsaved: boolean } {
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  if (!isWorkingBase(base) || base.projectId !== projectId) return { revision: accountRevision, unsaved: false };
  if (base.unsaved) return { revision: base.revision, unsaved: true };
  return { revision: base.revision > 0 && base.revision < accountRevision ? base.revision : accountRevision, unsaved: false };
}

/**
 * Whether the account already holds this tab's working copy of `projectId`
 * exactly as it stands: it was loaded or saved there and hasn't changed since.
 * Setting such a copy aside loses nothing, so it needs no shelf copy first.
 */
export function accountHoldsWorkingCopy(projectId: string | undefined): boolean {
  if (!projectId) return false;
  const base = sessionStore.getJson<WorkingBase>(WORKING_BASE_KEY);
  return isWorkingBase(base) && base.projectId === projectId && !base.unsaved;
}
