import { recipePrinterUserPath } from "@/lib/firebase/recipePrinterPaths";
import { localStore } from "@/lib/storage";

/**
 * Whether "Why did you cancel?" has been asked (lib/proCancelReason.ts). Like
 * the Pro decline question (lib/proDeclineAsked.ts) it is remembered on the
 * browser and on the account, and every doubt reads as "already asked": a
 * question we skip costs one answer, a question asked twice costs the promise.
 *
 * Kept apart from the rule so the root layout's host can read the browser's
 * answer without loading anything else.
 */

const DEVICE_KEY = "rp:pro-cancel-asked-at";
/** Write-once, server clock. firestore.rules allows exactly this key. */
export const CANCEL_ASKED_ACCOUNT_FIELD = "proCancelAskedAt";

/** True when this browser has asked, or cannot remember whether it has. */
export function proCancelAskedOnDevice(): boolean {
  if (!localStore.available()) return true;
  return localStore.get(DEVICE_KEY) !== null;
}

/** The account says it was asked elsewhere: remember that here, so this
 *  browser stops reading the account to find out. */
export function rememberProCancelAskedOnDevice(): void {
  if (localStore.get(DEVICE_KEY) === null) localStore.set(DEVICE_KEY, String(Date.now()));
}

/** Best effort on both sides; a failed account write only costs cross-device memory. */
export async function markProCancelAsked(uid: string): Promise<void> {
  localStore.set(DEVICE_KEY, String(Date.now()));
  try {
    const [{ doc, serverTimestamp, updateDoc }, { getDb }] = await Promise.all([
      import("firebase/firestore"),
      import("@/lib/firebase/db"),
    ]);
    await updateDoc(doc(getDb(), ...recipePrinterUserPath(uid)), {
      [CANCEL_ASKED_ACCOUNT_FIELD]: serverTimestamp(),
    });
  } catch (error) {
    console.warn("RecipePrinter: could not record the cancel question on the account", error);
  }
}
