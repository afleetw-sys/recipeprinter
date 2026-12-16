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
 * (lib/paprikaHtmlImport.ts), so the steps don't make anyone choose. Steps
 * reworded by Amelia 2026-12-15 (Mac or Windows; phone via Settings).
 */
export const PAPRIKA_EXPORT_GROUPS = [
  {
    title: "On Mac or Windows",
    steps: [
      "Open Paprika.",
      "Go to File → Export.",
      "Choose all recipes or a category.",
      "Select Paprika Recipe Format and export.",
    ],
  },
  {
    title: "On iPhone, iPad or Android",
    steps: [
      "Open Paprika.",
      "Go to Settings.",
      "Select Export Recipes.",
      "Choose your recipes and export in Paprika Recipe Format.",
    ],
  },
] as const;

/** The same steps as one sentence, for a how-to step's text. */
export const PAPRIKA_EXPORT_SENTENCE =
  "In Paprika on a Mac or Windows, go to File, then Export. On iPhone, iPad or Android, go to Settings, then Export Recipes. Export in Paprika Recipe Format.";
