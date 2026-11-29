/**
 * "You're on Pro" after a purchase in any of the Pro checkouts, announced from
 * wherever it happened and shown once by `ProWelcomeHost` in the root layout.
 *
 * Also the one signal that Pro just changed, so pages holding a customerInfo
 * read it again instead of waiting for a reload.
 */

import { markImportsUnlimited } from "@/lib/importMeter";

const listeners = new Set<() => void>();

export function announceProWelcome(): void {
  // Pro on every page now, including the ones that never read the purchase
  // SDK (the homepage's "Upgrade to Pro", the import count).
  markImportsUnlimited();
  listeners.forEach((listener) => listener());
  announceProChanged();
}

export function subscribeProWelcome(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const PRO_CHANGED_EVENT = "recipeprinter:pro-changed";

/** Pro was granted or extended outside a purchase this page made. */
export function announceProChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(PRO_CHANGED_EVENT));
}
