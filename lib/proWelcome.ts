/**
 * "You're on Pro" after a purchase in any of the Pro checkouts, announced from
 * wherever it happened and shown once by `ProWelcomeHost` in the root layout.
 *
 * Also the one signal that Pro just changed, so pages holding a customerInfo
 * read it again instead of waiting for a reload.
 */

import { markImportsUnlimited } from "@/lib/importMeter";

/** `gift`: Pro came from redeeming a gift, so the dialog sends them home to start (Amelia, 2026-12-02). */
export interface ProWelcomeOptions {
  gift?: boolean;
  /** The plan bought or given; the welcome names it. Missing means Pro. */
  plan?: "pro" | "studio";
}

const listeners = new Set<(options: ProWelcomeOptions) => void>();

export function announceProWelcome(options: ProWelcomeOptions = {}): void {
  // Pro on every page now, including the ones that never read the purchase
  // SDK (the homepage's "Upgrade to Pro", the import count).
  markImportsUnlimited();
  listeners.forEach((listener) => listener(options));
  announceProChanged();
}

export function subscribeProWelcome(listener: (options: ProWelcomeOptions) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export const PRO_CHANGED_EVENT = "recipeprinter:pro-changed";

/** Pro was granted or extended outside a purchase this page made. */
export function announceProChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(PRO_CHANGED_EVENT));
}
