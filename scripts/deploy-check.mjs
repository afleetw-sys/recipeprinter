#!/usr/bin/env node
/**
 * The universal check after every deploy (docs/engineering-roadmap.md,
 * integrity audit release A, row 57): the pages customers land on answer, and
 * every script /print's HTML asks for is there. A broken build or a missing
 * chunk shows up within a minute of the deploy instead of in a customer's tab.
 *
 *   node scripts/deploy-check.mjs https://www.recipeprinter.com
 *
 * Free and side-effect free by design: plain GETs, no browser, so no
 * JavaScript runs, no analytics, no sign-in, no Firebase, no paid API. Which
 * workflows a deploy changed is a separate, targeted step
 * (scripts/deploy-areas.mjs); the full suite runs once a day in the monitor.
 */

export const PAGES = ["/", "/print", "/export", "/pricing"];

/** Script URLs a page's HTML loads from the build (`/_next/static/...`), each
    once, in order. Inline scripts and third-party scripts are left out. */
export function buildScriptsIn(html) {
  const found = [];
  for (const match of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)) {
    const src = match[1].replaceAll("&amp;", "&");
    if (src.startsWith("/_next/static/") && !found.includes(src)) found.push(src);
  }
  return found;
}

async function get(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20_000);
  try {
    // A plain client, named so it's recognisable in logs.
    return await fetch(url, { redirect: "follow", signal: controller.signal, headers: { "user-agent": "recipeprinter-deploy-check" } });
  } finally {
    clearTimeout(timer);
  }
}

/** Every problem found at `origin`, as lines; empty when it's healthy. */
export async function checkDeploy(origin, fetchPage = get) {
  const problems = [];
  let printHtml = "";
  for (const path of PAGES) {
    let response;
    try {
      response = await fetchPage(origin + path);
    } catch (error) {
      problems.push(`${path}: no answer (${error?.name ?? "error"})`);
      continue;
    }
    if (response.status !== 200) {
      problems.push(`${path}: HTTP ${response.status}`);
      continue;
    }
    // A sign-in wall (staging's Vercel protection) answers 200 from another
    // host; that's not the deploy answering.
    if (response.url && new URL(response.url).host !== new URL(origin).host) {
      problems.push(`${path}: sent to ${new URL(response.url).host}`);
      continue;
    }
    const html = await response.text();
    if (!/<html/i.test(html)) problems.push(`${path}: not an HTML page`);
    if (path === "/print") printHtml = html;
  }
  if (printHtml) {
    const scripts = buildScriptsIn(printHtml);
    if (scripts.length === 0) problems.push("/print: names no build scripts");
    const answers = await Promise.all(
      scripts.map(async (src) => {
        try {
          const response = await fetchPage(origin + src);
          const type = response.headers.get("content-type") ?? "";
          if (response.status !== 200) return `${src}: HTTP ${response.status}`;
          if (!type.includes("javascript")) return `${src}: served as ${type || "no type"}`;
          return null;
        } catch (error) {
          return `${src}: no answer (${error?.name ?? "error"})`;
        }
      }),
    );
    problems.push(...answers.filter(Boolean));
  }
  return problems;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const origin = (process.argv[2] ?? "").replace(/\/$/, "");
  if (!/^https:\/\//.test(origin)) {
    console.error("Usage: node scripts/deploy-check.mjs https://www.recipeprinter.com");
    process.exit(2);
  }
  // The domain can take a moment to point at the new build after Vercel
  // reports success, so a failure is tried again before it counts.
  let problems = [];
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    problems = await checkDeploy(origin);
    if (problems.length === 0) break;
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 30_000));
  }
  if (problems.length > 0) {
    console.log(`FAIL ${origin}`);
    for (const line of problems) console.log(`  ${line}`);
    process.exit(1);
  }
  console.log(`PASS ${origin}: ${PAGES.join(", ")} and /print's scripts`);
}
