#!/usr/bin/env node
/**
 * Before/after tables from e2e/perf.spec.ts runs, with the test of whether a
 * difference is real (docs/architecture-report-2026-12.md, "Method").
 *
 *   node scripts/perf-report.mjs runs.jsonl <baseline> <candidate> [--fields a,b] [--markdown]
 *
 * For every book size, CPU throttle, scenario and measure: each build's
 * median, its run-to-run spread ((max - min) / median), the change in medians
 * and a verdict:
 *   - "better" / "worse": every run of one build beat every run of the other
 *     (the ranges don't overlap). With 4 runs each that is a Mann-Whitney U of
 *     0, two-sided p = 2/70 ≈ 0.03; it is the only verdict this test can give
 *     at 4 runs, and 4 is the fewest at which it can be given at all (3 vs 3
 *     gives at best p = 0.10).
 *   - "same": the ranges overlap. Reported as within variation, whatever the
 *     medians say.
 * Lower is better for every measure here.
 */
import { readFileSync } from "node:fs";

const args = process.argv.slice(2);
const [file, base, next] = args;
if (!file || !base || !next) {
  console.error("usage: node scripts/perf-report.mjs <runs.jsonl> <baseline label> <candidate label> [--fields a,b]");
  process.exit(1);
}
const fieldsArg = args.indexOf("--fields");
const FIELDS = fieldsArg > -1
  ? args[fieldsArg + 1].split(",")
  : ["usableMs", "settleWallMs", "worstInteractionMs", "medianInteractionMs", "commits", "componentsRendered", "longTaskMs", "ScriptDuration", "RecalcStyleDuration", "LayoutDuration", "heapMB", "domNodes"];

const rows = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const pct = (from, to) => (from === 0 ? (to === 0 ? "0%" : "n/a") : `${to >= from ? "+" : ""}${Math.round(((to - from) / from) * 100)}%`);
const spread = (values) => {
  const m = median(values);
  return m === 0 ? "0%" : `${Math.round(((Math.max(...values) - Math.min(...values)) / m) * 100)}%`;
};

const sizes = [...new Set(rows.map((r) => r.recipes))].sort((a, b) => a - b);
const cpus = [...new Set(rows.map((r) => r.cpu))].sort((a, b) => a - b);
const scenarios = [...new Set(rows.map((r) => r.scenario))];
console.log(`| Recipes | CPU | Scenario | Measure | ${base} (spread) | ${next} (spread) | Change | Verdict |`);
console.log("|---|---|---|---|---|---|---|---|");
for (const size of sizes) {
  for (const cpu of cpus) {
    for (const scenario of scenarios) {
      for (const field of FIELDS) {
        const pick = (label) =>
          rows
            .filter((r) => r.recipes === size && r.cpu === cpu && r.label === label && r.scenario === scenario && typeof r[field] === "number")
            .map((r) => r[field]);
        const a = pick(base);
        const b = pick(next);
        if (!a.length || !b.length) continue;
        const ma = median(a);
        const mb = median(b);
        const verdict =
          Math.max(...b) < Math.min(...a) ? "better" : Math.min(...b) > Math.max(...a) ? "worse" : "same";
        console.log(
          `| ${size} | ${cpu}x | ${scenario} | ${field} | ${ma} (${spread(a)}, n=${a.length}) | ${mb} (${spread(b)}, n=${b.length}) | ${pct(ma, mb)} | ${verdict} |`,
        );
      }
    }
  }
}
