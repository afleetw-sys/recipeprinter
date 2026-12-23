import { recipePrinterUserPath } from "@/lib/firebase/recipePrinterPaths";
import { localStore } from "@/lib/storage";

/**
 * Whether the "Have more recipes to print?" dialog has been shown
 * (components/PrintDialogs.tsx). It shows once per person, ever, when they
 * first press Print on cards (Amelia, 2026-12-21: before the print, so Pro can
 * put the rest of their recipes in it; it was after the print until then):
 * once per browser, and once per account wherever that account signs in (the
 * same shape as lib/proDeclineAsked.ts). Pro is never asked. Anyone who saw
 * the after-print version already has their one showing.
 *
 * New keys on purpose, twice. 2026-10-26: it came back when the referral
 * invite was hidden (since deleted). 2026-11-10: it became "Another recipe?" (it was
 * "Leave feedback"), and everyone sees the new one once, including whoever saw
 * the old one (`feedback-prompt-seen:v2` here, `feedbackPromptSeenAt` on the
 * account, which is write-once and so can't be cleared).
 *
 * The account field needs its own rule in firestore.rules; until that rule is
 * deployed the write is refused, and it's once per browser instead.
 *
 * A browser that blocks site data can't remember it, so there it's once per
 * page rather than never.
 */
export const POST_PRINT_DIALOG_STORAGE_KEY = "recipeprinter:another-recipe-prompt-seen:v1";
/** Write-once, server clock. firestore.rules allows exactly this key. */
const ACCOUNT_FIELD = "anotherRecipePromptSeenAt";

let shownThisPage = false;

/** What the signed-in account says, as far as this page knows yet. */
export type AccountPromptSeen = "signed_out" | "reading" | "seen" | "unseen";

/**
 * Whether pressing Print opens "Have more recipes to print?" instead of
 * printing. Decided inside the click, so nothing here may wait: an account
 * still being read, or a plan not known yet, lets the print through rather
 * than holding it. A Pro or Studio member whose plan hasn't loaded reads as
 * free, and must never be sold Pro (lib/proStatusGate.ts).
 */
export function offerBeforePrint({
  cookbookMode,
  planKnown,
  hasPro,
  proLocked,
  paywallSeen,
  account,
}: {
  cookbookMode: boolean;
  /** `proStatusKnown`: the account's plan has answered. */
  planKnown: boolean;
  /** On any paid plan, Pro or Studio. */
  hasPro: boolean;
  /** Print is about to raise the Pro dialog anyway. */
  proLocked: boolean;
  /** An upgrade prompt was shown lately (lib/paywallSeen.ts): they've had the
      offer and are printing free, so the print goes straight through. */
  paywallSeen: boolean;
  account: AccountPromptSeen;
}): boolean {
  if (cookbookMode || !planKnown || hasPro || proLocked || paywallSeen) return false;
  if (account === "reading" || account === "seen") return false;
  return shouldShowPostPrintDialog();
}

export function shouldShowPostPrintDialog(): boolean {
  return !shownThisPage && localStore.get(POST_PRINT_DIALOG_STORAGE_KEY) === null;
}

/** Rejects when the account could not be read; callers treat that as seen. */
export async function loadPostPrintDialogSeenOnAccount(uid: string): Promise<boolean> {
  const [{ doc, getDoc }, { getDb }] = await Promise.all([
    import("firebase/firestore"),
    import("@/lib/firebase/db"),
  ]);
  const snapshot = await getDoc(doc(getDb(), ...recipePrinterUserPath(uid)));
  return snapshot.get(ACCOUNT_FIELD) != null;
}

/** Remembers it on this browser only, for when the account already has it. */
export function markPostPrintDialogShownOnDevice(): void {
  shownThisPage = true;
  localStore.set(POST_PRINT_DIALOG_STORAGE_KEY, "1");
}

/** Best effort on both sides; a failed account write only costs cross-device memory. */
export async function markPostPrintDialogShown(uid: string | null = null): Promise<void> {
  markPostPrintDialogShownOnDevice();
  if (!uid) return;
  try {
    const [{ doc, serverTimestamp, updateDoc }, { getDb }] = await Promise.all([
      import("firebase/firestore"),
      import("@/lib/firebase/db"),
    ]);
    await updateDoc(doc(getDb(), ...recipePrinterUserPath(uid)), {
      [ACCOUNT_FIELD]: serverTimestamp(),
    });
  } catch (error) {
    console.warn("RecipePrinter: could not record the another-recipe dialog on the account", error);
  }
}

export function resetPostPrintDialogForTest(): void {
  shownThisPage = false;
}
