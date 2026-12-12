"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * "Printed from recipeprinter.com" on a card, for RecipePrinter's own promo
 * prints. Offered to the accounts below only, as a checkbox in Print settings,
 * and kept per device (it is for a stack of handouts, not a recipe's look).
 *
 * Where it prints: a card whose link shows and that runs onto a back puts it on
 * the back, so it doesn't crowd the link; any other card puts it in the front
 * footer. See the footer in components/RecipeCardPrint.tsx.
 *
 * On /print the setting lives in the book settings store, the account check is
 * made in features/upgrade/useArrivalPass, and the store's provider
 * (app/print/state/stores.tsx) hands the result to every card and measurer.
 */
const PROMO_CREDIT_EMAILS = new Set(["mwinger5@gmail.com"]);
const STORAGE_KEY = "rp:promoCredit";

export const PROMO_CREDIT_TEXT = "Printed from recipeprinter.com";

export function promoCreditOfferedTo(email: string | null | undefined): boolean {
  return Boolean(email) && PROMO_CREDIT_EMAILS.has(email!.trim().toLowerCase());
}

/** The checkbox's state, remembered on this device. */
export function usePromoCreditSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      setOn(window.localStorage.getItem(STORAGE_KEY) === "1");
    } catch {
      // Storage blocked: the box just starts unticked.
    }
  }, []);
  const set = (next: boolean) => {
    setOn(next);
    try {
      if (next) window.localStorage.setItem(STORAGE_KEY, "1");
      else window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Storage blocked: it holds for this visit.
    }
  };
  return [on, set];
}

const PromoCreditContext = createContext(false);

export function PromoCreditProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <PromoCreditContext.Provider value={on}>{children}</PromoCreditContext.Provider>;
}

export function usePromoCredit(): boolean {
  return useContext(PromoCreditContext);
}
