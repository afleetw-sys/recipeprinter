import type { CSSProperties } from "react";
import type { RecipePrintTemplate } from "@/types/recipe";

/**
 * The fonts a cook can put on a theme in place of its own: every family some
 * theme already sets its recipes in (app/print/print.css), and no other. Each
 * one is bundled from app/fonts with its licence (OFL, and GUST for Termes,
 * both free to embed in a PDF) and declared in app/layout.tsx on every route,
 * so the PDF renderer has the same faces the screen does.
 *
 * Titles can take any of them. Text (ingredients, steps, notes) only takes the
 * ones made for reading at size with a bold to hand: a display face like
 * Creepster or Anton, or Cormorant's single bold weight, would turn a method
 * into a poster.
 */
export const THEME_FONTS = [
  { id: "playfair", label: "Playfair Display", stack: "var(--font-playfair), Georgia, serif", text: true },
  { id: "manrope", label: "Manrope", stack: "var(--font-manrope), system-ui, sans-serif", text: true },
  { id: "lora", label: "Lora", stack: "var(--font-lora), Georgia, serif", text: true },
  { id: "fraunces", label: "Fraunces", stack: "var(--font-fraunces), Georgia, serif", text: true },
  { id: "termes", label: "TeX Gyre Termes", stack: 'var(--font-termes), "Times New Roman", Times, serif', text: true },
  { id: "courier-prime", label: "Courier Prime", stack: 'var(--font-courier-prime), "Courier New", monospace', text: true },
  { id: "dm-sans", label: "DM Sans", stack: "var(--font-dm-sans), system-ui, sans-serif", text: true },
  { id: "figtree", label: "Figtree", stack: "var(--font-figtree), system-ui, sans-serif", text: true },
  { id: "jost", label: "Jost", stack: "var(--font-jost), system-ui, sans-serif", text: true },
  { id: "nunito", label: "Nunito", stack: "var(--font-nunito), system-ui, sans-serif", text: true },
  { id: "nunito-sans", label: "Nunito Sans", stack: "var(--font-nunito-sans), system-ui, sans-serif", text: true },
  { id: "shantell-sans", label: "Shantell Sans", stack: 'var(--font-shantell-sans), "Comic Sans MS", system-ui, sans-serif', text: true },
  { id: "cormorant", label: "Cormorant Garamond", stack: "var(--font-cormorant), Georgia, serif", text: false },
  { id: "dm-serif-display", label: "DM Serif Display", stack: "var(--font-dm-serif-display), Georgia, serif", text: false },
  { id: "caprasimo", label: "Caprasimo", stack: "var(--font-caprasimo), Georgia, serif", text: false },
  { id: "berkshire-swash", label: "Berkshire Swash", stack: "var(--font-berkshire-swash), Georgia, serif", text: false },
  { id: "anton", label: "Anton", stack: "var(--font-anton), Impact, sans-serif", text: false },
  { id: "creepster", label: "Creepster", stack: "var(--font-creepster), Georgia, serif", text: false },
] as const;

export type ThemeFont = (typeof THEME_FONTS)[number]["id"];

/** Which of a theme's two fonts: its titles' or the rest of its text's. */
export type FontRole = "title" | "text";

const BY_ID = new Map<string, (typeof THEME_FONTS)[number]>(THEME_FONTS.map((font) => [font.id, font]));

export const TITLE_FONTS = THEME_FONTS;
export const TEXT_FONTS = THEME_FONTS.filter((font) => font.text);

export function fontLabel(font: ThemeFont): string {
  return BY_ID.get(font)?.label ?? font;
}

/** For drawing a font's own name in it, in the picker. */
export function fontStyle(font: ThemeFont): CSSProperties {
  return { fontFamily: BY_ID.get(font)?.stack };
}

/**
 * Each theme's own title and text fonts, as print.css sets them, so the
 * picker can name what "the theme's own" is. A theme not listed uses the
 * card's base pair, Playfair Display over Manrope.
 */
const OWN_FONTS: Record<string, { title: ThemeFont; text: ThemeFont }> = {
  bistro: { title: "manrope", text: "manrope" },
  pantry: { title: "manrope", text: "manrope" },
  counter: { title: "manrope", text: "manrope" },
  typewriter: { title: "courier-prime", text: "courier-prime" },
  document: { title: "termes", text: "termes" },
  garden: { title: "cormorant", text: "nunito-sans" },
  quilt: { title: "jost", text: "jost" },
  market: { title: "dm-serif-display", text: "dm-sans" },
  diner: { title: "caprasimo", text: "dm-sans" },
  poster: { title: "anton", text: "dm-sans" },
  christmas: { title: "berkshire-swash", text: "manrope" },
  fall: { title: "fraunces", text: "figtree" },
  winter: { title: "shantell-sans", text: "nunito" },
  halloween: { title: "creepster", text: "lora" },
};

export function ownFonts(template: RecipePrintTemplate): { title: ThemeFont; text: ThemeFont } {
  return OWN_FONTS[template] ?? { title: "playfair", text: "manrope" };
}

export function normalizeTitleFont(value: unknown): ThemeFont | null {
  return typeof value === "string" && BY_ID.has(value) ? (value as ThemeFont) : null;
}

export function normalizeTextFont(value: unknown): ThemeFont | null {
  return typeof value === "string" && BY_ID.get(value)?.text ? (value as ThemeFont) : null;
}

/**
 * The cook's fonts on the page root, as the accent is (lib/themeAccent.ts):
 * print.css hands them to every recipe page, book page and measurer under it,
 * but not to the theme picker's thumbnails, which show each theme as it ships.
 * A choice that matches the theme's own is no change and sets nothing.
 */
export function fontRootProps(
  titleFont: ThemeFont | null | undefined,
  textFont: ThemeFont | null | undefined,
  template: RecipePrintTemplate,
): { className: string; style: CSSProperties | undefined } {
  const own = ownFonts(template);
  const title = titleFont && titleFont !== own.title ? BY_ID.get(titleFont) : undefined;
  const text = textFont && textFont !== own.text ? BY_ID.get(textFont) : undefined;
  if (!title && !text) return { className: "", style: undefined };
  return {
    className: [title && "recipe-title-font-custom", text && "recipe-text-font-custom"].filter(Boolean).join(" "),
    style: {
      ...(title ? { "--recipe-custom-title-font": title.stack } : {}),
      ...(text ? { "--recipe-custom-text-font": text.stack } : {}),
    } as CSSProperties,
  };
}

/** Part of a recipe's measurement key: other fonts are other line breaks. */
export function fontsKey(titleFont: ThemeFont | null | undefined, textFont: ThemeFont | null | undefined): string {
  return `${titleFont ?? ""}/${textFont ?? ""}`;
}
