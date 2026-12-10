"use client";

import type { GiftKind } from "@/lib/giftProduct";
import type { GiftCardDesignId } from "@/types/recipe";
import { localStore, sessionStore } from "@/lib/storage";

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
  toName?: string | null;
  /** The design picked at checkout. Missing on gifts bought before it was kept. */
  design?: GiftCardDesignId | null;
  fromName: string | null;
  message: string | null;
  purchasedAtMs: number;
  status: GiftStatus;
}

export interface PublicGift {
  kind: GiftKind;
  /** The card's own "For" name and design, so the recipient sees the card they were given. */
  toName?: string | null;
  design?: GiftCardDesignId | null;
  fromName: string | null;
  message: string | null;
  redeemable: boolean;
  /** The signed-in viewer is who redeemed it. */
  redeemedByYou?: boolean;
  refunded?: boolean;
}

export type RedeemResult =
  | {
      ok: true;
      kind: "pro_year" | "studio_2mo";
      fulfillment: "promo" | "extension" | "pending";
      endsAtMs: number | null;
      /** What the gift gave or moved (CookPilot's giftSteps, decision D6): a
          Year gift to a Studio member extends Studio, so it can say Studio.
          Missing from a server older than Studio, which only gave Pro. */
      entitlement?: "pro" | "studio";
    }
  | { ok: true; kind: "cookbook"; credits: number }
  // already_have: the gift would give nothing (a year of Pro to someone with
  // Pro for good); the code stays unspent for someone else.
  | { ok: false; reason: "not_found" | "already_redeemed" | "void" | "own_gift" | "already_have" };

export function giftStatus(giftId: string): Promise<{ ready: false } | { ready: true; gift: BoughtGift }> {
  return callGift({ op: "status", giftId });
}

/**
 * Waits for the webhook to record a just-bought gift. RevenueCat usually
 * delivers within seconds; past `timeoutMs` the caller says it'll appear in
 * "Purchased gifts" shortly.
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

/** `confirmOwn`: the buyer has said they want to keep their own gift (Amelia, 2026-12-02). */
export function redeemGift(code: string, confirmOwn = false): Promise<RedeemResult> {
  return callGift({ op: "redeem", code, ...(confirmOwn ? { confirmOwn: true } : {}) });
}

export async function cookbookCredits(): Promise<number> {
  return (await callGift<{ credits: number }>({ op: "credits" })).credits ?? 0;
}

/** A cookbook gift this account redeemed and hasn't put on a book yet. */
export interface AvailableGift {
  fromName: string | null;
  redeemedAtMs: number | null;
}

/** The cookbook gifts waiting to be used, for "Available gifts" in Settings. */
export async function availableGifts(): Promise<AvailableGift[]> {
  return (await callGift<{ gifts?: AvailableGift[] }>({ op: "credits" })).gifts ?? [];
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
  | { action: "buy"; kind: GiftKind; toName: string; fromName: string; design?: GiftCardDesignId };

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
 * The design each gift's card was made in, on this browser. CookPilot keeps
 * no design (the card is drawn here and by /api/gift-card from the gift's
 * own fields), so a gift bought elsewhere opens in Classic, and any card can
 * be switched before it is downloaded again.
 */
const GIFT_DESIGNS_KEY = "recipeprinter:gift-designs:v1";

export function rememberGiftDesign(code: string, design: GiftCardDesignId): void {
  const all = localStore.getJson<Record<string, GiftCardDesignId>>(GIFT_DESIGNS_KEY) ?? {};
  localStore.setJson(GIFT_DESIGNS_KEY, { ...all, [code]: design });
}

export function giftDesignFor(code: string): GiftCardDesignId | null {
  return localStore.getJson<Record<string, GiftCardDesignId>>(GIFT_DESIGNS_KEY)?.[code] ?? null;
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
  design?: GiftCardDesignId;
  output: "pdf" | "png" | "jpg";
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
