/**
 * When something the cook asked for before signing in can carry on (roadmap
 * Initiative 1, A-2 "Workflows"). A save, or a Buy & download, pressed signed
 * out is written down, because on a phone signing in is a redirect and the
 * page dies (lib/saveIntent, lib/purchaseAfterSignIn). On the page the
 * sign-in comes back to, the account arrives well before the book does, and
 * spending the promise in that gap does nothing and throws it away. These say
 * when the page has rebuilt enough. Moved out of the print page's effects
 * unchanged.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import { hasSomethingToSave } from "@/lib/printAutosave";

export interface PageRebuilt {
  signedIn: boolean;
  /** Whether this account already holds the book is known (the reattach read is back). */
  attachChecked: boolean;
  /** A saved project is still opening. */
  projectLoading: boolean;
  /** The book's items, or null before they hydrate. */
  itemCount: number | null;
  /** The book's metadata has hydrated, so its id is its own, not a placeholder. */
  metaHydrated: boolean;
}

/**
 * A save asked for before signing in can run: signed in, the account's copy
 * known, the book loaded with something to save, and its id its own.
 */
export function saveCanResume(page: PageRebuilt & { cookbook: boolean }): boolean {
  if (!page.signedIn || !page.attachChecked) return false;
  if (page.projectLoading || page.itemCount === null) return false;
  if (!hasSomethingToSave({ itemCount: page.itemCount, cookbook: page.cookbook })) return false;
  return page.metaHydrated;
}

/**
 * A cookbook purchase asked for before signing in can carry on: the same,
 * for a cookbook, once whether the account already owns it is known (a book
 * bought elsewhere goes straight to its download).
 */
export function cookbookPurchaseCanResume(page: PageRebuilt & { cookbookMode: boolean; accessLoading: boolean }): boolean {
  if (!page.signedIn || !page.attachChecked || page.projectLoading || page.itemCount === null) return false;
  if (!page.metaHydrated || !page.cookbookMode) return false;
  return !page.accessLoading;
}
