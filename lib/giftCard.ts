import { formatGiftCode, GIFT_FROM_MAX, GIFT_TO_MAX, type GiftKind } from "@/lib/giftProduct";
import type { GiftCardFaceContent, Recipe } from "@/types/recipe";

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
}

/** The card's amount line and the words under it. */
export const GIFT_AMOUNT: Record<GiftKind, { amount: string; label: string }> = {
  pro_year: { amount: "One Year", label: "Subscription amount" },
  cookbook: { amount: "One Cookbook", label: "Gift amount" },
};

/* What each gift is, for the /gift page (the card itself stays short). */
export const WHATS_INSIDE: Record<GiftKind, string[]> = {
  cookbook: [
    "1 cookbook, as many recipes as they like",
    "Recipes from any website, photo or handwritten card",
    "Their own cover, chapters and table of contents",
    "Printed at home or at a print shop",
  ],
  pro_year: [
    "12 months of RecipePrinter Pro, starting the day they redeem it",
    "Already have Pro? It adds a year to their plan",
    "Unlimited recipe imports",
    "Every theme, including the seasonal ones",
    "4x6 cards, photos and bigger text",
  ],
};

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
  const svg = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
  return `data:image/svg+xml;base64,${typeof window === "undefined" ? Buffer.from(svg).toString("base64") : btoa(svg)}`;
}
