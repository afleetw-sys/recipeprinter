/**
 * A-6: what migrating one saved project out of the pre-split inline form
 * writes. Pure, so it is tested against the app's own split
 * (`splitProject` in lib/printProjects.ts, via lib/legacyMigration.test.ts)
 * and can't drift from it unnoticed.
 *
 * The recipes move to `content/main` exactly as stored (no slimming: the app
 * slims on its next save, as it does for any book). The parent keeps every
 * field it had, including `revision` and `updatedAt`, so an open tab saves on
 * as before instead of meeting a conflict, and gains what the split adds:
 * `contentVersion: 2`, chapter outlines, `recipeCount` and `coverThumbs`.
 */

/** Inline when not marked split and its first section still holds items
    (`isInlineDocument` in lib/printProjects.ts). */
export function isInlineDocument(data) {
  if (data.contentVersion === 2 || data.contentVersion === 3) return false;
  const sections = data.sections;
  if (!Array.isArray(sections) || sections.length === 0) return true;
  return "items" in (sections[0] ?? {});
}

/** Drops `undefined`, which Firestore refuses, at every depth. */
export function stripUndefined(value) {
  if (Array.isArray(value)) return value.map(stripUndefined);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([, entry]) => entry !== undefined)
        .map(([key, entry]) => [key, stripUndefined(entry)]),
    );
  }
  return value;
}

const META_SECTION_FIELDS = [
  "id",
  "title",
  "titleOverride",
  "subtitle",
  "cardPhotoMode",
  "cardPhotoUrl",
  "cardGridImages",
  "cardPhotoPlacement",
  "artPhotoMode",
  "artPhotoUrl",
  "artGridImages",
  "artCaption",
  "intro",
  "showOpener",
  "numberAsChapter",
];

function metaSections(sections) {
  return sections.map((section) => ({
    ...Object.fromEntries(META_SECTION_FIELDS.map((key) => [key, section[key]])),
    itemIds: (section.items ?? []).map((item) => item.id),
  }));
}

function recipeCount(sections) {
  return sections.reduce((count, section) => count + (section.items ?? []).filter((item) => !item.pageKind).length, 0);
}

function coverThumbs(sections) {
  const urls = sections.flatMap((section) => (section.items ?? []).map((item) => item.recipe?.image));
  return Array.from(new Set(urls.filter(Boolean))).slice(0, 4);
}

/**
 * The parent and `content/main` an inline document becomes, or null when it
 * isn't inline (already split, nothing to do).
 */
export function splitInlineDocument(data) {
  if (!isInlineDocument(data)) return null;
  const { sections: rawSections, itemPlacements, stashedCookbook, ...rest } = data;
  const sections = Array.isArray(rawSections) ? rawSections : [];
  return {
    parent: stripUndefined({
      ...rest,
      contentVersion: 2,
      sections: metaSections(sections),
      recipeCount: recipeCount(sections),
      coverThumbs: coverThumbs(sections),
    }),
    content: stripUndefined({ sections, itemPlacements, stashedCookbook }),
  };
}
