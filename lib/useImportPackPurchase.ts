"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { User } from "firebase/auth";
import { track, truncateReason } from "@/lib/analytics";
import { friendlyPurchaseSetupError } from "@/lib/friendlyErrors";
import {
  refreshImportUsage,
  rememberedExtraImports,
  subscribeImportUsage,
  waitForExtraImports,
} from "@/lib/importMeter";
import { IMPORT_PACK_SIZE } from "@/lib/importPackProduct";
import { localStore } from "@/lib/storage";

/**
 * Buying an import pack from the import limit dialog (docs/import-packs.md).
 *
 * Bought as the account's own id, like every purchase; a signed-out cook signs
 * in first, in the dialog's own sign-in step. The imports are the server's to
 * give: RevenueCat's webhook credits them, and this only waits (up to
 * `CREDIT_WAIT_MS`) for the meter to report them. Until they show, the dialog
 * says they're on their way instead of selling a second pack, so a slow
 * webhook can't be paid for twice.
 */

/** How long to wait for the webhook's credit before saying it's on its way. */
export const CREDIT_WAIT_MS = 20_000;
/** How long a bought pack that hasn't shown yet keeps the offer from repeating. */
export const PENDING_PACK_MS = 10 * 60_000;
const PENDING_KEY = "recipeprinter:import-pack-pending:v1";

interface PendingPack {
  at: number;
  /** Bought imports there will be once it lands. */
  atLeast: number;
}

function readPending(nowMs: number): PendingPack | null {
  try {
    const parsed = JSON.parse(localStore.get(PENDING_KEY) ?? "null") as Partial<PendingPack> | null;
    if (!parsed || typeof parsed.at !== "number" || typeof parsed.atLeast !== "number") return null;
    if (nowMs - parsed.at > PENDING_PACK_MS) return null;
    return { at: parsed.at, atLeast: parsed.atLeast };
  } catch {
    return null;
  }
}

/**
 * Whether a pack bought here is still on its way: bought in the last ten
 * minutes and not yet reported by the meter. Pure apart from storage.
 */
export function importPackPending(nowMs: number = Date.now()): boolean {
  const pending = readPending(nowMs);
  if (!pending) return false;
  if (rememberedExtraImports().left >= pending.atLeast) {
    localStore.remove(PENDING_KEY);
    return false;
  }
  return true;
}

/**
 * "I pressed it, then you asked me to sign in." On a phone sign-in is a
 * redirect that reloads the page (lib/proUpgradeIntent.ts says why), so the
 * press is kept in local storage, short-lived and one-shot, like Pro's plan
 * choice. Closing the dialog drops it.
 */
const INTENT_KEY = "recipeprinter:import-pack-after-signin:v1";
const INTENT_TTL_MS = 30 * 60_000;

function rememberIntent(): void {
  localStore.setJson(INTENT_KEY, { at: Date.now() });
}

/** Spends a pack press waiting on sign-in, if there is a fresh one. */
export function takeImportPackIntent(nowMs: number = Date.now()): boolean {
  const intent = localStore.getJson<{ at?: number }>(INTENT_KEY);
  if (!intent) return false;
  localStore.remove(INTENT_KEY);
  return typeof intent.at === "number" && nowMs - intent.at <= INTENT_TTL_MS;
}

/** The dialog was closed: a press waiting on sign-in is dropped. */
export function forgetImportPackIntent(): void {
  localStore.remove(INTENT_KEY);
}

/** What the import limit dialog shows and does for the pack (`ProUpgradeDialog`'s `importPack`). */
export interface ImportPackOffer {
  /** The price as this visitor is quoted it. */
  price: string;
  imports: number;
  busy: boolean;
  /** Bought, not yet credited: no second checkout. */
  pending: boolean;
  /** Signed out, and the account last used here has bought imports: the line
      says to sign in to use them, and nothing is sold. */
  onAccount: boolean;
  /** Pressed (signed in), or signed in from the dialog after pressing it. */
  onBuy: () => void;
}

export function useImportPackPurchase({
  user,
  trigger,
  price,
  onDone,
  notify,
  notifyError,
  resumesAfterSignIn = true,
}: {
  user: User | null;
  /** Carries on a press made before signing in. Only the import limit
      dialog, which asks for the sign-in: a page that is always signed in
      (Settings) must never start a checkout pressed somewhere else. */
  resumesAfterSignIn?: boolean;
  /** The door, for the purchase events (`import_limit`). */
  trigger: string;
  price: string;
  /** Close the dialog: the purchase finished or the sign-in found imports. */
  onDone: () => void;
  notify: (message: string) => void;
  notifyError: (message: string) => void;
}): ImportPackOffer {
  const extra = useSyncExternalStore(subscribeImportUsage, rememberedExtraImports, () => ({ left: 0, onAccount: false }));
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState(() => importPackPending());
  // Pressed while signed out: carried on once the account reaches this hook.
  const [wanted, setWanted] = useState(false);
  const running = useRef(false);
  const uid = user?.uid ?? null;

  // A pack bought earlier that hadn't landed: ask again on opening, so the
  // dialog stops saying "on their way" as soon as it has.
  useEffect(() => {
    if (pending) void refreshImportUsage().then(() => setPending(importPackPending()));
  }, [pending]);

  const buy = useCallback(async () => {
    if (!user || running.current) return;
    running.current = true;
    setBusy(true);
    const customerId = user.uid;
    let packsBefore: number | undefined;
    try {
      // What's credited before this purchase, read fresh, so the wait below
      // knows when this pack has arrived.
      await refreshImportUsage();
      const before = rememberedExtraImports();
      packsBefore = before.packsBought;
      const door = { product: "import_pack" as const, trigger, customerId, ...(packsBefore !== undefined ? { packsBefore } : {}) };
      track("purchase_started", door);
      const { purchaseRecipePrinterImportPack } = await import("@/lib/recipePrinterPurchases");
      const result = await purchaseRecipePrinterImportPack({ userId: customerId, email: user.email });
      if (result.cancelled) {
        track("purchase_cancelled", door);
        return;
      }
      track("purchase_completed", door);
      const atLeast = before.left + IMPORT_PACK_SIZE;
      localStore.set(PENDING_KEY, JSON.stringify({ at: Date.now(), atLeast } satisfies PendingPack));
      setPending(true);
      onDone();
      const startedAt = Date.now();
      const landed = await waitForExtraImports(atLeast, CREDIT_WAIT_MS);
      track("import_pack_credited", { landed, waitedMs: Date.now() - startedAt });
      setPending(importPackPending());
      notify(
        landed
          ? `${IMPORT_PACK_SIZE} more imports are ready.`
          : "Your purchase went through. Your imports will be ready in a moment.",
      );
    } catch (error) {
      track("purchase_failed", {
        product: "import_pack",
        trigger,
        customerId,
        reason: truncateReason(error),
        ...(packsBefore !== undefined ? { packsBefore } : {}),
      });
      notifyError(friendlyPurchaseSetupError(error));
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [user, trigger, onDone, notify, notifyError]);

  // Signed in after pressing, in the dialog or back from a phone's sign-in
  // redirect: the account's own imports may already cover them (`onAccount`),
  // else checkout.
  useEffect(() => {
    if (!uid) return;
    const pressed = resumesAfterSignIn && takeImportPackIntent();
    if (!wanted && !pressed) return;
    setWanted(false);
    void (async () => {
      await refreshImportUsage();
      if (rememberedExtraImports().left > 0) {
        onDone();
        notify("Your extra imports are ready to use.");
        return;
      }
      void buy();
    })();
  }, [wanted, uid, buy, onDone, notify, resumesAfterSignIn]);

  const onBuy = useCallback(() => {
    track("import_pack_clicked", { trigger, signedIn: Boolean(uid), onAccount: extra.onAccount });
    if (!uid) {
      rememberIntent();
      setWanted(true);
      return;
    }
    void buy();
  }, [uid, buy, trigger, extra.onAccount]);

  return {
    price,
    imports: IMPORT_PACK_SIZE,
    busy,
    pending,
    onAccount: !uid && extra.onAccount,
    onBuy,
  };
}
