import type { CustomerInfo } from "@revenuecat/purchases-js";
import { STUDIO_ADDON_PRODUCT_ID } from "@/lib/studioAddon";
import { hasStudioEntitlement } from "@/lib/recipePrinterPurchases";
import { studioProductId } from "@/lib/studioProduct";
import { planEntitlementId } from "@/lib/access/plans";

/**
 * Monthly Studio's promise (pricing plan, "Subscribing with confidence"):
 * "When you download your cookbook, we'll remind you that you can switch to
 * Pro or cancel." This decides who is reminded and when; the reminder itself
 * is components/StudioDoneReminder.tsx.
 *
 * Only a paying monthly Studio member who's set to renew. Annual Studio is a
 * year chosen on purpose and a gift or promotional grant isn't billed, so
 * none of them is asked. A book bought before Studio never needed it, so its
 * downloads don't ask either (features/upgrade/studioGate.ts); a book made
 * before launch but never bought does, since Studio is what finished it.
 *
 * Once per book, at its first download, and at most once every 30 days, so
 * someone making several books isn't asked each time. Closing it counts.
 */
export const STUDIO_DONE_REMINDER_GAP_MS = 30 * 24 * 60 * 60 * 1000;

export function remindsWhenDone(customerInfo: CustomerInfo | null): boolean {
  if (!hasStudioEntitlement(customerInfo)) return false;
  const studio = customerInfo?.entitlements.active[planEntitlementId("studio")];
  return (
    Boolean(studio) &&
    studio!.store !== "promotional" &&
    // Monthly Studio, or Studio added to Pro Annual by the month (lib/studioAddon.ts).
    (studio!.productIdentifier === studioProductId("monthly") || studio!.productIdentifier === STUDIO_ADDON_PRODUCT_ID) &&
    studio!.willRenew
  );
}

interface Seen {
  books: string[];
  lastAt: number;
}

const key = (uid: string) => `rp-studio-done:${uid}`;

function read(storage: Storage, uid: string): Seen {
  try {
    const seen = JSON.parse(storage.getItem(key(uid)) ?? "null") as Partial<Seen> | null;
    return { books: Array.isArray(seen?.books) ? seen!.books : [], lastAt: Number(seen?.lastAt) || 0 };
  } catch {
    return { books: [], lastAt: 0 };
  }
}

/** Whether this book's download is the one to remind on. */
export function dueForBook(storage: Storage, uid: string, bookId: string, now = Date.now()): boolean {
  const seen = read(storage, uid);
  return !seen.books.includes(bookId) && now - seen.lastAt >= STUDIO_DONE_REMINDER_GAP_MS;
}

/** Called when a book is downloaded by someone it applies to, shown or not. */
export function markBook(storage: Storage, uid: string, bookId: string, shown: boolean, now = Date.now()): void {
  const seen = read(storage, uid);
  const books = seen.books.includes(bookId) ? seen.books : [...seen.books, bookId].slice(-200);
  try {
    storage.setItem(key(uid), JSON.stringify({ books, lastAt: shown ? now : seen.lastAt }));
  } catch {
    // Private mode or a full store: the worst case is one more reminder.
  }
}
