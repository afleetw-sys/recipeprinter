import { DEFAULT_ART_SCALE, hasSizeableArt, normalizeArtScale, type ArtScale } from "@/lib/artScale";
import { DEFAULT_FONT_SCALE, normalizeFontScale, type FontScale } from "@/lib/fontScale";
import { DEFAULT_PHOTO_SCALE, legacyPhotoScale, normalizePhotoScale, type PhotoScale } from "@/lib/photoScale";
import { hasThemeBackgroundColor, RECIPE_PRINT_TEMPLATE_OPTIONS } from "@/lib/printTemplates";
import {
  normalizeAccent,
  normalizePosterColor,
  normalizeUtensil,
  type AccentColor,
  type SupperUtensil,
} from "@/lib/themeAccent";
import { normalizeTextFont, normalizeTitleFont, ownFonts, type ThemeFont } from "@/lib/themeFonts";
import type { RecipePrintTemplate } from "@/types/recipe";

/**
 * What a cook has customized about one theme: its text size, photo size,
 * accent color, ingredients stacked or not, fonts, and for a theme whose art takes
 * turns by recipe, one piece for every recipe instead (Poster's band color, Supper's utensil).
 * Each theme keeps its own record. Its appearance (colors, fonts, background)
 * stays with it, so switching back to Bistro brings Bistro's back. Its layout
 * (sizes, Auto / Side by side / Stacked) is the book's and follows the cook to
 * the next theme (`carryLayout`, below), so trying themes never costs a cook
 * what they set up in one.
 *
 * Only how a theme LOOKS lives here. What the book holds and how it prints
 * (photos None / In page / Full page, the recipe link, size, cut lines) are
 * the book's, and stay put across a theme switch.
 */
export interface ThemeLook {
  fontScale?: FontScale;
  photoScale?: PhotoScale;
  /** The theme's illustration's size (lib/artScale.ts). */
  artScale?: ArtScale;
  /** Absent: the theme's own accent (lib/themeAccent.ts). */
  accent?: AccentColor;
  /** Poster: one band color for every recipe. Absent: they take turns. */
  posterColor?: number;
  /** Supper: one utensil for every recipe. Absent: they take turns. */
  utensil?: SupperUtensil;
  /** Ingredients above the steps on every recipe. Absent (and no
      `sideBySide`): Auto, side by side whenever the whole recipe fits on the
      front, stacked otherwise. */
  stacked?: true;
  /** Ingredients beside the steps on every recipe, carried on to the next
      page when the recipe doesn't fit on one (Amelia, 2026-12-18). Its own
      key rather than a third value of `stacked`, so a release from before it
      reads a look that has it as Auto instead of misreading it. Never stored
      with `stacked`; if both ever are, Stacked wins. */
  sideBySide?: true;
  /** The theme's full-page background color, on or off, once the cook has
      picked. Absent: the format's default, off on recipe cards and on in a
      cookbook (Amelia, 2026-11-29). See `showsBackground`. */
  background?: boolean;
  /** Another theme's font for titles (lib/themeFonts.ts). Absent: the theme's own. */
  titleFont?: ThemeFont;
  /** Another theme's font for everything else. Absent: the theme's own. */
  textFont?: ThemeFont;
}

export type ThemeLooks = Partial<Record<RecipePrintTemplate, ThemeLook>>;

export interface ResolvedThemeLook {
  fontScale: FontScale;
  photoScale: PhotoScale;
  artScale: ArtScale;
  /** null: the theme's own accent. */
  accent: AccentColor | null;
  /** null: taking turns. */
  posterColor: number | null;
  utensil: SupperUtensil | null;
  /** The recipe layout: Stacked, Side by side, or neither (Auto). Never both. */
  stacked: boolean;
  sideBySide: boolean;
  /** null: the format's default (`showsBackground`). */
  background: boolean | null;
  /** null: the theme's own. */
  titleFont: ThemeFont | null;
  textFont: ThemeFont | null;
}

export const DEFAULT_THEME_LOOK: ResolvedThemeLook = {
  fontScale: DEFAULT_FONT_SCALE,
  photoScale: DEFAULT_PHOTO_SCALE,
  artScale: DEFAULT_ART_SCALE,
  accent: null,
  posterColor: null,
  utensil: null,
  stacked: false,
  sideBySide: false,
  background: null,
  titleFont: null,
  textFont: null,
};

export function lookFor(looks: ThemeLooks, template: RecipePrintTemplate): ResolvedThemeLook {
  const look = looks[template];
  return {
    fontScale: look?.fontScale ?? DEFAULT_FONT_SCALE,
    photoScale: look?.photoScale ?? DEFAULT_PHOTO_SCALE,
    artScale: look?.artScale ?? DEFAULT_ART_SCALE,
    accent: look?.accent ?? null,
    posterColor: look?.posterColor ?? null,
    utensil: look?.utensil ?? null,
    stacked: look?.stacked === true,
    sideBySide: look?.stacked !== true && look?.sideBySide === true,
    background: hasThemeBackgroundColor(template) && typeof look?.background === "boolean" ? look.background : null,
    titleFont: look?.titleFont ?? null,
    textFont: look?.textFont ?? null,
  };
}

/** Whether the page shows the theme's background color: the cook's choice,
    or by default only in a cookbook. Recipe cards print on white unless asked
    (Amelia, 2026-11-29). Always true for a theme that's white anyway. */
export function showsBackground(look: ResolvedThemeLook, template: RecipePrintTemplate, cookbook: boolean): boolean {
  if (!hasThemeBackgroundColor(template)) return true;
  return look.background ?? cookbook;
}

/** Whether this theme differs from how it ships, so Reset has something to
    undo. The background counts here but not for Pro (`isProCustomized`). */
export function isCustomized(look: ResolvedThemeLook): boolean {
  return isProCustomized(look) || look.background !== null;
}

/** The changes that are Pro on a recipe card; this is what the lock reads.
    The background is free either way: white is a card's default, and the
    theme's own color is how the theme was drawn. */
export function isProCustomized(look: ResolvedThemeLook): boolean {
  return (
    look.fontScale !== DEFAULT_FONT_SCALE ||
    look.photoScale !== DEFAULT_PHOTO_SCALE ||
    look.artScale !== DEFAULT_ART_SCALE ||
    look.accent !== null ||
    look.posterColor !== null ||
    look.utensil !== null ||
    look.stacked ||
    look.sideBySide ||
    look.titleFont !== null ||
    look.textFont !== null
  );
}

/** `looks` with this theme's look changed. A theme back at every default is
    dropped, so an untouched theme stores nothing. */
export function withLook(
  looks: ThemeLooks,
  template: RecipePrintTemplate,
  change: Partial<ResolvedThemeLook>,
): ThemeLooks {
  const next = { ...lookFor(looks, template), ...change };
  if (!hasThemeBackgroundColor(template)) next.background = null;
  if (!hasSizeableArt(template)) next.artScale = DEFAULT_ART_SCALE;
  // Picking the theme's own font is going back to it, not a change.
  const own = ownFonts(template);
  if (next.titleFont === own.title) next.titleFont = null;
  if (next.textFont === own.text) next.textFont = null;
  const rest = { ...looks };
  delete rest[template];
  if (!isCustomized(next)) return rest;
  const look: ThemeLook = {};
  if (next.fontScale !== DEFAULT_FONT_SCALE) look.fontScale = next.fontScale;
  if (next.photoScale !== DEFAULT_PHOTO_SCALE) look.photoScale = next.photoScale;
  if (next.artScale !== DEFAULT_ART_SCALE) look.artScale = next.artScale;
  if (next.accent !== null) look.accent = next.accent;
  if (next.posterColor !== null) look.posterColor = next.posterColor;
  if (next.utensil !== null) look.utensil = next.utensil;
  if (next.stacked) look.stacked = true;
  else if (next.sideBySide) look.sideBySide = true;
  if (next.background !== null) look.background = next.background;
  if (next.titleFont !== null) look.titleFont = next.titleFont;
  if (next.textFont !== null) look.textFont = next.textFont;
  return { ...rest, [template]: look };
}

/**
 * Stored looks, read defensively, with a save from before them carried over:
 * one text size for every theme, and a photo that followed it at half the
 * step. That becomes every theme's look, as it was, so a cook who needs the
 * biggest text still has it whichever theme they open or switch to.
 */
export function normalizeThemeLooks(stored: unknown, legacy: { fontScale?: unknown }): ThemeLooks {
  if (stored && typeof stored === "object") {
    let looks: ThemeLooks = {};
    for (const option of RECIPE_PRINT_TEMPLATE_OPTIONS) {
      const raw = (stored as Record<string, unknown>)[option.id];
      if (!raw || typeof raw !== "object") continue;
      const { fontScale, photoScale, artScale, accent, posterColor, utensil, stacked, sideBySide, background, titleFont, textFont } = raw as Record<string, unknown>;
      looks = withLook(looks, option.id, {
        fontScale: normalizeFontScale(fontScale),
        photoScale: normalizePhotoScale(photoScale),
        artScale: normalizeArtScale(artScale),
        accent: normalizeAccent(accent, option.id),
        posterColor: option.id === "poster" ? normalizePosterColor(posterColor) : null,
        utensil: option.id === "supper" ? normalizeUtensil(utensil) : null,
        stacked: stacked === true,
        sideBySide: stacked !== true && sideBySide === true,
        background: typeof background === "boolean" ? background : null,
        titleFont: normalizeTitleFont(titleFont),
        textFont: normalizeTextFont(textFont),
      });
    }
    return looks;
  }
  const fontScale = normalizeFontScale(legacy.fontScale);
  if (fontScale === DEFAULT_FONT_SCALE) return {};
  const look = { fontScale, photoScale: legacyPhotoScale(fontScale) };
  return RECIPE_PRINT_TEMPLATE_OPTIONS.reduce<ThemeLooks>((looks, option) => withLook(looks, option.id, look), {});
}

/**
 * Recipe design (2026-12-21): a theme's look is two kinds of choice.
 *
 * - **Appearance** is the theme's own: its accent, Poster's band, Supper's
 *   utensil, the background color and the fonts. Each theme keeps its own, so
 *   switching away and back brings them back.
 * - **Layout** is how the cook has formatted the recipes: the sizes (text,
 *   photo, art) and Auto / Side by side / Stacked. It is the book's. A theme
 *   switch carries it to the new theme (`carryLayout`), so trying a theme
 *   never undoes how the recipes were set out.
 *
 * Both still live in the same per-theme record (`ThemeLooks`), in the same
 * keys and shapes as before: a carried layout is written into the new theme's
 * look at the moment of the switch. Nothing stored changes shape, every
 * renderer keeps reading `lookFor`, and a release from before this reads the
 * book exactly as it looks now.
 */
export const LAYOUT_LOOK_KEYS = ["fontScale", "photoScale", "artScale", "stacked", "sideBySide"] as const;
export const APPEARANCE_LOOK_KEYS = ["accent", "posterColor", "utensil", "background", "titleFont", "textFont"] as const;

export type LookLayout = Pick<ResolvedThemeLook, (typeof LAYOUT_LOOK_KEYS)[number]>;
export type LookAppearance = Pick<ResolvedThemeLook, (typeof APPEARANCE_LOOK_KEYS)[number]>;

export function layoutOfLook(look: ResolvedThemeLook): LookLayout {
  return {
    fontScale: look.fontScale,
    photoScale: look.photoScale,
    artScale: look.artScale,
    stacked: look.stacked,
    sideBySide: look.sideBySide,
  };
}

const DEFAULT_LAYOUT: LookLayout = layoutOfLook(DEFAULT_THEME_LOOK);
const DEFAULT_APPEARANCE: LookAppearance = {
  accent: null,
  posterColor: null,
  utensil: null,
  background: null,
  titleFont: null,
  textFont: null,
};

/**
 * `looks` after switching from one theme to another: the new theme keeps its
 * own appearance and takes the layout the cook had. The old theme keeps
 * everything it had. Art size only travels between themes that have art to
 * size; from a theme without, the new theme keeps its own.
 */
export function carryLayout(looks: ThemeLooks, from: RecipePrintTemplate, to: RecipePrintTemplate): ThemeLooks {
  if (from === to) return looks;
  const layout = layoutOfLook(lookFor(looks, from));
  if (!hasSizeableArt(from)) layout.artScale = lookFor(looks, to).artScale;
  return withLook(looks, to, layout);
}

/** This theme's layout back to how the theme ships; its appearance stays. */
export function withoutLayout(looks: ThemeLooks, template: RecipePrintTemplate): ThemeLooks {
  return withLook(looks, template, DEFAULT_LAYOUT);
}

/** This theme's appearance back to how the theme ships; the layout stays. */
export function withoutAppearance(looks: ThemeLooks, template: RecipePrintTemplate): ThemeLooks {
  return withLook(looks, template, DEFAULT_APPEARANCE);
}

/** Whether the layout differs from the default, so Reset layout has something to undo. */
export function isLayoutCustomized(look: ResolvedThemeLook): boolean {
  return LAYOUT_LOOK_KEYS.some((key) => look[key] !== DEFAULT_LAYOUT[key]);
}

/** Whether the theme's appearance differs from how it ships. */
export function isAppearanceCustomized(look: ResolvedThemeLook): boolean {
  return APPEARANCE_LOOK_KEYS.some((key) => look[key] !== DEFAULT_APPEARANCE[key]);
}
