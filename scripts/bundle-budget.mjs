#!/usr/bin/env node
/**
 * First-load JavaScript check, run after `next build` (roadmap A-8).
 *
 * /print's own chunk went from 58 to 141 kB gzipped between September and December 2026 with
 * nobody deciding it should, which is why this exists. Measured the way `next build` reports
 * "First Load JS": the gzipped size of every script a route and the root layout load
 * (app-build-manifest.json). Rules in scripts/bundle-budget-rules.mjs:
 *
 *  - A pull request may add at most JUMP_KB to any page, compared with production's last build.
 *    CI gets production's sizes from the "Bundle baseline" workflow, which runs on every merge to
 *    production (.github/workflows/bundle-baseline.yml). Every page's change shows in the CI
 *    summary either way.
 *  - No page goes over its ceiling. Ceilings are production's size plus about 25 kB, a backstop
 *    you move deliberately, not something each change trims.
 *
 * Until 2026-12-21 this was one hard budget per page, reset to the measured size plus 1 kB at
 * each raise. Rounding left as little as 0.14 kB, so ordinary fixes tripped it: 21 edits in 14
 * days, nearly all raises, each one costing a CI run and two local builds (PR 664). The history
 * of those raises is in this file's git log.
 *
 * When a jump is really needed (a feature that has to be there on first load), first check it is
 * not a dialog or on-demand UI, which loads with `next/dynamic` (release F). Then add the branch
 * to ALLOWED_JUMPS with the reason, and delete the entry once that PR has merged.
 *
 *   node scripts/bundle-budget.mjs                      # ceilings only (local; no production sizes)
 *   node scripts/bundle-budget.mjs --baseline <file>    # also the jump rule (CI)
 *   node scripts/bundle-budget.mjs --write <file>       # save this build's sizes (baseline workflow)
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { checkBundle, routeSizes } from "./bundle-budget-rules.mjs";

/** The most one pull request may add to one page, in gzipped kB. About one eager dialog. */
const JUMP_KB = 3;

/** Production on 2026-12-21 (/print 508.5, /projects 284.6, /account 284.1, / 237.6) plus about 25. */
const CEILINGS_KB = {
  "/print/page": 535,
  "/projects/page": 310,
  "/account/page": 310,
  "/page": 263,
};
/** Every other page. The largest of them on 2026-12-21 was /gift at 235.2. */
const DEFAULT_CEILING_KB = 260;

/** Branch -> why it may add more than JUMP_KB. Delete an entry once its PR merges. */
const ALLOWED_JUMPS = {
  // PR 680: the Recipe design panel (Basics and Layout tabs, theme
  // customizing, Layout's Scale, tiles and Photos) is the /print sidebar on
  // load, not on-demand UI: +3.8 kB on /print. Every other page +0.7 to 1.0
  // after the book's words moved to lib/bookWords.ts.
  "claude/recipe-design-panel": "Recipe design panel, the /print sidebar shown on load",
};

const args = process.argv.slice(2);
const argValue = (flag) => {
  const at = args.indexOf(flag);
  return at >= 0 ? args[at + 1] : undefined;
};

const dir = process.env.NEXT_DIST_DIR || ".next";
const manifestPath = join(dir, "app-build-manifest.json");
if (!existsSync(manifestPath)) {
  console.error(`No build to measure: ${manifestPath} is missing. Run \`next build\` first.`);
  process.exit(1);
}
const { pages } = JSON.parse(readFileSync(manifestPath, "utf8"));
const sizes = routeSizes(pages, (file) => gzipSync(readFileSync(join(dir, file))).length);

const writeTo = argValue("--write");
if (writeTo) {
  writeFileSync(writeTo, `${JSON.stringify({ commit: process.env.GITHUB_SHA ?? null, sizes }, null, 2)}\n`);
  console.log(`Saved ${Object.keys(sizes).length} page sizes to ${writeTo}.`);
}

const baselinePath = argValue("--baseline");
let baseline = null;
let baselineCommit = null;
if (baselinePath && existsSync(baselinePath)) {
  const saved = JSON.parse(readFileSync(baselinePath, "utf8"));
  baseline = saved.sizes;
  baselineCommit = saved.commit;
}

const result = checkBundle({
  sizes,
  baseline,
  ceilings: CEILINGS_KB,
  defaultCeiling: DEFAULT_CEILING_KB,
  jumpKb: JUMP_KB,
  allowedJumps: ALLOWED_JUMPS,
  branch: process.env.GITHUB_HEAD_REF,
});

const name = (route) => route.replace(/\/page$/, "") || "/";
const kb = (n) => n.toFixed(2);
const signed = (n) => (n === null ? "new" : `${n >= 0 ? "+" : ""}${kb(n)}`);
const compared = baseline
  ? `Compared with production's build${baselineCommit ? ` at ${baselineCommit.slice(0, 8)}` : ""}.`
  : baselinePath
    ? "Production's sizes were not available, so only the ceilings were checked."
    : "No production sizes given (local run), so only the ceilings were checked.";

if (process.env.GITHUB_STEP_SUMMARY) {
  const changed = result.rows.filter((row) => row.delta === null || Math.abs(row.delta) >= 0.01);
  const table = [
    "| Page | kB | Change | Ceiling |",
    "| --- | ---: | ---: | ---: |",
    ...(changed.length ? changed : result.rows.slice(0, 4)).map(
      (row) => `| ${name(row.route)} | ${kb(row.kb)} | ${signed(row.delta)} | ${row.ceiling} |`,
    ),
  ];
  appendFileSync(
    process.env.GITHUB_STEP_SUMMARY,
    `### First-load JavaScript\n\n${compared} A page may grow by ${JUMP_KB} kB per pull request.\n\n${table.join("\n")}\n`,
  );
}

const growth = result.rows
  .filter((row) => row.delta !== null && Math.abs(row.delta) >= 0.01)
  .map((row) => `${name(row.route)} ${signed(row.delta)}`);
console.log(compared);
if (growth.length) console.log(`Changes: ${growth.join("; ")}`);
if (result.jumpAllowed) console.log(`Jumps allowed on this branch: ${ALLOWED_JUMPS[process.env.GITHUB_HEAD_REF]}`);

if (result.failures.length) {
  const lines = result.failures.map((f) =>
    f.kind === "jump"
      ? `${name(f.route)} grows by ${kb(f.delta)} kB (${kb(f.baseKb)} -> ${kb(f.kb)}), more than the ${JUMP_KB} kB one pull request may add.`
      : `${name(f.route)} loads ${kb(f.kb)} kB, over its ${f.ceiling} kB ceiling.`,
  );
  console.error(
    `Bundle check failed:\n- ${lines.join("\n- ")}\n` +
      "Find what grew (the build's route table, or its chunks in .next/static). A dialog or other on-demand UI " +
      "loads with `next/dynamic`. If it truly belongs in first load, see ALLOWED_JUMPS in scripts/bundle-budget.mjs.",
  );
  process.exit(1);
}
const top = result.rows.slice(0, 3).map((row) => `${name(row.route)} ${kb(row.kb)} kB (ceiling ${row.ceiling})`);
console.log(`Bundle check passed (${result.rows.length} pages). Largest: ${top.join("; ")}`);
