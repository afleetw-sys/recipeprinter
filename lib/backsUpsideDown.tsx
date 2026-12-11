"use client";

import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

/**
 * "Print backs upside down", for two-sided cards fed back in by hand.
 *
 * A printer starts each pass a fixed distance after the card's leading edge,
 * and that distance is rarely exact. Fed back in with the SAME end first, the
 * error lands at the same end of the card on both sides and the back lines up,
 * but the back reads upside down. Fed the other end first, the back reads the
 * right way up and the error lands at the opposite end, so front and back
 * miss by twice it (Amelia's Brother, 2026-12-11: about 1/8in).
 *
 * This prints every back turned 180 degrees, so a card fed back in the end
 * that lines up still reads the right way up. Print only: the preview stays
 * upright. Kept per device, since it belongs to the printer, not the recipes.
 * Offered only to RecipePrinter's own accounts for now: the list in
 * lib/promoCredit.tsx, checked in useArrivalPass (`promoCreditOffered`).
 *
 * Where it applies: `[data-backs-upside-down]` on the print containers
 * (components/print/ScaledPage.tsx, TwoUpPrintPages.tsx), and the rules under
 * "Backs upside down" in app/print/print.css.
 */
const STORAGE_KEY = "rp:backsUpsideDown";

/** The checkbox's state, remembered on this device. */
export function useBacksUpsideDownSetting(): [boolean, (on: boolean) => void] {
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

const BacksUpsideDownContext = createContext(false);

export function BacksUpsideDownProvider({ on, children }: { on: boolean; children: ReactNode }) {
  return <BacksUpsideDownContext.Provider value={on}>{children}</BacksUpsideDownContext.Provider>;
}

export function useBacksUpsideDown(): boolean {
  return useContext(BacksUpsideDownContext);
}
