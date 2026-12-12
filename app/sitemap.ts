import type { MetadataRoute } from "next";
import { absoluteUrl, LEGAL_LINKS, NAV_LINKS } from "@/lib/seo";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";
import { SIMPLER_PLANS_PATH, STUDIO_LIVE } from "@/lib/marketingFacts";

// Honest per-page last-modified dates (YYYY-MM-DD). Search engines treat
// <lastmod> as a recrawl hint, so it has to be truthful: bump a page's date
// only when its content meaningfully changes. (Regenerating `new Date()` on
// every request made every page look freshly edited at all times, which Google
// learns to discount.) New routes default to the most recent site-wide update.
//
// Static routes only. An SEO landing page carries its own date on its entry
// in SEO_LANDING_PAGES and overrides this map, so a slug listed here would be
// read by nobody and drift quietly out of date.
const LAST_MODIFIED: Record<string, string> = {
  "/": "2026-10-10",
  "/how-it-works": "2026-09-09",
  "/features": "2026-10-05",
  "/faq": "2026-10-10",
  "/about": "2026-09-09",
  "/pricing": "2026-10-10",
  "/privacy": "2026-12-01",
  "/terms": "2026-12-01",
  "/gift": "2026-12-02",
};

const DEFAULT_LAST_MODIFIED = "2026-07-08";

// Static, indexable routes. The supporting pages come straight from NAV_LINKS so
// the sitemap and the site navigation can never drift apart. When public recipe
// pages (e.g. /recipes/[slug]) land later, map them in here too, the canonical
// origin comes from lib/seo, so no redesign is needed.
const staticRoutes: {
  path: string;
  priority: number;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
  /** Overrides LAST_MODIFIED. Landing pages carry their own review date. */
  lastModified?: string;
}[] = [
  { path: "/", priority: 1, changeFrequency: "weekly" },
  ...NAV_LINKS.map((link) => ({
    path: link.href,
    priority: 0.7,
    changeFrequency: "monthly" as const,
  })),
  // Buying a gift is a real search ("RecipePrinter gift card"), and the page
  // was in no nav list, so it was in no sitemap (2026-12-02).
  { path: "/gift", priority: 0.7, changeFrequency: "monthly" },
  // The pricing change's own page exists only once Studio is live.
  ...(STUDIO_LIVE ? [{ path: SIMPLER_PLANS_PATH, priority: 0.5, changeFrequency: "yearly" as const }] : []),
  // Indexable, but low priority and rarely changing: a policy page should be
  // findable when someone searches for it and should never outrank the product.
  ...LEGAL_LINKS.map((link) => ({
    path: link.href,
    priority: 0.3,
    changeFrequency: "yearly" as const,
  })),
  ...SEO_LANDING_PAGES.map((page) => ({
    path: `/${page.slug}`,
    priority: page.intent === "Utility SEO" ? 0.85 : 0.75,
    changeFrequency: "monthly" as const,
    // A reviewed page's <lastmod> is the date we actually signed it off; the
    // rest keep the site-wide default rather than claiming a fresh edit.
    lastModified: page.contentUpdated ?? page.copyReviewed,
  })),
];

export default function sitemap(): MetadataRoute.Sitemap {
  return staticRoutes.map(({ path, priority, changeFrequency, lastModified }) => ({
    url: absoluteUrl(path),
    lastModified: lastModified ?? LAST_MODIFIED[path] ?? DEFAULT_LAST_MODIFIED,
    changeFrequency,
    priority,
  }));
}
