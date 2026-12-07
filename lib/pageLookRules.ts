import { clampImageZoom } from "@/lib/imageZoom";
import type { ElementStyle as StoredElementStyle, PageLook, PageLooks } from "@/types/recipe";

/**
 * The rules of a page look (lib/pageLooks.tsx) that hold anywhere: what a
 * stored look may contain, which pages still count, and whether any text is
 * sized. Kept out of that client module so a route can apply them too:
 * `/api/card-export` locks a card's own text size the way the print page does.
 * lib/pageLooks.tsx re-exports all of it; import from there in the app.
 */

/**
 * How far an element's own text size can go, as a multiple of its theme's
 * Normal size. Any value between, not only the book's five steps: the cook
 * picks a printed size in points. Recipe pages fit whatever comes (they move
 * and shrink their lines); on a book's own pages, words that run past their
 * box are cut off at it.
 */
export const MIN_TEXT_SIZE = 0.5;
export const MAX_TEXT_SIZE = 2;

/** An element's style as the app draws it. */
export interface ElementStyle extends StoredElementStyle {
  /** A multiple of the theme's Normal size for this element, replacing the
      book's Text size for it. */
  textSize?: number;
}

/** Element name -> its style, for one page. */
export type PageElementStyles = Record<string, ElementStyle>;

/** The elements of a recipe page. The pagination budget reads these. */
export type RecipeElement = "title" | "notes" | "facts" | "source" | "ingredients" | "steps";

/** A stored size the app can draw, or undefined: kept inside the range and
    to three places, so a hand-edited document can't put 40x on a page. */
export function cleanTextSize(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  const clamped = Math.min(MAX_TEXT_SIZE, Math.max(MIN_TEXT_SIZE, value));
  return Math.round(clamped * 1000) / 1000;
}

/** A stored focal point the app can draw: a whole percent from 0 to 100. */
function cleanFocus(value: unknown): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return undefined;
  return Math.round(Math.min(100, Math.max(0, value)));
}

function cleanStyle(value: unknown): ElementStyle | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const style: ElementStyle = {};
  const textSize = cleanTextSize(raw.textSize);
  if (textSize !== undefined) style.textSize = textSize;
  const focusX = cleanFocus(raw.focusX);
  const focusY = cleanFocus(raw.focusY);
  if (focusX !== undefined && focusY !== undefined) {
    style.focusX = focusX;
    style.focusY = focusY;
    if (typeof raw.focusFor === "string" && raw.focusFor) style.focusFor = raw.focusFor;
  }
  if (typeof raw.zoom === "number" && Number.isFinite(raw.zoom) && raw.zoom > 1) {
    style.zoom = Math.round(clampImageZoom(raw.zoom) * 100) / 100;
    if (style.focusFor === undefined && typeof raw.focusFor === "string" && raw.focusFor) style.focusFor = raw.focusFor;
  }
  return Object.keys(style).length > 0 ? style : undefined;
}

/**
 * Every recipe page's parts at once: the sizes set in Customize theme ("Each
 * part"), which apply to that part in every recipe. Not a page of its own; a
 * recipe page reads it under its own sizes (`pageElements`), so the order is
 * the book's Text size, then these, then the page's own size for that page.
 */
export const RECIPES_ADDRESS = "recipes";

/** Every chapter opener's parts at once, the same way: Customize theme's
    chapter rows (title, subtitle, description, and the facing page's photo
    caption), under each chapter page's own sizes. */
export const CHAPTERS_ADDRESS = "chapters";

/** Every page's footer at once: the page number ("folio") and the chapter
    name beside it ("runhead"), drawn by ScaledPage outside any face. Their
    Default is the size each theme prints them at, which Text size never moved. */
export const PAGE_FOOT_ADDRESS = "pageFoot";

/** How big the footer's words can go. Each theme keeps a fixed strip under the
    recipe for them and they grow upward into it; past this they would reach
    the recipe's last line on the tightest theme (measured in print.css). */
export const MAX_PAGE_FOOT_SIZE = 1.5;

/** Where Customize theme's sizes for the parts that repeat are kept: no page
    of their own, so never pruned with the pages, and reset together. */
export const REPEATED_PART_ADDRESSES = [RECIPES_ADDRESS, CHAPTERS_ADDRESS, PAGE_FOOT_ADDRESS] as const;

export function cleanLook(value: unknown): PageLook | undefined {
  if (!value || typeof value !== "object") return undefined;
  const raw = value as Record<string, unknown>;
  const look: PageLook = {};
  if (raw.elements && typeof raw.elements === "object") {
    const elements: PageElementStyles = {};
    for (const [name, style] of Object.entries(raw.elements as Record<string, unknown>)) {
      const cleaned = cleanStyle(style);
      if (cleaned) elements[name] = cleaned;
    }
    if (Object.keys(elements).length > 0) look.elements = elements;
  }
  return Object.keys(look).length > 0 ? look : undefined;
}

/** Keeps only what the app can draw: an old or hand-edited document can't put
    a size outside the range on a page. Empty looks and empty styles are dropped. */
export function normalizePageLooks(value: unknown): PageLooks | undefined {
  if (!value || typeof value !== "object") return undefined;
  const out: PageLooks = {};
  for (const [page, look] of Object.entries(value as Record<string, unknown>)) {
    const cleaned = cleanLook(look);
    if (cleaned) out[page] = cleaned;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

/** Drops the pages that are no longer in the project (a deleted recipe, a
    removed chapter). `livePages` holds every address a page could have now. */
export function prunePageLooks(looks: PageLooks | undefined, livePages: ReadonlySet<string>): PageLooks | undefined {
  if (!looks) return undefined;
  const next: PageLooks = {};
  for (const [page, look] of Object.entries(looks)) {
    if (livePages.has(page)) next[page] = look;
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

/** Whether any element anywhere is at a text size other than Normal: on
    recipe cards that is Pro, like the book-wide size. */
export function hasNonNormalTextSize(looks: PageLooks | undefined): boolean {
  return Object.values(looks ?? {}).some((look) =>
    Object.values(look.elements ?? {}).some((style) => style.textSize !== undefined && style.textSize !== 1),
  );
}

export function recipePageAddress(recipeId: string): string {
  return `recipe:${recipeId}`;
}
