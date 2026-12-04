/**
 * Gifts: a Cookbook or a Year of Pro bought for someone else.
 *
 * Both are RevenueCat consumables in the `gift` offering, attached to NO
 * entitlement, so buying one never grants the buyer anything. CookPilot's
 * webhook records each purchase as a gift with a code (`processGiftEvent`),
 * and `recipePrinterGift` redeems it. Match `GIFT_PRODUCT_KINDS` in CookPilot's
 * functions/src/recipePrinterGiftRules.ts.
 *
 * Prices: each gift costs exactly what its everyday product costs, in every
 * currency (`gift_cookbook` = `cookbook`, `gift_pro_year` = `pro_annual`), so
 * the page quotes those entries of the price sheet and the dashboard must keep
 * them equal.
 */
import type { PricedProduct } from "@/lib/priceCurrency";

export type GiftKind = "cookbook" | "pro_year";

export const RECIPEPRINTER_GIFT_OFFERING_ID = "gift";

export const GIFT_PRODUCT_IDS: Record<GiftKind, string> = {
  cookbook: "gift_cookbook",
  pro_year: "gift_pro_year",
};

/** How a gift's checkout is logged: as a sale of the product it gives, flagged
    `gift`, so a chart of cookbook (or Pro) purchases counts gifts too and
    `gift = true` still picks them out. As "gift_cookbook" it read as a lost
    cookbook sale (2026-12-04). */
export const GIFT_PURCHASE_EVENT = {
  cookbook: { product: "cookbook", gift: true },
  pro_year: { product: "pro", cycle: "annual", gift: true },
} as const satisfies Record<GiftKind, { product: "cookbook" | "pro"; cycle?: "annual"; gift: true }>;

/** The everyday product whose price a gift shares. */
export const GIFT_PRICED_AS: Record<GiftKind, PricedProduct> = {
  cookbook: "cookbook",
  pro_year: "pro_annual",
};

export const GIFT_FROM_MAX = 60;
/** The name on the card's "For" line. */
export const GIFT_TO_MAX = 60;
export const GIFT_MESSAGE_MAX = 280;

/** Codes are 8 characters from CookPilot's referral alphabet. */
const GIFT_CODE_PATTERN = /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/;

export function normalizeGiftCode(raw: string): string | null {
  const code = raw.replace(/[\s-]/g, "").toUpperCase();
  return GIFT_CODE_PATTERN.test(code) ? code : null;
}

/** `ABCD-EFGH`: easier to read off a card and type back in. */
export function formatGiftCode(code: string): string {
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** Where a code is redeemed: the card prints "recipeprinter.com/redeem" and its QR opens this. */
export function giftUrl(code: string, origin = "https://recipeprinter.com"): string {
  return `${origin}/redeem/${code}`;
}
