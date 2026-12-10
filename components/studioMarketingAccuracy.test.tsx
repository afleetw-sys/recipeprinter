// @vitest-environment jsdom
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanup, render, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
// The FAQ's ask bar signs in; its words aren't what this checks.
vi.mock("@/components/seo/FaqAskBar", () => ({ FaqAskBar: () => null }));
vi.mock("@/components/AccountImportAllowanceUsage", () => ({ AccountImportAllowanceUsage: () => null }));
vi.mock("@/components/seo/PricingProButton", () => ({ PricingProButton: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
  notFound: () => {
    throw new Error("notFound");
  },
}));

/**
 * Once Studio is live, no marketing page or in-app cookbook price may still
 * sell a cookbook by the book: the old per-book price, the 10-recipe free preview, the Pro
 * first-cookbook discount or "pay once" (pricing plan, "SEO and marketing
 * pages: pricing pass"). Every page reads STUDIO_LIVE when it's imported, so
 * this turns the flag on and imports them fresh.
 *
 * $19.99 is still a real price after launch in two places, and both are
 * allowed: Gift a Cookbook keeps it, and a sentence about what books cost
 * before Studio may say it.
 */
const STALE: { name: string; pattern: RegExp }[] = [
  { name: "the per-book price", pattern: /\$19\.99|\$15\.99/ },
  { name: "the free preview cap", pattern: /\bup to 10 recipes|\b10-recipe|more than 10 recipes|\b10 recipes free/i },
  { name: "Pro's cookbook discount", pattern: /% off (your|their) first|first cookbook with Pro/i },
  { name: "buying a book", pattern: /\bper cookbook\b|\bone-time purchase|\bpay once\b|\bpurchase unlocks\b|each cookbook is its own purchase|\bpay when you\b/i },
];
const ALLOWED = /Gift a Cookbook|before Studio/i;

function stale(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((sentence) => !ALLOWED.test(sentence))
    .flatMap((sentence) => STALE.filter(({ pattern }) => pattern.test(sentence)).map(({ name }) => `${name}: "${sentence.trim()}"`));
}

function visibleText(): string {
  return document.body.textContent ?? "";
}

let pages: Record<string, () => Promise<ReactNode> | ReactNode> = {};
let inApp: Record<string, () => ReactNode> = {};
let dataText = "";

beforeAll(async () => {
  vi.stubEnv("NEXT_PUBLIC_STUDIO_LIVE", "true");
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
  vi.resetModules();
  const { SEO_LANDING_PAGES } = await import("@/lib/seoLandingPages");
  const { FAQ } = await import("@/lib/seo");
  const { SEO_FEATURE_CARDS } = (await import("@/lib/seoFeatureCards")) as { SEO_FEATURE_CARDS?: unknown };
  const llms = await (await import("@/app/llms.txt/route")).GET().text();
  const { default: SeoLandingPage } = await import("@/app/[slug]/page");
  const { default: PricingPage } = await import("@/app/pricing/page");
  const { default: FaqPage } = await import("@/app/faq/page");
  const { default: SimplerPlansPage } = await import("@/app/updates/simpler-plans/page");
  // The words as authored, every field: answers that only reach structured
  // data or llms.txt count as much as what's on screen.
  dataText = [JSON.stringify(SEO_LANDING_PAGES), JSON.stringify(FAQ), JSON.stringify(SEO_FEATURE_CARDS ?? null), llms]
    .join(" ")
    .replace(/\\n/g, " ");
  const { AddMoreChoiceDialog } = await import("@/components/print/AddMoreChoiceDialog");
  const { MakeCookbookDialog } = await import("@/components/print/MakeCookbookDialog");
  const { CookbookIntro } = await import("@/components/CookbookIntro");
  const noop = () => {};
  const resolved = () => Promise.resolve();
  // Where a cook meets a cookbook's cost inside the app, at the old price the
  // page still hands them (it's a fallback, kept for books bought before).
  inApp = {
    "Add more recipes": () => <AddMoreChoiceDialog open onClose={noop} onPro={noop} onCookbook={resolved} cookbookPrice="$19.99" />,
    "Make a cookbook": () => <MakeCookbookDialog open onClose={noop} recipeCount={14} price="$19.99" onMake={resolved} />,
    "Cookbook tab": () => <CookbookIntro busy={false} onStart={noop} />,
  };
  pages = {
    "/pricing": () => <PricingPage />,
    "/faq": () => <FaqPage />,
    "/updates/simpler-plans": () => <SimplerPlansPage />,
    ...Object.fromEntries(
      SEO_LANDING_PAGES.map((page) => [`/${page.slug}`, () => SeoLandingPage({ params: Promise.resolve({ slug: page.slug }) })]),
    ),
  };
}, 120_000);

afterAll(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
});

describe("with Studio live, marketing never sells a cookbook by the book", () => {
  it("in the page data, the FAQ and llms.txt", () => {
    expect(stale(dataText)).toEqual([]);
  });

  it("on every marketing page as a visitor reads it", async () => {
    const found: string[] = [];
    for (const [path, page] of Object.entries(pages)) {
      render(<>{await page()}</>);
      // A page that failed to render would pass with nothing to read.
      expect(visibleText().length, path).toBeGreaterThan(500);
      if (path === "/pricing") expect(visibleText()).toMatch(/RecipePrinter Studio/);
      found.push(...stale(visibleText()).map((line) => `${path} ${line}`));
      cleanup();
    }
    expect(found).toEqual([]);
  }, 120_000);

  it("in the app, wherever starting a cookbook states its cost", async () => {
    const found: string[] = [];
    for (const [name, surface] of Object.entries(inApp)) {
      render(<>{surface()}</>);
      // The Studio price waits for the plan check before it shows.
      await waitFor(() => expect(visibleText(), name).toMatch(/Studio/));
      found.push(...stale(visibleText()).map((line) => `${name} ${line}`));
      cleanup();
    }
    expect(found).toEqual([]);
  });

  it("still lets Gift a Cookbook and a before-Studio sentence say $19.99", () => {
    expect(stale("Gift a Cookbook is $19.99. Books bought before Studio were $19.99 each.")).toEqual([]);
    expect(stale("Pay $19.99 to download.")).toHaveLength(1);
  });
});
