import type { PhotoStyle } from "@/lib/project";

// The single "how does this recipe show its photo" vocabulary — the book-wide
// default (Print setup) and the per-recipe override both use these exact three
// options, so there's one list rather than a picker + a separate on/off. Shared
// by the desktop controls, the per-recipe control, and the mobile structure
// sheet.
export const PHOTO_STYLE_OPTIONS: Array<{ id: PhotoStyle; label: string; short: string; hint: string }> = [
  { id: "none", label: "None", short: "None", hint: "No recipe photos" },
  { id: "card", label: "In the recipe page", short: "In page", hint: "A photo in each page’s header" },
  { id: "full", label: "Full page", short: "Full page", hint: "A full-page photo facing each recipe" },
];

/** A cookbook recipe's photo choice: a PhotoStyle, with "In page" split by
    where in the page the photo goes. `card` is beside the title; `above` is
    the same photo across the top of the page (`photoAbove`). */
export type PhotoChoice = PhotoStyle | "above";

/** Where a cookbook's recipe photos go, book-wide and per recipe. A recipe
    card has no facing page and keeps its photo beside the title, so it offers
    PHOTO_STYLE_OPTIONS' None / In card instead. */
export const BOOK_PHOTO_OPTIONS: Array<{ id: PhotoChoice; label: string; short: string; hint: string }> = [
  { id: "none", label: "None", short: "None", hint: "No recipe photos" },
  { id: "card", label: "Next to the title", short: "Next to title", hint: "A photo beside each recipe’s title" },
  { id: "above", label: "Above the recipe", short: "Above recipe", hint: "A wide photo across the top of each page" },
  { id: "full", label: "Full page", short: "Full page", hint: "A full-page photo facing each recipe" },
];

/** The layout half of a choice, and whether its photo goes across the top. */
export function photoChoiceParts(choice: PhotoChoice): { mode: PhotoStyle; above: boolean } {
  return choice === "above" ? { mode: "card", above: true } : { mode: choice, above: false };
}

// Tiny page illustration for each photo style — a blank card, a card with a
// header photo, and a full-page facing photo — so the choice reads at a glance.
export function PhotoStylePreview({ id }: { id: PhotoChoice }) {
  const lines = (
    <>
      <span className="recipe-photo-preview__line" />
      <span className="recipe-photo-preview__line" />
      <span className="recipe-photo-preview__line recipe-photo-preview__line--short" />
    </>
  );
  if (id === "full") {
    return (
      <span className="recipe-photo-preview recipe-photo-preview--spread" aria-hidden>
        <span className="recipe-photo-preview__page recipe-photo-preview__page--photo" />
        <span className="recipe-photo-preview__page">{lines}</span>
      </span>
    );
  }
  return (
    <span className="recipe-photo-preview" aria-hidden>
      <span className="recipe-photo-preview__page">
        {id === "card" && (
          <span className="recipe-photo-preview__headline">
            <span className="recipe-photo-preview__line" />
            <span className="recipe-photo-preview__photo recipe-photo-preview__photo--beside" />
          </span>
        )}
        {id === "above" && <span className="recipe-photo-preview__photo recipe-photo-preview__photo--above" />}
        {lines}
      </span>
    </span>
  );
}
