/**
 * How to get the export out of Paprika: one set of steps, shared by the app's
 * own "How to export" help (components/import/RecipeAppsPanel.tsx) and the two
 * Paprika landing pages, so the three can never drift apart again.
 *
 * The file is the same whichever Paprika version made it, so nothing here (or
 * in the copy that uses it) names a version.
 *
 * Split by device because the menus differ: the Mac app exports from the menu
 * bar (File > Export…, confirmed by Amelia 2026-12-08 and in Paprika 4's own
 * menu), and offers the .paprikarecipes file or HTML. RecipePrinter opens both
 * (lib/paprikaHtmlImport.ts), so the steps don't make anyone choose. The
 * phone and tablet steps are still the in-app help's original wording;
 * TODO(paprika-export): Amelia to confirm them on iPhone.
 */
export const PAPRIKA_EXPORT_GROUPS = [
  {
    title: "On a Mac",
    steps: [
      "Open the Paprika app.",
      "In the menu bar, choose File, then Export.",
      "Pick either format, then save what it makes.",
    ],
  },
  {
    title: "On iPhone, iPad or Android",
    steps: [
      "Open the Paprika app.",
      "Open the menu in the top left.",
      "Go to Settings.",
      "Choose Export Recipes, then Export.",
    ],
  },
] as const;

/** The same steps as one sentence, for a how-to step's text. */
export const PAPRIKA_EXPORT_SENTENCE =
  "In Paprika on a Mac, choose File, then Export. On a phone or tablet, open the menu in the top left, go to Settings, and choose Export Recipes, then Export.";
