#!/usr/bin/env node
/**
 * Keeps /print on the architecture in docs/print-architecture.md.
 *
 * 1. Budgets: the page and its two biggest components may not grow. The PR
 *    that moves state out of the page lowers these numbers in the same commit,
 *    so they only ever go down (a ratchet). Raising one needs a reason in
 *    docs/print-architecture.md, not a quiet edit here.
 *    The deck, rail and settings panel also have a props budget: each has one
 *    caller, and most of what they take is handed down from the page through
 *    its pane. New work reads the stores it needs inside them instead of
 *    adding a prop (docs/architecture-report-2026-12.md, "The deck, rail and
 *    settings panel").
 * 2. Boundaries: the domain imports no React, Firebase, DOM or app code;
 *    features don't reach into each other; nothing imports the page.
 * 3. Plans are decided in lib/access and the purchase adapter only
 *    (scripts/entitlementImportRule.mjs, Release E).
 *
 * Run by `npm run verify`.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { entitlementRuleProblems } from "./entitlementImportRule.mjs";

const BUDGETS = {
  "app/print/page.tsx": { lines: 1528, useState: 6, useEffect: 13, useRef: 6 },
  "components/print/PrintDeck.tsx": { lines: 2410, props: 95 },
  "components/print/PageRail.tsx": { lines: 2219, props: 63 },
  "components/print/PrintConfigPanel.tsx": { props: 50 },
};

/** Members of the file's `<Component>Props` interface, counted one per line
    that starts a member (`  name:` or `  name?:`). */
function propCount(source) {
  const body = source.match(/\ninterface \w+Props \{\n([\s\S]*?)\n\}/);
  return body ? (body[1].match(/^  (?:readonly )?[A-Za-z_$][\w$]*\??:/gm) ?? []).length : 0;
}

const DOMAIN_DIRS = ["lib/book", "lib/access", "lib/render"];
const DOMAIN_FORBIDDEN = [/^react(-dom)?(\/|$)/, /^next(\/|$)/, /^firebase(\/|$)/, /^@\/(app|components)\//, /^@\/lib\/firebase\//];
const FEATURES_DIR = "app/print/features";

const problems = [];

function count(source, hook) {
  return (source.match(new RegExp(`\\b${hook}[<(]`, "g")) ?? []).length;
}

for (const [file, budget] of Object.entries(BUDGETS)) {
  if (!existsSync(file)) continue;
  const source = readFileSync(file, "utf8");
  const actual = { lines: source.split("\n").length - (source.endsWith("\n") ? 1 : 0) };
  for (const hook of ["useState", "useEffect", "useRef"]) actual[hook] = count(source, hook);
  actual.props = propCount(source);
  for (const [measure, limit] of Object.entries(budget)) {
    if (actual[measure] > limit) {
      problems.push(
        `${file}: ${actual[measure]} ${measure} (budget ${limit}). New state and behaviour belong in their owner (docs/print-architecture.md, "The shape"), not here.`,
      );
    }
  }
}

function sourceFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|mjs)$/.test(name) ? [path] : [];
  });
}

function importsOf(source) {
  const found = [];
  for (const match of source.matchAll(/(?:import|export)\s[^'"]*?from\s*["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
    found.push(match[1] ?? match[2]);
  }
  return found;
}

for (const dir of DOMAIN_DIRS) {
  for (const file of sourceFiles(dir)) {
    if (/\.test\.tsx?$/.test(file)) continue;
    const source = readFileSync(file, "utf8");
    for (const target of importsOf(source)) {
      if (DOMAIN_FORBIDDEN.some((rule) => rule.test(target))) {
        problems.push(`${file} imports ${target}: the domain stays pure TypeScript (no React, Next, Firebase or app code).`);
      }
    }
    if (/\b(window|document|localStorage|sessionStorage)\./.test(source.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, ""))) {
      problems.push(`${file} touches the browser: the domain gets what it needs passed in.`);
    }
  }
}

for (const file of sourceFiles(FEATURES_DIR)) {
  const own = relative(FEATURES_DIR, file).split(sep)[0];
  for (const target of importsOf(readFileSync(file, "utf8"))) {
    const match = target.match(/^@\/app\/print\/features\/([^/]+)\/(.+)$/);
    if (match && match[1] !== own && match[2] !== "index") {
      problems.push(`${file} imports ${target}: use the ${match[1]} feature's index, not its internals.`);
    }
  }
}

for (const dir of ["app", "components", "lib"]) {
  for (const file of sourceFiles(dir)) {
    if (file === join("app", "print", "page.tsx") || /\.(test|spec)\.tsx?$/.test(file)) continue;
    if (importsOf(readFileSync(file, "utf8")).some((target) => /^@\/app\/print\/page$|^\.\.?\/.*print\/page$/.test(target))) {
      problems.push(`${file} imports the print page: move what it needs to its owner.`);
    }
  }
}

for (const dir of ["app", "components", "lib"]) {
  for (const file of sourceFiles(dir)) {
    problems.push(...entitlementRuleProblems(file.split(sep).join("/"), readFileSync(file, "utf8")));
  }
}

if (problems.length) {
  console.error(`Print architecture check failed:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log("Print architecture check passed.");
