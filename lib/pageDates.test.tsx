import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Metadata } from "next";
import sitemap from "@/app/sitemap";
import LandingPage from "@/app/[slug]/page";
import { PRIVACY_LAST_UPDATED, TERMS_LAST_UPDATED } from "@/lib/legal";
import { SEO_LANDING_PAGE_MAP, SEO_LANDING_PAGES, type SeoLandingPage } from "@/lib/seoLandingPages";

/**
 * Keeps the sitemap's <lastmod> true.
 *
 * lib/pageDates.json holds, for every page in the sitemap, when its content last
 * meaningfully changed and a fingerprint of that content. Change a page and this
 * fails until the entry says what happened:
 *
 *   npm run seo:dates         the change matters to a reader: date it now
 *   npm run seo:dates:minor   a typo or a comma: keep the old date
 *
 * Both write every page that changed, so when one PR has both kinds, run them
 * one after the other as you go.
 *
 * A landing page's content is its own entry in SEO_LANDING_PAGES plus anything
 * its rendered page says that no other landing page does (the digitize page's
 * extra section, the binder page's sections, a proof line written for one
 * page). Blocks shared by several pages are left out on purpose: one edit to
 * the closing pitch would otherwise date dozens of pages at once, which is the
 * noise that teaches Google to ignore the dates. The exception is a shared line
 * with a price in it, since a new price is news on every page that shows it.
 *
 * Every other page is all of its rendered <main>: words, links and image
 * descriptions, plus its title and description.
 */
type Entry = { modified: string; content: string };
const FILE = fileURLToPath(new URL("./pageDates.json", import.meta.url));
const mode = process.env.SEO_DATES;

// Search bookkeeping a reader never sees.
const NOT_CONTENT = new Set<string>([
  "copyReviewed",
  "imagesReviewed",
  "primaryKeyword",
  "secondaryKeywords",
  "intent",
  "layout",
] satisfies (keyof SeoLandingPage)[]);

type PageModule = { default: ComponentType; metadata?: Metadata };
const staticPages = import.meta.glob<PageModule>(["../app/page.tsx", "../app/*/page.tsx", "../app/updates/*/page.tsx"]);
const router = { push() {}, replace() {}, prefetch() {}, refresh() {}, back() {}, forward() {} };

/** The page's <main> as a list of its runs of text, link targets and image
    descriptions. The header and footer are on every page, so they're out. */
function partsOf(element: React.ReactElement): string[] {
  const html = renderToStaticMarkup(
    createElement(AppRouterContext.Provider, { value: router as never }, element),
  );
  const main = (html.match(/<main[\s\S]*<\/main>/)?.[0] ?? html).replace(/<(script|style)[\s\S]*?<\/\1>/g, " ");
  const attributes = [...main.matchAll(/ (?:href|alt)="([^"]+)"/g)].map(([, value]) => value);
  const text = main
    .split(/<[^>]+>/)
    .map((run) => run.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  return [...text, ...attributes];
}

/** What each landing page's rendered page says that no other one does. */
async function landingParts(): Promise<Map<string, string[]>> {
  const rendered = new Map<string, string[]>();
  for (const { slug } of SEO_LANDING_PAGES) {
    rendered.set(slug, partsOf(await LandingPage({ params: Promise.resolve({ slug }) })));
  }
  const pagesWith = new Map<string, number>();
  for (const parts of rendered.values()) {
    for (const part of new Set(parts)) pagesWith.set(part, (pagesWith.get(part) ?? 0) + 1);
  }
  for (const [slug, parts] of rendered) {
    rendered.set(slug, parts.filter((part) => pagesWith.get(part) === 1 || /\$\d/.test(part)));
  }
  return rendered;
}

// The date a legal page prints is checked on its own below, not part of its content.
const PRINTED_DATE: Record<string, { iso: string; display: string }> = {
  "/privacy": PRIVACY_LAST_UPDATED,
  "/terms": TERMS_LAST_UPDATED,
};

async function contentOf(path: string, landing: Map<string, string[]>): Promise<string> {
  const page = SEO_LANDING_PAGE_MAP.get(path.slice(1));
  if (page) {
    const own = Object.entries(page)
      .filter(([key]) => !NOT_CONTENT.has(key))
      .sort(([a], [b]) => a.localeCompare(b));
    return JSON.stringify([own, landing.get(page.slug)]);
  }
  const load = staticPages[`../app${path === "/" ? "" : path}/page.tsx`];
  if (!load) throw new Error(`${path} is in the sitemap but has no page this test can read`);
  const { default: Page, metadata } = await load();
  const parts = partsOf(<Page />).filter((part) => part !== PRINTED_DATE[path]?.display);
  expect(parts.join(" ").length, `${path} rendered no text`).toBeGreaterThan(200);
  return JSON.stringify([metadata?.title, metadata?.description, parts]);
}

// A fixed day out of season, so a promo starting or ending by itself is not an edit.
beforeAll(() => vi.useFakeTimers({ now: new Date("2027-06-15T12:00:00Z"), toFake: ["Date"] }));
afterAll(() => vi.useRealTimers());

it("every page in the sitemap is dated by its last meaningful change", async () => {
  const recorded = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, Entry>;
  const now = new Date(performance.timeOrigin + performance.now()).toISOString().replace(/\.\d+Z$/, "Z");
  const next: Record<string, Entry> = {};
  const changed: string[] = [];
  const landing = await landingParts();

  for (const { url } of sitemap()) {
    const path = new URL(url).pathname;
    const content = createHash("sha256").update(await contentOf(path, landing)).digest("hex").slice(0, 12);
    const entry = recorded[path];
    if (entry?.content !== content) changed.push(path);
    const keepDate = entry && (entry.content === content || mode === "minor");
    next[path] = { modified: keepDate ? entry.modified : now, content };
  }

  if (mode === "changed" || mode === "minor") {
    writeFileSync(FILE, `${JSON.stringify(next, null, 2)}\n`);
    console.log(changed.length ? `${mode}: ${changed.join(", ")}` : "No page changed.");
    return;
  }

  expect(
    changed,
    "These pages changed and lib/pageDates.json doesn't say so. Run `npm run seo:dates`, or `npm run seo:dates:minor` for a typo.",
  ).toEqual([]);
  expect(Object.keys(recorded).sort(), "Pages that left the sitemap: run `npm run seo:dates`.").toEqual(
    Object.keys(next).sort(),
  );
  for (const [path, { modified }] of Object.entries(recorded)) {
    expect(modified, path).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/);
    // A day of slack for a clock that runs ahead.
    expect(Date.parse(modified), `${path} is dated in the future`).toBeLessThan(Date.parse(now) + 86_400_000);
  }
});

it("the Terms and Privacy pages print the day they last changed", () => {
  const recorded = JSON.parse(readFileSync(FILE, "utf8")) as Record<string, Entry>;
  const day = (options: Intl.DateTimeFormatOptions, locale: string, at: string) =>
    new Intl.DateTimeFormat(locale, { timeZone: "America/New_York", ...options }).format(new Date(at));
  for (const [path, printed] of Object.entries(PRINTED_DATE)) {
    const { modified } = recorded[path];
    expect(printed, `${path} changed: update its LAST_UPDATED in lib/legal.ts`).toEqual({
      iso: day({ year: "numeric", month: "2-digit", day: "2-digit" }, "en-CA", modified),
      display: day({ year: "numeric", month: "long", day: "numeric" }, "en-US", modified),
    });
  }
});
