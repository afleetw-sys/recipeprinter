// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));

import { track } from "@/lib/analytics";
import { GiftLinkTracker } from "@/components/seo/GiftLinkTracker";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";

afterEach(() => {
  cleanup();
  vi.mocked(track).mockClear();
});

/** Every href in a page's data, wherever it sits (FAQ chips, related links, a cta). */
function hrefs(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(hrefs);
  if (value && typeof value === "object") {
    return Object.entries(value).flatMap(([key, v]) => (key === "href" && typeof v === "string" ? [v] : hrefs(v)));
  }
  return [];
}

const isGiftHref = (href: string) => href === "/gift" || href.startsWith("/gift/") || href.startsWith("/gift-for-");

/* `gift_entry_clicked` had a "seo_page" source that nothing sent, so a click
   from an SEO page's gift links (the gift-card FAQs on the cookbook pages, the
   gift page's own button) was never counted (2026-12-04). Every gift link on
   every SEO page logs one, naming the page and where it leads. */
describe("gift links on SEO pages", () => {
  it("log gift_entry_clicked from seo_page, and other links don't", () => {
    const pages = SEO_LANDING_PAGES.filter((page) => hrefs(page).some(isGiftHref));
    expect(pages.length).toBeGreaterThan(1);
    for (const page of pages) {
      const links = Array.from(new Set(hrefs(page)));
      render(
        <GiftLinkTracker page={page.slug}>
          {links.map((href) => (
            <a key={href} href={href} onClick={(event) => event.preventDefault()}>
              <span>{href}</span>
            </a>
          ))}
        </GiftLinkTracker>,
      );
      for (const href of links) {
        vi.mocked(track).mockClear();
        fireEvent.click(screen.getByText(href));
        if (isGiftHref(href)) {
          expect(vi.mocked(track), `${page.slug} → ${href}`).toHaveBeenCalledWith("gift_entry_clicked", {
            from: "seo_page",
            page: page.slug,
            to: href,
          });
        } else {
          expect(vi.mocked(track), `${page.slug} → ${href}`).not.toHaveBeenCalled();
        }
      }
      cleanup();
    }
  });
});
