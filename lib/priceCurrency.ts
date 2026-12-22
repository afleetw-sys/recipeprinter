import { labelUsdPrice } from "@/lib/usdPriceLabel";

/**
 * Which currency a visitor is quoted and charged in, and what each product
 * costs in it.
 *
 * RevenueCat Web Billing holds one hand-entered price per currency on each
 * product; nothing converts automatically. This table is the same set of
 * numbers, kept here for one reason: a signed-out visitor has to see a price,
 * and asking RevenueCat for it would configure the SDK and mint a customer
 * record for someone who only opened the site (see `getPurchases`). Anyone
 * RevenueCat already knows gets the real prices from it instead
 * (`loadRecipePrinterPrices`), so this table is only ever the first guess.
 *
 * One decision drives both ends. The currency chosen here from the country
 * cookie is the one shown on every paywall AND the one handed to
 * `getOfferings({ currency })` at checkout, so RevenueCat's own geolocation
 * never gets to pick a different one than the page displayed.
 *
 * EVERY NUMBER BELOW MUST MATCH THE REVENUECAT DASHBOARD. A price there cannot
 * be edited once saved, so the dashboard is the side that wins: if the two
 * ever differ, change this file.
 */
export type PriceCurrency =
  | "USD" | "CAD" | "GBP" | "EUR" | "AUD" | "NZD" | "CNY"
  | "JPY" | "HKD" | "SGD" | "PLN" | "CHF" | "BRL";

export type PricedProduct =
  | "pro_monthly"
  | "pro_annual"
  | "cookbook"
  | "cookbook_pro_first"
  | "studio_monthly"
  | "studio_annual";

/**
 * Prices in hundredths of the currency's main unit, in whatever `currency`
 * says. Hundredths for every currency, including the yen, which has no minor
 * unit: 850 yen is 85000 here, the same scale RevenueCat's micros reduce to.
 */
export interface PriceSheet {
  /** ISO 4217. A string, not `PriceCurrency`, because a sheet read from
      RevenueCat reports whatever RevenueCat actually charged in. */
  currency: string;
  amounts: Record<PricedProduct, number>;
}

/**
 * Whether visitors are quoted and charged in their own currency. Off, it is
 * dollars for everyone, on the page and at checkout alike (`offeringFor`
 * always names the currency, so the two cannot disagree either way).
 */
export function localCurrenciesLive(): boolean {
  return process.env.NEXT_PUBLIC_LOCAL_CURRENCIES === "on";
}

// Main units, laid out as the RevenueCat dashboard shows them so the two can
// be checked against each other line by line:
//                      monthly, annual, cookbook, Pro's first cookbook, Studio monthly, Studio annual
//
// Studio is twice Pro in every currency, rounded to that currency's usual
// ending, so a gift's value matches across plans everywhere (cross-plan gifts,
// decision D6). Its local prices are PROPOSED and await Amelia's approval;
// they go into the production RevenueCat dashboard with her go-ahead, and
// these numbers change to whatever she approves there.
const DASHBOARD_PRICES: Record<PriceCurrency, [number, number, number, number, number, number]> = {
  USD: [4.99, 39.99, 19.99, 15.99, 9.99, 79.99],
  CAD: [7.49, 59.99, 29.99, 23.99, 14.99, 119.99],
  GBP: [3.99, 31.99, 14.99, 11.99, 7.99, 63.99],
  EUR: [4.49, 35.99, 17.49, 13.99, 8.99, 71.99],
  AUD: [7.49, 59.99, 29.99, 23.99, 14.99, 119.99],
  NZD: [9.49, 74.99, 36.99, 29.49, 18.99, 149.99],
  CNY: [34.99, 279.99, 139.99, 111.99, 69.99, 559.99],
  JPY: [850, 6600, 3300, 2640, 1700, 13200],
  HKD: [39.99, 329.99, 164.99, 131.99, 79.99, 659.99],
  SGD: [6.69, 53.99, 26.99, 21.59, 13.39, 107.99],
  PLN: [20.49, 164.99, 81.99, 65.59, 40.99, 329.99],
  CHF: [4.39, 34.99, 17.49, 13.99, 8.79, 69.99],
  BRL: [25.99, 209.99, 104.99, 83.99, 51.99, 419.99],
};

function amountsFor(currency: PriceCurrency): Record<PricedProduct, number> {
  const [monthly, annual, cookbook, cookbookProFirst, studioMonthly, studioAnnual] = DASHBOARD_PRICES[currency].map(
    (price) => Math.round(price * 100),
  );
  return {
    pro_monthly: monthly,
    pro_annual: annual,
    cookbook,
    cookbook_pro_first: cookbookProFirst,
    studio_monthly: studioMonthly,
    studio_annual: studioAnnual,
  };
}

/**
 * Studio added to Pro Annual (lib/studioAddon.ts), a month, in main units.
 * Kept out of `PricedProduct` on purpose: the live sheet is all or nothing, so
 * a product only some accounts can buy must never be able to blank it. USD is
 * Amelia's $5 (2026-12-18). The rest are PROPOSED, at about Studio Monthly
 * less Pro Monthly in each currency, and change to whatever she sets in the
 * RevenueCat dashboard.
 */
const STUDIO_ADDON_DASHBOARD_PRICES: Record<PriceCurrency, number> = {
  USD: 5,
  CAD: 7.49,
  GBP: 3.99,
  EUR: 4.49,
  AUD: 7.49,
  NZD: 9.49,
  CNY: 34.99,
  JPY: 850,
  HKD: 39.99,
  SGD: 6.69,
  PLN: 20.49,
  CHF: 4.39,
  BRL: 25.99,
};

/** The add-on's price in hundredths of `currency`, or null for a currency the
    table doesn't have (checkout then states it). */
export function studioAddonAmountFor(currency: string): number | null {
  return currency in STUDIO_ADDON_DASHBOARD_PRICES
    ? Math.round(STUDIO_ADDON_DASHBOARD_PRICES[currency as PriceCurrency] * 100)
    : null;
}

/**
 * An import pack (lib/importPackProduct.ts), 25 imports once, in main units.
 * Kept out of `PricedProduct` for the add-on's reason: only some cooks can buy
 * it, so it must never be able to blank the live sheet. USD is Amelia's $2.99
 * (2026-12-20). The rest follow Pro Monthly's rate in each currency (local
 * Pro Monthly ÷ $4.99, times $2.99), rounded to that currency's usual ending,
 * as every other product's local price is (Amelia, 2026-12-21). Two packs
 * always cost more than a month of Pro. Set in the staging RevenueCat
 * dashboard 2026-12-21; production's must match.
 */
const IMPORT_PACK_DASHBOARD_PRICES: Record<PriceCurrency, number> = {
  USD: 2.99,
  CAD: 4.49,
  GBP: 2.49,
  EUR: 2.49,
  AUD: 4.49,
  NZD: 5.49,
  CNY: 20.99,
  JPY: 500,
  HKD: 23.99,
  SGD: 3.99,
  PLN: 12.29,
  CHF: 2.69,
  BRL: 15.99,
};

/** A pack's price in hundredths of `currency`, or null for a currency the
    table doesn't have (checkout then states it). */
export function importPackAmountFor(currency: string): number | null {
  return currency in IMPORT_PACK_DASHBOARD_PRICES
    ? Math.round(IMPORT_PACK_DASHBOARD_PRICES[currency as PriceCurrency] * 100)
    : null;
}

/** The built-in table's amounts for a currency RevenueCat answered in, when
    the table has it. */
export function tableAmountsFor(currency: string): Record<PricedProduct, number> | null {
  return currency in DASHBOARD_PRICES ? amountsFor(currency as PriceCurrency) : null;
}

const USD_AMOUNTS = amountsFor("USD");

const COUNTRY_CURRENCIES: Record<string, PriceCurrency> = {
  CA: "CAD",
  GB: "GBP",
  AU: "AUD",
  NZ: "NZD",
  CN: "CNY",
  JP: "JPY",
  HK: "HKD",
  SG: "SGD",
  PL: "PLN",
  CH: "CHF",
  BR: "BRL",
};

const EURO_COUNTRIES = new Set([
  "AT", "BE", "BG", "HR", "CY", "EE", "FI", "FR", "DE", "GR", "IE", "IT", "LV",
  "LT", "LU", "MT", "NL", "PT", "SK", "SI", "ES",
]);

/** Everywhere without a configured currency pays in dollars, as before. */
export function currencyForCountry(country: string | null): PriceCurrency {
  if (!localCurrenciesLive() || !country) return "USD";
  if (EURO_COUNTRIES.has(country)) return "EUR";
  return COUNTRY_CURRENCIES[country] ?? "USD";
}

export function priceSheetFor(currency: PriceCurrency): PriceSheet {
  return { currency, amounts: amountsFor(currency) };
}

/**
 * One price, written the same way wherever it appears. A fixed locale rather
 * than the browser's, so the server render and every visitor agree and a
 * Canadian dollar is never mistaken for a US one: "CA$7.49", "£3.99", "¥850".
 * Dollars keep the existing rule: "$" at home, "US$" abroad.
 */
export function formatPrice(amount: number, currency: string, country: string | null): string {
  if (currency === "USD") return labelUsdPrice(`$${(amount / 100).toFixed(2)}`, country);
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(2)} ${currency}`;
  }
}

const USD_PRICE_PRODUCTS = new Map(
  (Object.entries(USD_AMOUNTS) as [PricedProduct, number][]).map(([product, amount]) => [
    `$${(amount / 100).toFixed(2)}`,
    product,
  ]),
);

// Our four dollar prices as they are typed in copy, not followed by another
// digit. A "US" in front is matched rather than looked behind for: lookbehind
// is a SyntaxError in Safari before 16.4, and this runs at module load, so it
// took down every page that imported this file (lib/browserSupport.test.ts).
const USD_PRICE_PATTERN = new RegExp(
  `(US)?(${Array.from(USD_PRICE_PRODUCTS.keys()).map((price) => price.replace(/[$.]/g, "\\$&")).join("|")})(?!\\d)`,
  "g",
);

/**
 * Rewrite our dollar prices inside a piece of copy to the visitor's price:
 * "$4.99/mo" becomes "CA$7.49/mo", and a sentence naming two prices has both
 * swapped. Everything in the app and on the SEO pages is authored in dollars,
 * and analytics keeps recording the dollar strings, so this is the one place a
 * price changes on its way to the screen.
 *
 * It matches by amount, so it cannot tell our "$4.99" from a competitor's.
 * Never pass it a competitor's column, and where one sentence names both,
 * write theirs with a word joiner ("$⁠4.99") so it is left alone.
 */
export function localizePriceText(text: string, sheet: PriceSheet, country: string | null): string {
  return text.replace(USD_PRICE_PATTERN, (match, usLabel: string | undefined, usdPrice: string) => {
    // Already labelled "US$": the visitor is being shown dollars on purpose.
    if (usLabel) return match;
    const product = USD_PRICE_PRODUCTS.get(usdPrice);
    return product ? formatPrice(sheet.amounts[product], sheet.currency, country) : usdPrice;
  });
}
