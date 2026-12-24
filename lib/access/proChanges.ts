/**
 * Which of a design's settings make it Pro on recipe cards, by name. The lock
 * itself is `cardLooksCustomized` (lib/access/cardJob.ts); this says what
 * tripped it, for the crown beside a setting, the settings panel's banner and
 * the upgrade dialog (Amelia, 2026-12-24: the crown goes by whatever made the
 * design Pro, not on every choice that would). There is something here
 * exactly when that lock is on (proChanges.test.ts).
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import { ART_SCALES, DEFAULT_ART_SCALE } from "@/lib/artScale";
import { DEFAULT_FONT_SCALE, FONT_SCALES, type FontScale } from "@/lib/fontScale";
import { hasNonNormalTextSize, prunePageLooks, recipePageAddress, REPEATED_PART_ADDRESSES } from "@/lib/pageLookRules";
import { DEFAULT_PHOTO_SCALE, PHOTO_SCALES } from "@/lib/photoScale";
import type { ResolvedThemeLook } from "@/lib/themeLooks";
import type { PageLooks } from "@/types/recipe";

export type ProChange =
  | "accent"
  | "bandColor"
  | "utensil"
  | "titleFont"
  | "bodyFont"
  /** Text, photo and art moved together by Scale. */
  | "scale"
  | "textSize"
  | "artSize"
  /** A part's size for every recipe (Sizes, beside Scale). */
  | "partSize"
  /** A part's size on one recipe, from the text bar on its page. */
  | "recipeTextSize"
  | "stacked"
  | "sideBySide"
  | "photoSize";

/** The settings under Customize this theme. */
const THEME_CHANGES: readonly ProChange[] = ["accent", "bandColor", "utensil", "titleFont", "bodyFont"];
/** The settings on Layout. Not `recipeTextSize`: that is set on the recipe's
    own page, where the text bar carries the crown. */
const LAYOUT_CHANGES: readonly ProChange[] = ["scale", "textSize", "artSize", "partSize", "stacked", "sideBySide", "photoSize"];
/** What Scale and the Sizes panel it opens hold. */
const SCALE_CHANGES: readonly ProChange[] = ["scale", "textSize", "artSize", "partSize"];

/** `value` moved `by` steps along `steps`, stopping at either end. */
function stepBy<T extends number>(steps: readonly T[], value: T, by: number): T {
  const at = Math.max(0, steps.indexOf(value));
  return steps[Math.min(steps.length - 1, Math.max(0, at + by))]!;
}

/** The photo and art sizes Scale sets along with the text at `fontScale`. */
export function sizesAtScale(fontScale: FontScale) {
  const fromNormal = FONT_SCALES.indexOf(fontScale) - FONT_SCALES.indexOf(DEFAULT_FONT_SCALE);
  return {
    photoScale: stepBy(PHOTO_SCALES, DEFAULT_PHOTO_SCALE, fromNormal),
    artScale: stepBy(ART_SCALES, DEFAULT_ART_SCALE, fromNormal),
  };
}

/** Every setting that makes this design Pro, in the panel's order. */
export function proChanges({
  look,
  pageLooks,
  recipeIds,
}: {
  look: ResolvedThemeLook;
  pageLooks: PageLooks | undefined;
  recipeIds: readonly string[];
}): ProChange[] {
  const sizedOn = (addresses: readonly string[]) => hasNonNormalTextSize(prunePageLooks(pageLooks, new Set(addresses)));
  const textSized = look.fontScale !== DEFAULT_FONT_SCALE;
  const together = sizesAtScale(look.fontScale);
  // One press of Scale moves all three, so it's one change: Scale's, and not
  // a crown on Photo size too. A theme without art keeps its art at Normal.
  const scaled =
    textSized &&
    look.photoScale === together.photoScale &&
    (look.artScale === together.artScale || look.artScale === DEFAULT_ART_SCALE);
  const changed: Record<ProChange, boolean> = {
    accent: look.accent !== null,
    bandColor: look.posterColor !== null,
    utensil: look.utensil !== null,
    titleFont: look.titleFont !== null,
    bodyFont: look.textFont !== null,
    scale: scaled,
    textSize: textSized && !scaled,
    artSize: look.artScale !== DEFAULT_ART_SCALE && !scaled,
    partSize: sizedOn(REPEATED_PART_ADDRESSES),
    recipeTextSize: sizedOn(recipeIds.map((id) => recipePageAddress(id))),
    stacked: look.stacked,
    sideBySide: look.sideBySide,
    photoSize: look.photoScale !== DEFAULT_PHOTO_SCALE && !scaled,
  };
  return (Object.keys(changed) as ProChange[]).filter((change) => changed[change]);
}

const only = (changes: readonly ProChange[], group: readonly ProChange[]) => changes.filter((change) => group.includes(change));
export const themeProChanges = (changes: readonly ProChange[]) => only(changes, THEME_CHANGES);
export const layoutProChanges = (changes: readonly ProChange[]) => only(changes, LAYOUT_CHANGES);
export const scaleProChanges = (changes: readonly ProChange[]) => only(changes, SCALE_CHANGES);

const LABELS: Record<ProChange, string> = {
  accent: "accent color",
  bandColor: "band color",
  utensil: "utensil",
  titleFont: "title font",
  bodyFont: "body font",
  scale: "scale",
  textSize: "text size",
  artSize: "art size",
  partSize: "text size",
  recipeTextSize: "text size",
  stacked: "layout",
  sideBySide: "layout",
  photoSize: "photo size",
};

/** The changes as a cook would name them, each once. */
export function proChangeLabels(changes: readonly ProChange[]): string[] {
  return [...new Set(changes.map((change) => LABELS[change]))];
}
