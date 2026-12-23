import { idbStore } from "@/lib/idb";
import { baseHoldsUnsavedEdits, noteAgreedVersion, agreedVersionKey } from "@/lib/workingBase";

/**
 * The version of a book this tab and the account last agreed on, kept on the
 * device while the tab holds edits the account hasn't received.
 *
 * Combining two versions of a book (lib/book/conflictMerge) needs it to tell
 * which side changed what. The page has it in memory (the autosave baseline),
 * so a conflict still waiting when the page reloaded could only be asked
 * about, and phones reload background tabs all the time (production
 * 2026-12-23).
 *
 * The whole book again, so it goes in IndexedDB, not in the few megabytes the
 * working copy and its backup already share. The tab's working base
 * (lib/workingBase) names the record, and that is what keeps the two in step:
 * the name goes wherever the edits go (a reload, a tab reopened from the
 * device's backup) and is dropped the moment the base moves on. A record is
 * never changed once written, so two tabs can't alter each other's.
 *
 * Losing one is harmless: the cook is asked, as before it existed.
 */
const db = idbStore("recipeprinter-agreed-version", 1, "versions");

/** Newest first, how many are kept. A tab closed on unsaved edits leaves its
    record behind, so they are cleared by count. */
const KEPT = 8;

interface AgreedVersion {
  uid: string;
  projectId: string;
  /** `printProjectFingerprint` of the book, as the autosave baseline holds it. */
  book: string;
}

interface Kept {
  projectId: string;
  revision: number;
  book: string;
  key: string;
  writing: boolean;
}

/** What this page last kept, so a run of edits writes it once. */
let last: Kept | null = null;

/** Keeps `book`, what `projectId` was at `revision`, for the edits just made to it. */
export async function keepAgreedVersion(uid: string, projectId: string, revision: number, book: string): Promise<void> {
  if (!baseHoldsUnsavedEdits(projectId, revision)) return;
  const same = last && last.projectId === projectId && last.revision === revision && last.book === book;
  if (same && (last!.writing || agreedVersionKey(projectId) === last!.key)) return;
  const key = `${String(Date.now()).padStart(15, "0")}-${Math.random().toString(36).slice(2, 10)}`;
  const mine: Kept = { projectId, revision, book, key, writing: true };
  last = mine;
  const record: AgreedVersion = { uid, projectId, book };
  const written = await db.put(key, record);
  mine.writing = false;
  if (!written) return;
  // Written while a later one was asked for, or the base moved on: not named,
  // so it is only waiting to be cleared.
  if (last === mine) noteAgreedVersion(projectId, revision, key);
  const keys = (await db.keys()).sort();
  for (const old of keys.slice(0, Math.max(0, keys.length - KEPT))) await db.remove(old);
}

/** The version this tab's unsaved edits to `projectId` were made from, or null. */
export async function readAgreedVersion(uid: string, projectId: string): Promise<string | null> {
  const key = agreedVersionKey(projectId);
  if (!key) return null;
  const record = await db.get<AgreedVersion>(key);
  return record && record.uid === uid && record.projectId === projectId && typeof record.book === "string" ? record.book : null;
}
