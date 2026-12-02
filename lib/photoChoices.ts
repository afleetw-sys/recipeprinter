import type { CoverConfig, RecipePagePlacement, SectionMeta, SlotPhotoMode } from "@/types/recipe";
import type { PhotoStyle } from "@/lib/project";

/**
 * What choosing a photo layout does to each kind of page's stored photos.
 * One place, so every page's photo control behaves the same way.
 *
 * The rule for all of them: a layout only decides what the page SHOWS. None
 * hides the photo and keeps it, and every other choice keeps the photos the
 * page isn't using right now, so choosing a layout again brings back exactly
 * what was there, crop and all (Amelia, 2026-11-29). Taking a photo out is a
 * different act, done on the photo itself: unticking it in a collage, or
 * picking another one.
 */

type SlotKeys<P extends "card" | "art"> = {
  mode: `${P}PhotoMode`;
  url: `${P}PhotoUrl`;
  grid: `${P}GridImages`;
};

const SLOT_KEYS = {
  card: { mode: "cardPhotoMode", url: "cardPhotoUrl", grid: "cardGridImages" },
  art: { mode: "artPhotoMode", url: "artPhotoUrl", grid: "artGridImages" },
} as const satisfies { card: SlotKeys<"card">; art: SlotKeys<"art"> };

/** A chapter's opener photo (`card`) or its facing photo page (`art`) set to
    a mode. The mode decides which of the slot's photos shows: the one photo,
    or the collage. Both are kept whichever it is. */
export function sectionWithSlotPhoto<S extends SectionMeta>(
  section: S,
  slot: "card" | "art",
  mode: SlotPhotoMode,
  opts?: { photoUrl?: string; gridImages?: string[] },
): S {
  const keys = SLOT_KEYS[slot];
  if (mode === "none") return { ...section, [keys.mode]: "none" };
  if (mode === "grid") {
    return {
      ...section,
      [keys.mode]: "grid",
      [keys.grid]: (opts?.gridImages ?? section[keys.grid] ?? []).filter(Boolean),
    };
  }
  return {
    ...section,
    [keys.mode]: "photo",
    [keys.url]: opts?.photoUrl !== undefined ? opts.photoUrl || undefined : section[keys.url],
  };
}

/** A recipe's placement with its photo layout set. Only the layout half is
    rewritten: the photo, the photos it wore before, its full-page photo and
    that photo's crop and zoom all stay. `heroImageUrl` replaces the
    full-page photo when given. */
export function placementWithPhotoMode(
  placement: RecipePagePlacement | undefined,
  mode: PhotoStyle,
  heroImageUrl?: string,
): RecipePagePlacement {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { pageLayout, showPhoto, ...kept } = placement ?? {};
  if (heroImageUrl) kept.heroImageUrl = heroImageUrl;
  if (mode === "full") return { pageLayout: "image-spread", ...kept };
  return { pageLayout: "full", showPhoto: mode === "card", ...kept };
}

/** The fields a cover, the dedication, and a book page of the cook's own
    share for their photo. */
type CoverPhotoFields = Pick<CoverConfig, "imageUrl" | "gridImages" | "layout" | "pageType">;

/** A cover-like page with its photo hidden (`none`, the page's "Just
    text") or shown again ("Text on a photo"). Either way it is a page of
    words again, not the cook's own image. */
export function coverWithPhotoLayout<T extends CoverPhotoFields>(cover: T, layout: "none" | "shown"): T {
  if (layout === "none") return { ...cover, pageType: undefined, layout: "typographic" };
  return { ...cover, pageType: undefined, layout: cover.gridImages?.length ? "collage" : "photo" };
}

/** Whether a cover-like page shows its photo. */
export function coverShowsPhoto(cover: CoverPhotoFields): boolean {
  if (cover.pageType) return false;
  const layout = cover.layout ?? (cover.gridImages?.length ? "collage" : cover.imageUrl ? "photo" : "typographic");
  return layout !== "typographic";
}
