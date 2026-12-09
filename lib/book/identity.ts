/**
 * Which saved document the print page's book is (docs/print-architecture.md,
 * `lib/book/identity.ts`; roadmap A-1).
 *
 * A working copy is either a draft, with no account document behind it yet,
 * or attached to one: its id and the revision the next save must match. The
 * page used to keep this in eight places and pick between them with a
 * fallback chain, and overwritten books, saves into the wrong account and
 * duplicate projects all came from those places disagreeing.
 *
 * This is the model, as events, and the one place the page keeps it:
 * `app/print/state/bookSession.ts` applies each event here, and saves,
 * autosave and the page read their answers from it. It ran in shadow first
 * (A-1, step 1), beside the page's old fields, reporting any event it calls
 * impossible (`book_identity_anomaly`); that report still runs.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */

export interface BookIdentity {
  /** The account this identity belongs to; null signed out. */
  account: string | null;
  /** The account document this working copy is, or null for a draft. */
  attachedId: string | null;
  /** The revision the next write must find. Kept for a draft too: a conflict
      raised while a draft is first saved re-reads the destination's revision. */
  revision: number;
  /** Whether this account's documents have been checked for this working copy
      (opened from a link, or matched by the reattach read). Saves wait on it,
      so an already-saved book is never mistaken for a new one. */
  checked: boolean;
  /** The document this page has kept in this account at least once. Outlives
      the attachment: an emptied card job's document is deleted, and when a
      recipe comes back the job is kept again. */
  everKept: string | null;
}

export const NO_IDENTITY: BookIdentity = { account: null, attachedId: null, revision: 0, checked: false, everKept: null };

/** How a working copy came to be attached. */
export type AttachedHow =
  /** Opened from a `?project=` link: the account's copy. */
  | "opened"
  /** Opened from a link, with this device's newer unsaved edits on top. */
  | "recovered"
  /** Matched to its document on arrival without a link. */
  | "reattached"
  /** Matched, with edits the account never got, made from `revision`. */
  | "reattached_unsaved"
  /** A save landed. */
  | "saved";

export type IdentityEvent =
  /** Someone signed in, out, or as someone else: nothing carries over. */
  | { type: "account_changed"; account: string | null }
  | { type: "attached"; account: string; id: string; revision: number; how: AttachedHow }
  /** A conflict is being overwritten: the destination's revision, re-read. */
  | { type: "revision_reread"; account: string; revision: number }
  /** An emptied card job's document was deleted; the copy is a draft again. */
  | { type: "detached"; account: string; id: string }
  /** The account's documents have answered for this working copy. */
  | { type: "checked"; account: string | null };

/** An event the model says can't happen. Each one is a way a book could be
    written somewhere it doesn't belong. */
export type IdentityAnomaly =
  /** The event is about an account that isn't the current one: a read or
      write that began before an account change finished after it. */
  | "other_account"
  /** An attached copy became a different document without the cook opening
      it: a save or a reattach for a document other than the attached one. */
  | "switched_document"
  /** A document was detached that this copy isn't attached to. */
  | "detached_other"
  /** A save landed before this account's documents were checked. */
  | "saved_unchecked";

export interface Transition {
  state: BookIdentity;
  anomaly: IdentityAnomaly | null;
}

/**
 * The next identity after an event, and whether the event was one the model
 * says can't happen. The state still follows the event, the way the page's
 * fields did in shadow, so an anomaly is reported and nothing a cook sees
 * changes because of it.
 */
export function transition(state: BookIdentity, event: IdentityEvent): Transition {
  if (event.type === "account_changed") {
    return { state: { ...NO_IDENTITY, account: event.account }, anomaly: null };
  }
  const anomaly = anomalyOf(state, event);
  switch (event.type) {
    case "attached":
      return {
        state: { ...state, attachedId: event.id, revision: event.revision, everKept: event.id },
        anomaly,
      };
    case "revision_reread":
      return { state: { ...state, revision: event.revision }, anomaly };
    case "detached":
      return { state: { ...state, attachedId: null, revision: 0 }, anomaly };
    case "checked":
      return { state: { ...state, checked: true }, anomaly };
  }
}

function anomalyOf(state: BookIdentity, event: Exclude<IdentityEvent, { type: "account_changed" }>): IdentityAnomaly | null {
  if (event.account !== state.account) return "other_account";
  if (event.type === "attached") {
    if (state.attachedId !== null && state.attachedId !== event.id && !opensAnotherBook(event.how)) return "switched_document";
    if (event.how === "saved" && !state.checked) return "saved_unchecked";
  }
  if (event.type === "detached" && state.attachedId !== event.id) return "detached_other";
  return null;
}

/** Opening a book from its link (the account menu is a client-side
    navigation) replaces whatever was attached: a detach, then an attach. */
function opensAnotherBook(how: AttachedHow): boolean {
  return how === "opened" || how === "recovered";
}

/** The document a save of this working copy writes to: its own when
    attached, else the working copy's id, which a first save adopts. */
export function saveTarget(state: Pick<BookIdentity, "attachedId">, workingId: string): string {
  return state.attachedId ?? workingId;
}
