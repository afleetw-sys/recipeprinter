/**
 * Which of the monitor's checks a deploy should run, from the files it changed
 * (docs/engineering-roadmap.md, integrity audit release A, row 57).
 *
 * The monitor (afleetw-sys/recipeprinter-monitor) runs every check once a day.
 * After a deploy, only the checks whose area the deploy changed run, and only
 * the ones that exercise RecipePrinter's own code:
 *
 * - `export` renders a fixture book through the production renderer, which
 *   loads the deployed /export page. A change to that page, the render code it
 *   shares with /print, or the export routes is what it can catch. Cost: about
 *   10 s of one renderer instance.
 * - `signin` reaches Firebase's sign-in helper through the site's /__/auth/
 *   proxy, which lives in this repo's Next config. Cost: the monitor account's
 *   "last signed in" time.
 *
 * `import` and `purchase` test CookPilot's parser and RevenueCat's
 * configuration, which a RecipePrinter deploy doesn't change, so they stay on
 * the daily run only.
 */

/** Monitor check -> the paths whose change it exercises. */
export const AREAS = {
  // The export page shares nearly all of /print's rendering (themes, fonts,
  // measuring, pagination live across lib/), so anything but marketing pages,
  // copy and docs counts. Most deploys of 2026-12-14 to 16 were copy and
  // marketing and would skip it.
  export: [
    /^app\/(export|print)\//,
    /^app\/api\/(cookbook-pdf|card-export)\//,
    /^app\/globals\.css$/,
    /^app\/fonts\//,
    /^components\/print\//,
    /^components\/RecipeCard[^/]*\.tsx$/,
    /^lib\/(?!seo|paprikaExportSteps|marketingFacts|analytics|planBenefits|studioUpgradeCopy|proUpgradeCopy)/,
    /^types\//,
    // Theme art is drawn (svg, png, webp); marketing photos are jpg and skip it.
    /^public\/images\/.*\.(svg|png|webp)$/,
    /^monitoring\/export-fixture\.json$/,
    /^package-lock\.json$/,
  ],
  signin: [/^next\.config\.(m?js|ts)$/, /^middleware\.ts$/, /^vercel\.json$/, /^lib\/firebase\//, /^package-lock\.json$/],
};

/** The monitor checks to run for a deploy that changed `paths`, in a fixed
    order. A deploy whose changes can't be listed runs every check here. */
export function checksFor(paths) {
  if (paths === null) return Object.keys(AREAS);
  return Object.keys(AREAS).filter((check) =>
    paths.some((path) => AREAS[check].some((pattern) => pattern.test(path))),
  );
}
