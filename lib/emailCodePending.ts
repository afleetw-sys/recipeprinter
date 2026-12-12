"use client";

import { localStore } from "@/lib/storage";

/**
 * The code step, written down so a reload (or iOS dropping the tab while the
 * cook is in Mail fetching the code) comes back to it instead of to an empty
 * email field. Local storage, not session storage: a cook back from Mail on
 * Android often gets the page loaded afresh rather than the tab restored, and
 * a new tab has no session storage, so the code step was lost and a second
 * code had to be sent (recording 01a261b4, 2026-12-10). It lasts only as long
 * as a code does, and is forgotten on sign-in.
 *
 * Its own module, free of Firebase, because the header (AccountControl) reads
 * it on every page to decide whether to bring the sign-in dialog back.
 */
const PENDING_KEY = "recipeprinter:email-code-pending:v1";
/** How long a code works (CookPilot CODE_TTL_MS), and so how long this record lasts. */
export const CODE_LIFETIME_MS = 10 * 60 * 1000;

export interface PendingCode {
  email: string;
  hasPassword: boolean;
  sentAtMs: number;
}

export function rememberPendingCode(pending: PendingCode): void {
  resumeClaimed = false;
  localStore.setJson(PENDING_KEY, pending);
}

export function readPendingCode(now = Date.now()): PendingCode | null {
  const pending = localStore.getJson<PendingCode>(PENDING_KEY);
  if (!pending || typeof pending.email !== "string" || typeof pending.sentAtMs !== "number") return null;
  if (now - pending.sentAtMs > CODE_LIFETIME_MS) {
    forgetPendingCode();
    return null;
  }
  return pending;
}

export function forgetPendingCode(): void {
  resumeClaimed = false;
  localStore.remove(PENDING_KEY);
}

/**
 * Who brings the code step back on this page load. Two things can: the Pro
 * upgrade dialog, when the code was sent for a plan already chosen
 * (FrontDoorUpgradeHost), and the header's own sign-in dialog for any other
 * sign-in. The first to ask gets it, so the cook never sees both. The upgrade
 * host asks as the page hydrates, before the header's auth has loaded.
 */
let resumeClaimed = false;
export function claimPendingCodeResume(): boolean {
  if (resumeClaimed || !readPendingCode()) return false;
  resumeClaimed = true;
  return true;
}
