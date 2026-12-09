"use client";

/**
 * The book's identity on the print page (the `BookSession` store in
 * docs/print-architecture.md; roadmap A-1): which account document this
 * working copy is, the revision its next save must find, whether the account
 * has been checked for it, and which document it has ever been kept as.
 *
 * `lib/book/identity.ts` is the one owner. Every change is one named call that
 * applies an event to it, and everything else here is read from it: the save
 * write reads `attachedId()` and `revision()` across its awaits, and the page
 * renders from `savedProjectId`, `everKeptProjectId` and
 * `projectAttachChecked`, a snapshot of the same state. An event the model
 * calls impossible is still reported, once per kind and document
 * (`book_identity_anomaly`), and the state still follows it, as the page's
 * own fields did before the switch.
 *
 * The working copy's id (`workingId`) is the stored `meta.projectId`, or until
 * the working copy has one, an id minted for this page load.
 */
import { useCallback, useRef, useState } from "react";
import type { AccountSaveStatus } from "@/components/AccountControl";
import { createPrintProjectId } from "@/lib/printProjects";
import type { PendingSave } from "@/lib/printSave";
import { track } from "@/lib/analytics";
import { NO_IDENTITY, saveTarget, transition, type AttachedHow, type BookIdentity, type IdentityEvent } from "@/lib/book/identity";

function sameIdentity(a: BookIdentity, b: BookIdentity): boolean {
  return a.account === b.account && a.attachedId === b.attachedId && a.revision === b.revision && a.checked === b.checked && a.everKept === b.everKept;
}

export function useBookIdentity() {
  /** The identity itself. A ref because a queued save can run before React
      commits; `shown` is what renders. */
  const model = useRef(NO_IDENTITY);
  const [shown, setShown] = useState(NO_IDENTITY);
  /** When the account copy was last written: a save landing here, or the
      saved document's own `updatedAt` when it was opened (`SaveCloudButton`). */
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  /** The id this working copy goes by until its metadata holds one. */
  const [draftId] = useState(createPrintProjectId);

  const reported = useRef(new Set<string>());
  const apply = useCallback((event: IdentityEvent) => {
    const { state, anomaly } = transition(model.current, event);
    model.current = state;
    setShown((previous) => (sameIdentity(previous, state) ? previous : state));
    if (!anomaly || event.type === "account_changed") return;
    const key = `${anomaly}:${"id" in event ? event.id : (state.attachedId ?? "")}`;
    if (reported.current.has(key)) return;
    reported.current.add(key);
    track("book_identity_anomaly", { anomaly, event: event.type, ...(event.type === "attached" ? { how: event.how } : {}) });
  }, []);

  /** Signed in, out, or as someone else: the last account's document, check
      and keep are not this one's. */
  const resetForAccount = useCallback((account: string | null) => {
    setLastSavedAt(null);
    apply({ type: "account_changed", account });
  }, [apply]);

  /** This working copy is the account document `id`, at `revision`.
      `updatedAt` is when that document was last written, when known. */
  const attach = useCallback((account: string, id: string, revision: number, how: AttachedHow, updatedAt?: number | null) => {
    if (updatedAt !== undefined) setLastSavedAt(updatedAt);
    apply({ type: "attached", account, id, revision, how });
  }, [apply]);

  /** A save landed (lib/printSaveWrite.ts): `id` at `revision`. */
  const noteSaved = useCallback((id: string, revision: number, account: string) => {
    apply({ type: "attached", account, id, revision, how: "saved" });
  }, [apply]);

  /** A conflict is being overwritten: the destination's current revision. */
  const rereadRevision = useCallback((account: string, revision: number) => {
    apply({ type: "revision_reread", account, revision });
  }, [apply]);

  /** An emptied card job's document was deleted: a draft again. */
  const detach = useCallback((account: string, id: string) => {
    setLastSavedAt(null);
    apply({ type: "detached", account, id });
  }, [apply]);

  /** The account's documents have answered for this working copy. */
  const markChecked = useCallback((account: string | null) => {
    apply({ type: "checked", account });
  }, [apply]);

  /** The account document this working copy is right now, read at call time
      (across a save's awaits). */
  const attachedId = useCallback(() => model.current.attachedId, []);
  /** The revision the next write must find, read at call time. */
  const revision = useCallback(() => model.current.revision, []);
  /** The working copy's id: its stored `meta.projectId`, else this page's. */
  const workingId = useCallback((metaProjectId: string | null | undefined) => metaProjectId ?? draftId, [draftId]);
  /** Where a save of this working copy goes, read at call time. */
  const saveTargetFor = useCallback((workingCopyId: string) => saveTarget(model.current, workingCopyId), []);

  return {
    savedProjectId: shown.attachedId,
    everKeptProjectId: shown.everKept,
    projectAttachChecked: shown.checked,
    lastSavedAt,
    setLastSavedAt,
    attachedId,
    revision,
    workingId,
    saveTargetFor,
    resetForAccount,
    attach,
    noteSaved,
    rereadRevision,
    detach,
    markChecked,
  };
}

/**
 * Where saving stands on the print page (the rest of the `BookSession` store):
 * the save's status, how opening a bookmarked project turned out, and the
 * refs the save write and autosave read across awaits. Moved out of the page
 * unchanged; these have one owner now instead of being page locals handed to
 * three hooks. Which document the book is lives in `useBookIdentity`.
 */
export function useSaveState(accountProjectId: string | null) {
  const [saveStatus, setSaveStatus] = useState<AccountSaveStatus | null>(null);
  const [projectLoading, setProjectLoading] = useState(Boolean(accountProjectId));
  /**
   * How opening a bookmarked `?project=` link turned out.
   *
   * Needed because "still loading" and "will never load" looked identical.
   * `items` stays null until a job's ids land, and the three ways a bookmarked
   * project fails — signed out, not yours / deleted, request failed — all
   * returned without ever setting them. The page then sat on "Loading your
   * project…" forever. A toast fired in two of those cases, which is not a
   * thing to say to someone staring at a spinner that will never stop.
   */
  const [projectAccess, setProjectAccess] = useState<
    "needs-auth" | "missing" | "failed" | null
  >(null);
  const lastSavedFingerprintRef = useRef<string | null>(null);
  /**
   * Whether the LAST successful save agreed with the mode being edited right
   * now — the thing `autosaveEnabled` alone can't tell apart.
   *
   * `autosaveEnabled` answers "has this document ever been saved," which is
   * not the same question as "has THIS MODE of it." A recipe-cards project
   * that was explicitly saved gives a free pass to a cookbook scaffold that
   * was never asked to be kept: switch to Cookbook, and `scaffoldCookbook`'s
   * cover/chapters would autosave within the 1.5s debounce below, with
   * nobody having pressed anything. Comparing this ref against the current
   * `cookbookMode` is what tells "an edit to something already agreed to be
   * kept" apart from "a mode nobody has said yes to yet" — set on every
   * successful save (`writeProject`) and on load (a reopened project's own
   * `cookbookMode` IS the last thing it was saved as, so it starts agreeing
   * with itself).
   */
  const lastSavedCookbookModeRef = useRef<boolean>(false);
  const lastAttemptedFingerprintRef = useRef<string | null>(null);
  const saveInFlightRef = useRef(false);
  /** The first save of a new cookbook is made on the cook's behalf and the rail
      already reports it, so it skips the "Saved to Projects" toast a card job's
      first save gets. */
  const quietFirstSaveRef = useRef(false);
  /**
   * Which write the page is currently waiting on.
   *
   * Bumped when a save starts, so a write that finally answers after it has
   * been given up on (see `SAVE_TIMEOUT_MS`) or superseded cannot report its
   * result over a newer one's — it would otherwise set "Saved" on top of a
   * failure, or hand back a revision that has already moved.
   */
  const saveGenerationRef = useRef(0);
  /**
   * A save that arrived while another was in flight, held as the finished
   * DOCUMENT rather than as an intention to build one later.
   *
   * This used to be a bare "one more, please" flag replayed through
   * `latestSaveRef`, which re-read the workspace at replay time — and the one
   * moment a save is most likely to be queued is also the moment the workspace
   * is about to be emptied. Leaving the page files the project and then calls
   * `queue.clear()`; if an autosave was still in flight, the save leaving asked
   * for was replayed a moment later against the cleared desk, where
   * `currentProject()` answers null and the save returns having written
   * nothing. The header's last word was "Saved", and the account had no copy.
   *
   * Holding the assembled snapshot means a queued save writes what was on
   * screen when it was asked for, whatever has happened since.
   */
  const queuedSaveRef = useRef<PendingSave | null>(null);
  const flushOnHideRef = useRef<() => void>(() => undefined);
  /** The cook answered the "Newer version found" prompt by choosing to
      overwrite, and this save is that answer. Read once by the adoption path,
      which otherwise refuses to replace a document it has never written, and
      cleared as soon as the save it authorized has been attempted — an approval
      is for one write, not a standing permission. */
  const adoptionOverwriteApprovedRef = useRef(false);
  return {
    saveStatus,
    setSaveStatus,
    projectLoading,
    setProjectLoading,
    projectAccess,
    setProjectAccess,
    lastSavedFingerprintRef,
    lastSavedCookbookModeRef,
    lastAttemptedFingerprintRef,
    saveInFlightRef,
    quietFirstSaveRef,
    saveGenerationRef,
    queuedSaveRef,
    flushOnHideRef,
    adoptionOverwriteApprovedRef,
  };
}
