#!/usr/bin/env node
/**
 * First-load JavaScript budgets, checked after `next build` (roadmap A-8).
 *
 * /print's own chunk went from 58 to 141 kB gzipped between September and
 * December 2026 with nobody deciding it should. These are today's sizes plus a
 * little room for build-to-build noise. Lower a budget when a page gets
 * smaller; raising one is a decision, written down in the commit that does it.
 *
 * Measured the way `next build` reports "First Load JS": the gzipped size of
 * every script the route and the root layout load (app-build-manifest.json).
 *
 *   node scripts/bundle-budget.mjs           # reads .next (or NEXT_DIST_DIR)
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

/**
 * kB, gzipped. Measured 2026-12-07: /print 437, /projects 260, / 217.
 *
 * /print raised 445 -> 450 on 2026-12-09 for the performance release: production
 * already measured 445, and the release adds 2.6 kB on purpose (remembered page
 * splits, one-request reads of big books and lists, unloading far thumbnails),
 * compared chunk by chunk against a production build. Nothing else grew.
 *
 * /projects raised 265 -> 270 on 2026-12-09 for the big-book release (A-5):
 * production measured 262 and the release made it 267. lib/printProjects now
 * carries the split-book save, read and delete (lib/projectContentParts,
 * lib/projectSize), and /projects deletes books, which must remove every part.
 *
 * Raised again with A-7 (Next 15.5, React 19): the framework chunks every page
 * shares went from 88.7 to 104 kB while the pages' own chunks stayed the same
 * size, so every route grows by about the same amount. Measured on the merged
 * build (2026-12-09): /print 457, /projects 275, / 226, /account 266.
 *
 * /print raised 460 -> 480 on 2026-12-09 for the architecture release (R1+R2, A-3): measured 475.
 * The page went from one 9,500-line component to about 60 feature and store modules; names that
 * cross a hook or a pane are object keys the minifier can't shorten (about 17 kB), plus new domain
 * rules (about 5 kB). Load and interactions measured the same as production at 12 to 400 recipes
 * (docs/architecture-report-2026-12.md, "Bundle sizes"). Lower it again if the page shrinks.
 *
 * / raised 230 -> 231 on 2026-12-10 for save recovery (PR 525): production already sat within
 * half a kilobyte of 230 and lib/printProjects, which the home page imports, gained the check
 * that knows this tab's own saves after a reload (about 0.2 kB). Everything that could wait
 * (the stored stamps, the credential refresh) loads only when a save or export runs.
 * / raised 231 -> 232 on 2026-12-10: every import now counts toward the 10 free
 * ones, recipe-app picks included (Amelia), so the queue the homepage loads
 * meters Paprika and CookPilot picks (lib/queue.ts addReadyRecipes, about 1 kB).
 * Nothing else grew.
 *
 * Studio (2026-12-11), measured against a production build of cf3d6f55 on the same machine:
 * /print 480 -> 496, /account 268 -> 279, / 231 -> 237, /projects 277 -> 279. The plan model,
 * Studio's gate and upgrade dialogs, the account page's plan states and the import meter's
 * grace. The first build was /print 672: useAddFlow imported one function from the lazy Recipe
 * apps panel, which put the panel, the CookPilot picker and Firestore in the page's first load
 * (fixed with lib/recipeAppsSource), and the Studio FAQ was a bare top-level call the bundler
 * couldn't drop from pages that import lib/seo for the footer (marked pure). Budgets are those
 * measurements plus 1-2 kB of build noise. /account gets its own line so the default stays 270.
 *
 * Per-recipe import counting, FAQ logging and Studio's badge (2026-12-14, PR 545), measured
 * against a production build of a96e3f25 on the same machine: /print 498.7 -> 499.1,
 * /projects 280.3 -> 280.6, / 237.0 -> 237.3. Production was already at 498.7 on /print, which
 * rounds over 498, so the old line had no noise left. Budgets are those plus 1 kB.
 *
 * /print raised 500 -> 502 on 2026-12-14 for the phone text bar (PR 549): it fits one row on any
 * screen, zoom included, and moves what doesn't fit into a More menu by priority, which is the
 * whole growth (499.1 -> 501.0, measured on a production build of the PR merged with production).
 * The menu itself is about 70 lines, too little to be worth loading on its own. Plus 1 kB.
 *
 * /print raised 502 -> 504 on 2026-12-15: no single PR grew it. Measured with this script's sum on
 * one machine (2026-12-15): 01de938a 503.56, c3c4eef9 (PR 569) 503.58, 8b9730c2 (PR 573) 503.58,
 * 42bc21a4 (PR 568, import events say fileKind/pageCount/parserVersion) 503.79, 990b06ef (PR 566)
 * 503.79. CI's runner measures about 1 kB less, so PR 568's 0.2 kB tipped its rounding from 502 to
 * 503 and every PR after it failed. PRs 570-572 measured 503 on CI too (570 makes /print smaller).
 * /account stays: only local builds show 281.
 *
 * /print 504 -> 506 and /account 280 -> 282 on 2026-12-15 for outcome-led paywalls (PR 586): every
 * upgrade title and body rewritten, download and Add more buttons of their own, and the per-tab
 * count of recipes printed one at a time (lib/soloPrintCount) behind "Print the rest all at once".
 * Production measured 503 on CI; the PR measured /print 505 and /account 281 on CI, about 1.5 kB of
 * copy and the count. A live picture of the cook's recipes was tried and removed (it didn't match
 * the brand), which took about 1 kB back out. Plus 1 kB.
 *
 * /print 506 -> 509 on 2026-12-18: production already measured 508 (0acd132b, after PRs 598-609),
 * so every PR failed. PR 611 (Auto's layout line, Side by side readers) measured the same build
 * plus 0.04 kB, compared against a production build with this script's sum. Plus 1 kB.
 *
 * /print 509 -> 510 on 2026-12-18 for the Add more paywall from Amelia's mockup (PR 610): Pro's
 * list inside its plan option on a phone (PlanPicker details, kept beside the computer's list
 * under the plans), Add more's own Pro lines and Studio's line, and the phone picture's zoom.
 * About 1 kB on top of 611's production. Plus 1 kB.
 *
 * /projects 282 -> 284 on 2026-12-19 for the Studio add-on (PR 608) with the pre-Studio book
 * window (PR 605): Settings and the upgrade dialog on /projects now carry the add-on's offer,
 * eligibility (lib/studioAddon), status line and checkout. Measured 283 with both. Plus 1 kB.
 *
 * /account 282 -> 285 on 2026-12-21 for import packs (PR 662): Settings sells the pack to the Free
 * plan (lib/useImportPackPurchase, its checkout and pending state), the rebuilt Free plan card with
 * free and extra imports side by side, and the pack's thirteen local prices. Measured 284 on CI.
 * Plus 1 kB.
 *
 * /projects 284 -> 286 on 2026-12-21 for section-aware ingredient columns (PR 664): the column
 * splitter (lib/recipeCardLayout splitIntoColumns, which /projects loads with the card) now keeps
 * a recipe's sections together. Production measured 284.36 locally, 0.14 kB under rounding over;
 * this adds 0.24 (284.60, 285 on CI). Plus 1 kB.
 */
const BUDGETS_KB = {
  "/print/page": 510,
  "/projects/page": 286,
  "/page": 238,
  "/account/page": 285,
};
/** Every other route. The largest today is /account at 266. */
const DEFAULT_BUDGET_KB = 270;

const dir = process.env.NEXT_DIST_DIR || ".next";
const manifestPath = join(dir, "app-build-manifest.json");
if (!existsSync(manifestPath)) {
  console.error(`No build to measure: ${manifestPath} is missing. Run \`next build\` first.`);
  process.exit(1);
}
const { pages } = JSON.parse(readFileSync(manifestPath, "utf8"));

const sizes = new Map();
const gzipped = (file) => {
  if (!sizes.has(file)) sizes.set(file, gzipSync(readFileSync(join(dir, file))).length);
  return sizes.get(file);
};
const scripts = (files) => (files ?? []).filter((file) => file.endsWith(".js"));
const layout = scripts(pages["/layout"]);

const problems = [];
const report = [];
for (const [route, files] of Object.entries(pages)) {
  if (!route.endsWith("/page")) continue;
  const all = new Set([...scripts(files), ...layout]);
  const kb = Math.round([...all].reduce((sum, file) => sum + gzipped(file), 0) / 1024);
  const budget = BUDGETS_KB[route] ?? DEFAULT_BUDGET_KB;
  report.push(`${route.replace(/\/page$/, "") || "/"} ${kb} kB (budget ${budget})`);
  if (kb > budget) problems.push(`${route.replace(/\/page$/, "") || "/"} loads ${kb} kB of JavaScript, over its ${budget} kB budget.`);
}

if (problems.length) {
  console.error(`Bundle budget failed:\n- ${problems.join("\n- ")}\nFind what grew (\`ANALYZE\` or the build's route table) before raising a budget.`);
  process.exit(1);
}
console.log(`Bundle budgets passed (${report.length} routes). Largest: ${report.sort((a, b) => parseInt(b.split(" ")[1]) - parseInt(a.split(" ")[1])).slice(0, 3).join("; ")}`);
