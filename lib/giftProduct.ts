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
import { GIFT_STUDIO_TWO_MONTHS_PRODUCT_ID, STUDIO_LIVE } from "@/lib/studioProduct";

/**
 * `studio_2mo`: once Studio is on sale, "Gift a Cookbook" is two months of
 * Studio (gift_studio_2mo, same price as a cookbook), so the recipient can
 * make and download as many cookbooks as they like in that time. It's still
 * sold as "Gift a Cookbook": gifts are named by what they give, never by plan
 * (the consolidated plan, decision D6). Bought `cookbook` gifts keep giving a
 * cookbook credit forever.
 */
export type GiftKind = "cookbook" | "pro_year" | "studio_2mo";

export const RECIPEPRINTER_GIFT_OFFERING_ID = "gift";
/** The offering gifts are sold from once Studio is live (staging has it). */
export const RECIPEPRINTER_GIFT_2027_OFFERING_ID = "gift_2027";

export const GIFT_PRODUCT_IDS: Record<GiftKind, string> = {
  cookbook: "gift_cookbook",
  pro_year: "gift_pro_year",
  studio_2mo: GIFT_STUDIO_TWO_MONTHS_PRODUCT_ID,
};

/** The offering a gift is sold from. */
export function giftOfferingFor(kind: GiftKind): string {
  return kind === "studio_2mo" ? RECIPEPRINTER_GIFT_2027_OFFERING_ID : RECIPEPRINTER_GIFT_OFFERING_ID;
}

/** What "Gift a Cookbook" sells today: a cookbook credit before Studio, two
    months of Studio after. */
export function cookbookGiftKind(studioLive = STUDIO_LIVE): "cookbook" | "studio_2mo" {
  return studioLive ? "studio_2mo" : "cookbook";
}

/** How a gift's checkout is logged: as a sale of the product it gives, flagged
    `gift`, so a chart of cookbook (or Pro) purchases counts gifts too and
    `gift = true` still picks them out. As "gift_cookbook" it read as a lost
    cookbook sale (2026-12-04). */
export const GIFT_PURCHASE_EVENT = {
  cookbook: { product: "cookbook", gift: true },
  pro_year: { product: "pro", cycle: "annual", gift: true },
  studio_2mo: { product: "studio", gift: true },
} as const satisfies Record<GiftKind, { product: "cookbook" | "pro" | "studio"; cycle?: "annual"; gift: true }>;

/** What a gift is called wherever it's listed ("A cookbook for Sam"): by
    what it gives. Once Studio is on sale a Year is "A year of RecipePrinter"
    (the gift's new name, 2026-12-10), the same twelve months of Pro, and
    Gift a Cookbook is "Two months of cookbooks", as many as they like. A
    cookbook bought before then keeps its own name, and its one book. */
export function giftTitle(kind: GiftKind, studioLive = STUDIO_LIVE): string {
  if (kind === "pro_year") return studioLive ? "A year of RecipePrinter" : "A year of Pro";
  if (kind === "studio_2mo") return "Two months of cookbooks";
  return "A cookbook";
}

/** A gift that makes cookbooks, however it's given. */
export function isCookbookGift(kind: GiftKind): boolean {
  return kind !== "pro_year";
}

/** The everyday product whose price a gift shares. */
export const GIFT_PRICED_AS: Record<GiftKind, PricedProduct> = {
  cookbook: "cookbook",
  pro_year: "pro_annual",
  // Two months of Studio costs what a cookbook costs ($19.99, Studio monthly
  // twice); the dashboard keeps gift_studio_2mo equal to `cookbook`.
  studio_2mo: "cookbook",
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
