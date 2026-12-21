"use client";

import { useSyncExternalStore } from "react";
import {
  currencyForCountry,
  formatPrice,
  localizePriceText,
  priceSheetFor,
  type PriceCurrency,
  type PriceSheet,
} from "@/lib/priceCurrency";
import { proAnnualSavingsPercent } from "@/lib/proProduct";
import { importPackAmountFor, studioAddonAmountFor } from "@/lib/priceCurrency";
import { STUDIO_ADDON_PRICE_FALLBACK } from "@/lib/studioAddon";
import { IMPORT_PACK_PRICE_FALLBACK } from "@/lib/importPackProduct";

/** An import pack in the sheet's currency (lib/importPackProduct.ts). */
function importPackPrice(currency: string, country: string | null): string {
  const amount = importPackAmountFor(currency);
  return amount === null ? IMPORT_PACK_PRICE_FALLBACK : formatPrice(amount, currency, country);
}

/** The add-on's month in the sheet's currency, whole amounts without ".00". */
function studioAddonPrice(currency: string, country: string | null): string {
  const amount = studioAddonAmountFor(currency);
  return amount === null ? STUDIO_ADDON_PRICE_FALLBACK : formatPrice(amount, currency, country).replace(/[.,]00$/, "");
}
import { VISITOR_COUNTRY_COOKIE } from "@/lib/usdPriceLabel";

export function readVisitorCountry(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.match(new RegExp(`(?:^|; )${VISITOR_COUNTRY_COOKIE}=([A-Z]{2})(?:;|$)`));
  return match?.[1] ?? null;
}

/** The currency this visitor is quoted in, and so the one checkout must ask
    RevenueCat for. */
export function visitorCurrency(): PriceCurrency {
  return currencyForCountry(readVisitorCountry());
}

// The cookie is set before the page loads and never changes during a visit,
// so there is nothing to subscribe to.
const subscribe = () => () => {};

// RevenueCat's own prices for this customer, once something has read them
// (see `loadRecipePrinterPrices`). Module state rather than context: the
// surfaces that show a price are scattered across unrelated trees, and the
// read happens once per visit.
let livePriceSheet: PriceSheet | null = null;
const liveListeners = new Set<() => void>();

export function setLivePriceSheet(sheet: PriceSheet): void {
  livePriceSheet = sheet;
  liveListeners.forEach((listener) => listener());
}

function subscribeLive(listener: () => void) {
  liveListeners.add(listener);
  return () => {
    liveListeners.delete(listener);
  };
}

export interface VisitorPrices {
  /** The currency those prices are in. */
  currency: string;
  /** Rewrites our dollar prices in any piece of copy to this visitor's. */
  label: (text: string) => string;
  /** A single amount in minor units, e.g. what a subscriber actually pays. */
  format: (amount: number, currency: string) => string;
  /** What annual saves over twelve monthly payments, in this currency. */
  annualSavingsPercent: number;
  /** The annual plan as a monthly figure ("$3.33"), always shown beside
      `annualTotal` so it never reads as a monthly charge. */
  annualPerMonth: string;
  /** What the annual plan charges once a year ("$39.99"). */
  annualTotal: string;
  /** The free plan's price, "$0" or "£0". */
  free: string;
  /** Studio (lib/studioProduct.ts): monthly, the annual plan as a monthly
      figure, and what the annual plan charges once a year. */
  studioMonthly: string;
  studioAnnualPerMonth: string;
  studioAnnualTotal: string;
  /** What Studio's annual saves over twelve monthly payments. */
  studioAnnualSavingsPercent: number;
  /** Studio added to Pro Annual, a month (lib/studioAddon.ts), e.g. "$5". */
  studioAddonMonthly: string;
  /** An import pack, once (lib/importPackProduct.ts), e.g. "$2.99". */
  importPack: string;
}

/**
 * Prices as this visitor should read them. The server render (and the first
 * client render, so hydration matches) knows no country and shows plain
 * dollars; the visitor's own currency settles in right after. RevenueCat's
 * prices replace the built-in table as soon as they are known.
 */
export function useVisitorPrices(): VisitorPrices {
  const country = useSyncExternalStore(subscribe, readVisitorCountry, () => null);
  const live = useSyncExternalStore(subscribeLive, () => livePriceSheet, () => null);
  const sheet = live ?? priceSheetFor(currencyForCountry(country));
  return {
    currency: sheet.currency,
    label: (text) => localizePriceText(text, sheet, country),
    format: (amount, currency) => formatPrice(amount, currency, country),
    annualSavingsPercent: proAnnualSavingsPercent(sheet.amounts.pro_monthly, sheet.amounts.pro_annual),
    annualPerMonth: formatPrice(Math.round(sheet.amounts.pro_annual / 12), sheet.currency, country),
    annualTotal: formatPrice(sheet.amounts.pro_annual, sheet.currency, country),
    free: formatPrice(0, sheet.currency, country).replace(/[.,]00$/, ""),
    studioMonthly: formatPrice(sheet.amounts.studio_monthly, sheet.currency, country),
    studioAnnualPerMonth: formatPrice(Math.round(sheet.amounts.studio_annual / 12), sheet.currency, country),
    studioAnnualTotal: formatPrice(sheet.amounts.studio_annual, sheet.currency, country),
    studioAnnualSavingsPercent: proAnnualSavingsPercent(sheet.amounts.studio_monthly, sheet.amounts.studio_annual),
    studioAddonMonthly: studioAddonPrice(sheet.currency, country),
    importPack: importPackPrice(sheet.currency, country),
  };
}
