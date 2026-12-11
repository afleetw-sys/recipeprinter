import { formatGiftCode, GIFT_FROM_MAX, GIFT_TO_MAX, type GiftKind } from "@/lib/giftProduct";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import type { GiftCardDesignId, GiftCardFaceContent, Recipe } from "@/types/recipe";

/**
 * The gift card: RecipePrinter's own design (components/gift/GiftCardDesign),
 * not a theme. "Gift Card, For <name>", the amount, "From the kitchen of",
 * three steps to redeem and a QR code.
 *
 * Pure data, shared by the /gift page's live preview and by `/api/gift-card`,
 * which prints it through the card renderer as a `Recipe` with a `giftCard`
 * face, so cut lines and PDF/PNG export work unchanged.
 */

export interface GiftCardContent {
  kind: GiftKind;
  /** The 8-character code, unformatted. A sample card (no code yet) passes null. */
  code: string | null;
  toName?: string | null;
  fromName?: string | null;
  design?: GiftCardDesignId | null;
}

/**
 * The card designs a buyer picks from (Amelia, 2026-12-01: more designs, none
 * that look generated). Each is her layout recoloured, with one piece of the
 * recipe themes' own hand-drawn art in a corner the layout leaves free.
 */
export const GIFT_CARD_DESIGNS: { id: GiftCardDesignId; label: string }[] = [
  // Amelia's order (2026-12-01): the default first.
  { id: "classic", label: "Classic" },
  { id: "heirloom", label: "Heirloom" },
  { id: "winter", label: "Winter" },
  { id: "christmas", label: "Christmas" },
];

export function normalizeGiftCardDesign(value: unknown): GiftCardDesignId {
  return GIFT_CARD_DESIGNS.find((design) => design.id === value)?.id ?? "classic";
}

/** The card's amount line and the words under it. */
export const GIFT_AMOUNT: Record<GiftKind, { amount: string; label: string }> = {
  // "Gift" for both (Amelia, 2026-12-01): a gifted year is never a subscription.
  pro_year: { amount: "One Year of Pro", label: "Gift" },
  cookbook: { amount: "One Cookbook", label: "Gift" },
  // Named by what they'll make, and plural: it's as many books as they like
  // for two months, never just one (Amelia, 2026-12-10).
  studio_2mo: { amount: "Two Months of Cookbooks", label: "Gift" },
};

/* When a gifted year starts, for the line under Pro's benefits on /gift.
   Terms, not benefits, so they sit apart from the list (Amelia, 2026-12-01).
   The list itself is PRO_BENEFITS, so it never disagrees with the Pro dialog. */
/* The cookbook's note in the same callout, so the box is there for both gifts. */
export const COOKBOOK_GIFT_NOTE = "They can redeem it whenever they're ready to make their book. Gifts never expire.";
/** Each gift's own terms. "Paid once, nothing renews, no card needed" is said
    once, over both, on /gift (Amelia, 2026-12-10). */
/** With Studio live, one line under both gifts (Amelia, 2026-12-10). */
export const GIFT_TERMS =
  "Their access begins when they redeem their gift. Gift codes never expire, and no payment information is required.";
export const STUDIO_GIFT_NOTE = "Their two months start the day they redeem it, and gifts never expire.";
export const PRO_YEAR_TERMS = STUDIO_LIVE
  ? "Their year starts the day they redeem it. If they already pay for RecipePrinter, it's added to their plan, so their next payment moves later."
  : "Starts the day they redeem it. If they already have Pro, it adds a year to their plan.";

function clip(text: string | null | undefined, max: number): string {
  return (text ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();
}

function siteLabel(origin: string): string {
  return origin.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function giftCardFace(
  content: GiftCardContent,
  origin = "https://recipeprinter.com",
  qr?: string,
): GiftCardFaceContent {
  const to = clip(content.toName, GIFT_TO_MAX);
  const from = clip(content.fromName, GIFT_FROM_MAX);
  const { amount, label } = GIFT_AMOUNT[content.kind];
  return {
    design: normalizeGiftCardDesign(content.design),
    ...(to ? { to } : {}),
    ...(from ? { from } : {}),
    amount,
    amountLabel: label,
    code: content.code ? formatGiftCode(content.code) : "XXXX-XXXX",
    ...(qr ? { qr } : {}),
    url: `${siteLabel(origin)}/redeem`,
  };
}

/** The card as a `Recipe`, for the card renderer (`RecipeCardFace` draws `giftCard`). */
export function giftCardRecipe(content: GiftCardContent, origin = "https://recipeprinter.com", qr?: string): Recipe {
  return {
    title: "Gift Card",
    ingredients: [],
    instructions: [],
    giftCard: giftCardFace(content, origin, qr),
  };
}

/**
 * The gift's link as a QR code, so it scans off the fridge. Vector (SVG), so
 * it prints crisp at any size. No quiet-zone margin: the card's own background
 * is light and leaves room around it.
 */
export async function giftCardQrDataUrl(url: string): Promise<string> {
  const { default: qrcode } = await import("qrcode-generator");
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  // Without the library's white square behind it, so the card's own paper
  // shows through (Amelia, 2026-12-01). Every design's paper is light, so the
  // dark modules still scan.
  const svg = qr
    .createSvgTag({ cellSize: 4, margin: 0, scalable: true })
    .replace(/<rect[^>]*fill="white"[^>]*\/>/, "");
  return `data:image/svg+xml;base64,${typeof window === "undefined" ? Buffer.from(svg).toString("base64") : btoa(svg)}`;
}
