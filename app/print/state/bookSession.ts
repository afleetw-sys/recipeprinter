"use client";

/**
 * The book's identity on the print page (A-1, step 1 of the `BookSession`
 * store in docs/print-architecture.md): which account document this working
 * copy is, the revision its next save must find, whether the account has been
 * checked for it, and which document it has ever been kept as.
 *
 * Each change is one named call that writes the page's fields exactly as the
 * page wrote them inline before, so nothing a cook sees or saves changes. Each
 * call is also an event for `lib/book/identity.ts`, running in shadow: an
 * event the model calls impossible is reported once per page load
 * (`book_identity_anomaly`). When that report has stayed quiet, the switch
 * makes saves read the model, and the refs go.
 *
 * `savedProjectIdRef` and `projectRevisionRef` stay refs for now because the
 * save write (lib/printSaveWrite.ts) runs across awaits and reads them there.
 */
import { useRef, useState } from "react";
import { track } from "@/lib/analytics";
import { NO_IDENTITY, transition, type AttachedHow, type IdentityEvent } from "@/lib/book/identity";

export function useBookIdentity() {
  const [savedProjectId, setSavedProjectId] = useState<string | null>(null);
  /** The authoritative id inside queued async saves, which can run before
      React commits the state. State drives the UI. */
  const savedProjectIdRef = useRef<string | null>(null);
  const projectRevisionRef = useRef(0);
  /** When the account copy was last written: a save landing here, or the
      saved document's own `updatedAt` when it was opened (`SaveCloudButton`). */
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  /** The project this page has saved to the account at least once. It
      outlives the account copy: emptying a kept card job deletes that copy,
      and when a recipe comes back the job is kept again rather than left
      unsaved because it now holds a single card. */
  const [everKeptProjectId, setEverKeptProjectId] = useState<string | null>(null);
  /** Whether the working copy has been matched against this account's saved
      documents yet. Autosave waits for it, so it can never mistake an
      already-saved book for a brand-new one. */
  const [projectAttachChecked, setProjectAttachChecked] = useState(false);

  const model = useRef(NO_IDENTITY);
  const reported = useRef(new Set<string>());
  const apply = (event: IdentityEvent) => {
    const { state, anomaly } = transition(model.current, event);
    model.current = state;
    if (!anomaly || event.type === "account_changed" || reported.current.has(anomaly)) return;
    reported.current.add(anomaly);
    track("book_identity_anomaly", { anomaly, event: event.type, ...(event.type === "attached" ? { how: event.how } : {}) });
  };

  /** Signed in, out, or as someone else: the last account's document, check
      and keep are not this one's. */
  function resetForAccount(account: string | null) {
    savedProjectIdRef.current = null;
    setSavedProjectId(null);
    setLastSavedAt(null);
    setEverKeptProjectId(null);
    projectRevisionRef.current = 0;
    setProjectAttachChecked(false);
    apply({ type: "account_changed", account });
  }

  /** This working copy is the account document `id`, at `revision`.
      `updatedAt` is when that document was last written, when known. */
  function attach(account: string, id: string, revision: number, how: AttachedHow, updatedAt?: number | null) {
    projectRevisionRef.current = revision;
    savedProjectIdRef.current = id;
    setSavedProjectId(id);
    setEverKeptProjectId(id);
    if (updatedAt !== undefined) setLastSavedAt(updatedAt);
    apply({ type: "attached", account, id, revision, how });
  }

  /** A save landed: lib/printSaveWrite.ts has already written the refs. */
  function noteSaved(id: string, account: string) {
    setSavedProjectId(id);
    setEverKeptProjectId(id);
    apply({ type: "attached", account, id, revision: projectRevisionRef.current, how: "saved" });
  }

  /** A conflict is being overwritten: the destination's current revision. */
  function rereadRevision(account: string, revision: number) {
    projectRevisionRef.current = revision;
    apply({ type: "revision_reread", account, revision });
  }

  /** An emptied card job's document was deleted: a draft again. */
  function detach(account: string, id: string) {
    savedProjectIdRef.current = null;
    setSavedProjectId(null);
    setLastSavedAt(null);
    projectRevisionRef.current = 0;
    apply({ type: "detached", account, id });
  }

  /** The account's documents have answered for this working copy. */
  function markChecked(account: string | null) {
    setProjectAttachChecked(true);
    apply({ type: "checked", account });
  }

  return {
    savedProjectId,
    savedProjectIdRef,
    projectRevisionRef,
    lastSavedAt,
    setLastSavedAt,
    everKeptProjectId,
    projectAttachChecked,
    resetForAccount,
    attach,
    noteSaved,
    rereadRevision,
    detach,
    markChecked,
  };
}
