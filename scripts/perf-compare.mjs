#!/usr/bin/env node
/**
 * Medians from e2e/perf.spec.ts runs, one build against another.
 *
 *   node scripts/perf-compare.mjs runs.jsonl production refactor
 *
 * Prints one table per CPU throttle: each scenario's median per build and the
 * change. Lower is better for every number here.
 */
import { readFileSync } from "node:fs";

const [file, base, next] = process.argv.slice(2);
if (!file || !base || !next) {
  console.error("usage: node scripts/perf-compare.mjs <runs.jsonl> <baseline label> <new label>");
  process.exit(1);
}
const rows = readFileSync(file, "utf8").trim().split("\n").map((line) => JSON.parse(line));
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};
const FIELDS = [
  "settleWallMs", "worstInteractionMs", "medianInteractionMs", "interactions", "commits", "componentsRendered",
  "longTasks", "longTaskMs", "ScriptDuration", "TaskDuration", "LayoutCount", "LayoutDuration",
  "RecalcStyleCount", "RecalcStyleDuration", "heapMB", "domNodes",
];
for (const cpu of [...new Set(rows.map((r) => r.cpu))].sort()) {
  console.log(`\n## ${cpu}x CPU (${base} vs ${next}; medians of ${rows.filter((r) => r.cpu === cpu && r.label === base && r.scenario === "load").length} and ${rows.filter((r) => r.cpu === cpu && r.label === next && r.scenario === "load").length} runs)\n`);
  console.log(`| Scenario | Measure | ${base} | ${next} | Change |`);
  console.log("|---|---|---|---|---|");
  for (const scenario of [...new Set(rows.map((r) => r.scenario))]) {
    for (const field of FIELDS) {
      const pick = (label) => rows.filter((r) => r.cpu === cpu && r.label === label && r.scenario === scenario && typeof r[field] === "number").map((r) => r[field]);
      const a = pick(base);
      const b = pick(next);
      if (!a.length || !b.length) continue;
      const ma = median(a);
      const mb = median(b);
      const change = ma === 0 ? (mb === 0 ? "0%" : "n/a") : `${mb >= ma ? "+" : ""}${Math.round(((mb - ma) / ma) * 100)}%`;
      console.log(`| ${scenario} | ${field} | ${ma} | ${mb} | ${change} |`);
    }
  }
}
