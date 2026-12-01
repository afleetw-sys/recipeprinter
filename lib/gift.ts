"use client";

import type { GiftKind } from "@/lib/giftProduct";
import { sessionStore } from "@/lib/storage";

/**
 * Calls to CookPilot's `recipePrinterGift`. Through the shared helper, so each
 * call carries App Check and `rpAnonId` like every other CookPilot call.
 * Redeeming twice is safe: the server treats the same account's second press
 * as the same redemption.
 */
const GIFT_CALLABLE = "recipePrinterGift";

async function callGift<T>(data: Record<string, unknown>): Promise<T> {
  const { callCookPilotParser } = await import("@/lib/parser");
  return (await callCookPilotParser(GIFT_CALLABLE, data)) as T;
}

export type GiftStatus = "unredeemed" | "redeemed" | "void";

export interface BoughtGift {
  code: string;
  kind: GiftKind;
  /** Not stored by CookPilot yet (it reads `gift_to` once it does). */
  toName?: string | null;
  fromName: string | null;
  message: string | null;
  purchasedAtMs: number;
  status: GiftStatus;
}

export interface PublicGift {
  kind: GiftKind;
  fromName: string | null;
  message: string | null;
  redeemable: boolean;
}

export type RedeemResult =
  | { ok: true; kind: "pro_year"; fulfillment: "promo" | "extension" | "pending"; endsAtMs: number | null }
  | { ok: true; kind: "cookbook"; credits: number }
  | { ok: false; reason: "not_found" | "already_redeemed" | "void" | "own_gift" };

export function giftStatus(giftId: string): Promise<{ ready: false } | { ready: true; gift: BoughtGift }> {
  return callGift({ op: "status", giftId });
}

/**
 * Waits for the webhook to record a just-bought gift. RevenueCat usually
 * delivers within seconds; past `timeoutMs` the caller says it'll appear in
 * "Your gifts" shortly.
 */
export async function waitForGift(giftId: string, timeoutMs = 45_000): Promise<BoughtGift | null> {
  const started = Date.now();
  let delay = 1500;
  while (Date.now() - started < timeoutMs) {
    const result = await giftStatus(giftId).catch(() => ({ ready: false as const }));
    if (result.ready) return result.gift;
    await new Promise((resolve) => setTimeout(resolve, delay));
    delay = Math.min(delay * 1.5, 5000);
  }
  return null;
}

export async function myGifts(): Promise<BoughtGift[]> {
  return (await callGift<{ gifts: BoughtGift[] }>({ op: "mine" })).gifts ?? [];
}

export function peekGift(code: string): Promise<{ ok: true; gift: PublicGift } | { ok: false; reason: string }> {
  return callGift({ op: "peek", code });
}

export function redeemGift(code: string): Promise<RedeemResult> {
  return callGift({ op: "redeem", code });
}

export async function cookbookCredits(): Promise<number> {
  return (await callGift<{ credits: number }>({ op: "credits" })).credits ?? 0;
}

export function applyCookbookCredit(
  projectId: string,
): Promise<{ ok: true; alreadyUnlocked: boolean } | { ok: false; reason: "no_credit" }> {
  return callGift({ op: "applyCookbookCredit", projectId });
}

/**
 * A code from /redeem/<code>, or a gift chosen on /gift, kept across the phone
 * sign-in redirect (`signInWithRedirect` reloads the page), the same way
 * `lib/proUpgradeIntent.ts` keeps a chosen plan. 30 minutes, like that one.
 */
const PENDING_GIFT_KEY = "recipeprinter:gift-after-signin:v1";
const PENDING_GIFT_TTL_MS = 30 * 60 * 1000;

export type PendingGift =
  | { action: "redeem"; code: string }
  | { action: "buy"; kind: GiftKind; toName: string; fromName: string };

export function rememberPendingGift(pending: PendingGift): void {
  sessionStore.setJson(PENDING_GIFT_KEY, { ...pending, at: Date.now() });
}

export function takePendingGift(): PendingGift | null {
  const stored = sessionStore.getJson<PendingGift & { at?: number }>(PENDING_GIFT_KEY);
  sessionStore.remove(PENDING_GIFT_KEY);
  if (!stored || typeof stored.at !== "number" || Date.now() - stored.at > PENDING_GIFT_TTL_MS) return null;
  const { at: _at, ...pending } = stored;
  void _at;
  return pending as PendingGift;
}

/**
 * Downloads a gift's card: a PDF to print (4x6 cards on a Letter sheet, with
 * cut lines) or a PNG to send. Rendered by `/api/gift-card` from the gift's
 * own fields with the same component as the /gift preview.
 */
export async function downloadGiftCard(input: {
  kind: GiftKind;
  code: string;
  toName?: string | null;
  fromName?: string | null;
  output: "pdf" | "png";
}): Promise<void> {
  const response = await fetch("/api/gift-card", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(input),
  });
  const body = (await response.json().catch(() => null)) as { downloadUrl?: string; fileName?: string; error?: string } | null;
  if (!response.ok || !body?.downloadUrl) {
    throw new Error(body?.error ?? "The card couldn't be made. Try again in a moment.");
  }
  const link = document.createElement("a");
  link.href = body.downloadUrl;
  link.download = body.fileName ?? "";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
}
