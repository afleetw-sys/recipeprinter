/**
 * How to get the export out of Paprika: one set of steps, shared by the app's
 * own "How to export" help (components/import/RecipeAppsPanel.tsx) and the two
 * Paprika landing pages, so the three can never drift apart again.
 *
 * The file is the same whichever Paprika version made it, so nothing here (or
 * in the copy that uses it) names a version.
 *
 * TODO(paprika-export): Amelia is confirming the exact menu names on iPhone
 * and Mac. Until then these are the in-app help's steps, worded for any
 * device ("open", "choose" rather than "tap" or "click").
 */
export const PAPRIKA_EXPORT_STEPS = [
  "Open the Paprika app.",
  "Open the menu in the top left.",
  "Go to Settings.",
  "Choose Export Recipes, then Export.",
] as const;

/** The same steps as one sentence, for an answer block's first line. */
export const PAPRIKA_EXPORT_SENTENCE =
  "In Paprika, open the menu in the top left, go to Settings, and choose Export Recipes, then Export.";
