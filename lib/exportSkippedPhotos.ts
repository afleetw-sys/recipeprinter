import type { PrintProject } from "@/types/recipe";

/**
 * A card deck with the photos the renderer could not load taken off their
 * recipes, and the titles of the recipes that lost one.
 *
 * A recipe card imported from a website hotlinks that website's photo. Some
 * sites answer our renderer (a server) with a bot challenge instead of the
 * picture while the cook's own browser sees it fine, so retrying never helps.
 * A card download then has two honest answers: no file, or the cards with that
 * recipe drawn the way any recipe without a photo is drawn. Cards take the
 * second (see `skipUnavailablePhotos`). A cookbook does too for a photo that
 * never left the cook's browser (`cookbookSkippedPhotosMessage`): refusing
 * left a 248-photo book unexportable over five of them (2026-12-17).
 *
 * The photo comes off the recipe before layout, not off the page after it, so
 * the card is measured and laid out as a photo-less card rather than keeping
 * an empty hole where the photo was.
 */
export function withoutUnavailablePhotos(
  project: PrintProject,
  unavailable: ReadonlySet<string>,
): { project: PrintProject; skippedTitles: string[] } {
  const skippedTitles: string[] = [];
  const sections = project.sections.map((section) => ({
    ...section,
    items: section.items.map((item) => {
      const image = item.recipe?.image;
      if (!item.recipe || !image || !unavailable.has(image)) return item;
      skippedTitles.push(item.recipe.title?.trim() || "Untitled recipe");
      return { ...item, recipe: { ...item.recipe, image: undefined } };
    }),
  }));
  return { project: { ...project, sections }, skippedTitles };
}

/** Every distinct photo a card deck draws. */
export function cardPhotoUrls(project: PrintProject): string[] {
  const urls = project.sections.flatMap((section) =>
    section.items.map((item) => item.recipe?.image).filter((image): image is string => Boolean(image)),
  );
  return Array.from(new Set(urls));
}

/** Recipe names a message lists before it says "and N more". */
const NAMED_TITLES = 3;

/**
 * What the cook is told when a download left photos off. Not "check your
 * connection": their connection was fine, the website refused our server, and
 * the one thing that changes the result is replacing the photo.
 */
export function skippedPhotosMessage(titles: readonly string[]): string | null {
  if (titles.length === 0) return null;
  if (titles.length === 1) {
    return `"${titles[0]}" downloaded without its photo because its website wouldn't let us load it. Replace the photo to include it.`;
  }
  const named = titles.slice(0, NAMED_TITLES).join(", ");
  const more = titles.length > NAMED_TITLES ? ` and ${titles.length - NAMED_TITLES} more` : "";
  return `${titles.length} cards downloaded without their photos because their websites wouldn't let us load them: ${named}${more}. Replace those photos to include them.`;
}

/**
 * What the cook is told when a cookbook downloaded without photos that could
 * not leave their browser. Names the recipes, since those are what they would
 * fix; art (a cover, a collage) has no name, so it is only counted.
 */
export function cookbookSkippedPhotosMessage(skipped: { count: number; recipeTitles: readonly string[] } | undefined): string | null {
  if (!skipped || skipped.count === 0) return null;
  const titles = skipped.recipeTitles;
  if (titles.length === 0) {
    return skipped.count === 1
      ? "Your cookbook downloaded without one photo we couldn't load. Add it again to include it."
      : `Your cookbook downloaded without ${skipped.count} photos we couldn't load. Add them again to include them.`;
  }
  if (titles.length === 1 && skipped.count === 1) {
    return `"${titles[0]}" is in your cookbook without its photo because we couldn't load it. Add the photo again to include it.`;
  }
  const named = titles.slice(0, NAMED_TITLES).join(", ");
  const more = titles.length > NAMED_TITLES ? ` and ${titles.length - NAMED_TITLES} more` : "";
  return `Your cookbook downloaded without ${skipped.count} photos we couldn't load, including ${titles.length === 1 ? "the one for" : "those for"} ${named}${more}. Add them again to include them.`;
}
