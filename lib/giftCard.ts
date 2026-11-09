import { formatGiftCode, GIFT_FROM_MAX, GIFT_MESSAGE_MAX, giftUrl, type GiftKind } from "@/lib/giftProduct";
import type { Recipe, RecipePrintTemplate } from "@/types/recipe";

/**
 * The gift card is a recipe card.
 *
 * Not a voucher with a ribbon on it: the gift is written out as a recipe
 * (what's inside, how to open it, a note from the giver) and drawn by the same
 * card renderer and themes as every other card, so what the recipient holds is
 * a sample of the thing they've been given. Pure data, used by the /gift page's
 * preview (`TemplateThumbnail`) and by `/api/gift-card`, which renders the
 * printable PDF and the PNG from this and nothing the browser sends but the
 * fields below.
 */

/** Themes a gift card can wear. Christmas only in its season (`giftCardThemes`). */
export const GIFT_CARD_THEMES = ["christmas", "heirloom", "typewriter", "bistro", "garden"] as const satisfies readonly RecipePrintTemplate[];
export type GiftCardTheme = (typeof GIFT_CARD_THEMES)[number];

const CHRISTMAS_WINDOW = { from: "11-01", to: "12-31" };

function inChristmasWindow(now: Date): boolean {
  const md = `${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  return md >= CHRISTMAS_WINDOW.from && md <= CHRISTMAS_WINDOW.to;
}

/** The themes offered right now, the default first. */
export function giftCardThemes(now = new Date()): GiftCardTheme[] {
  return inChristmasWindow(now) ? [...GIFT_CARD_THEMES] : GIFT_CARD_THEMES.filter((theme) => theme !== "christmas");
}

export function isGiftCardTheme(value: unknown): value is GiftCardTheme {
  return typeof value === "string" && (GIFT_CARD_THEMES as readonly string[]).includes(value);
}

export interface GiftCardContent {
  kind: GiftKind;
  /** The 8-character code, unformatted. A sample card (no code yet) passes null. */
  code: string | null;
  fromName?: string | null;
  message?: string | null;
}

const WHATS_INSIDE: Record<GiftKind, string[]> = {
  cookbook: [
    "1 cookbook, as many recipes as you like",
    "Recipes from any website, photo or handwritten card",
    "Your own cover, chapters and table of contents",
    "Printed at home or at a print shop",
  ],
  pro_year: [
    "12 months of RecipePrinter Pro",
    "Unlimited recipe imports",
    "Every theme, including the seasonal ones",
    "4x6 cards, photos and bigger text",
  ],
};

const TITLE: Record<GiftKind, string> = {
  cookbook: "A cookbook of your own",
  pro_year: "A year of RecipePrinter Pro",
};

const LAST_STEP: Record<GiftKind, string> = {
  cookbook: "Add your recipes and print your book.",
  pro_year: "Print your recipes, any way you like.",
};

function clip(text: string | null | undefined, max: number): string {
  return (text ?? "").replace(/\s+/g, " ").trim().slice(0, max).trim();
}

/** The card's words. The code goes in step 2, where a recipe's measurements would. */
export function giftCardRecipe(content: GiftCardContent, origin = "https://recipeprinter.com"): Recipe {
  const fromName = clip(content.fromName, GIFT_FROM_MAX);
  const message = clip(content.message, GIFT_MESSAGE_MAX);
  const code = content.code ? formatGiftCode(content.code) : "XXXX-XXXX";
  const host = origin.replace(/^https?:\/\//, "");
  // A plain card draws no note, so the giver's words are their own titled
  // group under the steps: "From Aunt Rosie", then the message.
  const noteTitle = fromName ? `From ${fromName}` : "A note for you";
  return {
    title: TITLE[content.kind],
    ingredientsHeading: "What's inside",
    stepsHeading: "How to open it",
    ingredients: WHATS_INSIDE[content.kind].map((name) => ({ name })),
    instructions: [
      { step: 1, text: `Go to ${host}/gift` },
      { step: 2, text: `Enter your code: ${code}` },
      { step: 3, text: LAST_STEP[content.kind] },
      ...(message ? [{ step: 4, text: message, section: noteTitle }] : []),
    ],
    ...(content.code ? { sourceUrl: giftUrl(content.code, origin) } : {}),
  };
}

/**
 * The gift's link as a QR code, in the card's photo slot, so it scans off the
 * fridge. Vector (SVG), so it prints crisp at any size; black on white, which
 * every phone camera reads.
 */
export async function giftCardQrDataUrl(url: string): Promise<string> {
  const { default: qrcode } = await import("qrcode-generator");
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 4, margin: 4, scalable: true });
  return `data:image/svg+xml;base64,${typeof window === "undefined" ? Buffer.from(svg).toString("base64") : btoa(svg)}`;
}
