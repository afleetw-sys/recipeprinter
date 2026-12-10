import type { CSSProperties } from "react";
import type { RecipePrintTemplate } from "@/types/recipe";

/**
 * The cook's art size: one multiplier on a theme's illustration (Garden's
 * hills, Christmas's hats, Halloween's headstone and hand...), applied as
 * `--recipe-art-scale` on the page root, so the deck, the rail, the measurers
 * and what prints all take it. The room each theme keeps clear for its art
 * (the bottom padding, the keep-out corner) is sized off the same art, so it
 * grows and shrinks with it and text never runs into it.
 *
 * Narrower than text: art is drawn to sit in its corner of the card, and past
 * about 15% either way it starts to crowd the text or look lost.
 */
export const ART_SCALES = [0.85, 0.92, 1, 1.08, 1.15] as const;

export type ArtScale = (typeof ART_SCALES)[number];

export const DEFAULT_ART_SCALE: ArtScale = 1;

export const ART_SCALE_LABELS: Record<ArtScale, string> = {
  0.85: "Smallest",
  0.92: "Small",
  1: "Normal",
  1.08: "Large",
  1.15: "Largest",
};

export function normalizeArtScale(value: unknown): ArtScale {
  return (ART_SCALES as readonly unknown[]).includes(value) ? (value as ArtScale) : DEFAULT_ART_SCALE;
}

/**
 * The themes whose art is an illustration in a corner, which can be sized
 * without moving anything else. A frame or an edge strip (Bistro's checker
 * spine, Counter's band, Pantry's lines, Quilt's strip, Supper's frame,
 * Market's band) is the card's border, not art sitting on it, and Poster's
 * unit lays out its whole card.
 */
export const SIZEABLE_ART_THEMES: readonly RecipePrintTemplate[] = [
  "garden",
  "christmas",
  "fall",
  "halloween",
  "winter",
];

export function hasSizeableArt(template: RecipePrintTemplate): boolean {
  return SIZEABLE_ART_THEMES.includes(template);
}

/** Nothing at Normal, so a default card's markup is unchanged. */
export function artScaleVars(scale: ArtScale | undefined): CSSProperties | undefined {
  if (!scale || scale === DEFAULT_ART_SCALE) return undefined;
  return { "--recipe-art-scale": scale } as CSSProperties;
}
