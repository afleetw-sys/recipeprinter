import type { MetadataRoute } from "next";
import { absoluteUrl, LEGAL_LINKS, NAV_LINKS } from "@/lib/seo";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";
import { SIMPLER_PLANS_PATH } from "@/lib/marketingFacts";
import pageDates from "@/lib/pageDates.json";

// When each page's content last meaningfully changed. Google uses <lastmod> only
// while it proves accurate, and IndexNow (app/api/indexnow) submits a page when
// it moves, so a stale date hides an update from both. These used to be typed by
// hand and 31 of 36 landing pages had drifted by December 2026. Now
// lib/pageDates.test.tsx fails when a page's content changes and its entry
// doesn't; `npm run seo:dates` writes it. A page with no entry gets no
// <lastmod>, never a guessed one.
const PAGE_DATES: Record<string, { modified: string }> = pageDates;

// Static, indexable routes. The supporting pages come straight from NAV_LINKS so
// the sitemap and the site navigation can never drift apart. When public recipe
// pages (e.g. /recipes/[slug]) land later, map them in here too, the canonical
// origin comes from lib/seo, so no redesign is needed.
const staticRoutes: {
  path: string;
  priority: number;
  changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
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
  // The pricing change's own page.
  { path: SIMPLER_PLANS_PATH, priority: 0.5, changeFrequency: "yearly" },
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
  })),
];

export default function sitemap(): MetadataRoute.Sitemap {
  return staticRoutes.map(({ path, priority, changeFrequency }) => ({
    url: absoluteUrl(path),
    lastModified: PAGE_DATES[path]?.modified,
    changeFrequency,
    priority,
  }));
}
