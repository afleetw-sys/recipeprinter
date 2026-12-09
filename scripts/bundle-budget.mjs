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
 * /print raised 445 -> 465 on 2026-12-08 (measured 460), deciding it rather than letting it drift:
 * the page's own code went from one 9,500-line component to about 60 feature and store modules
 * (A-3). Names that cross a hook or a pane are object keys the minifier can't shorten, so the same
 * logic is 54 kB larger minified (16.6 kB gzipped); new domain rules add 4.6 kB. Load and every
 * interaction measured the same as production at 12 to 400 recipes, at full speed and 4x CPU
 * (docs/architecture-report-2026-12.md, "Bundle sizes"). Lower it again if the page shrinks.
 *
 * /projects and / raised with A-7 (Next 15.5, React 19), whose shared framework chunks grew every
 * route 5 to 9 kB: measured /projects 270, / 226.
 */
const BUDGETS_KB = {
  "/print/page": 465,
  "/projects/page": 275,
  "/page": 230,
};
/** Every other route. The largest today is /account at 262. */
const DEFAULT_BUDGET_KB = 266;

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
