// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { BookCapDialog } from "@/components/print/BookCapDialog";
import { FoundRecipesDialog } from "@/components/FoundRecipesDialog";
import { FreePlanCards } from "@/components/FreePlanCards";
import PricingPage from "@/app/pricing/page";
import SeoLandingPage from "@/app/[slug]/page";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";
import { ProUpgradeDialog } from "@/components/ProUpgradeDialog";
import { currencyForCountry, formatPrice, priceSheetFor } from "@/lib/priceCurrency";
import { proUpgradeCopy } from "@/lib/proUpgradeCopy";
import { upgradeOfferFor } from "@/lib/upgradeOffer";
import { visitorCurrency } from "@/lib/visitorCurrency";
import { COOKBOOK_PRICE_FALLBACK } from "@/lib/cookbookProduct";
import { VISITOR_COUNTRY_COOKIE } from "@/lib/usdPriceLabel";
import type { Recipe } from "@/types/recipe";

vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/components/AccountImportAllowanceUsage", () => ({ AccountImportAllowanceUsage: () => null }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
  useSearchParams: () => new URLSearchParams(),
}));

// Our four dollar prices, as the copy is authored. A competitor's price
// (theirs stay in their own currency) can't match: none of them is one of ours,
// and where one would be, it's written with a word joiner.
const OUR_DOLLARS = /(?<!US)\$(4\.99|39\.99|19\.99|15\.99)(?!\d)/;
const PRICED_SEO_PAGES = SEO_LANDING_PAGES.filter((page) => OUR_DOLLARS.test(JSON.stringify(page))).map((page) => page.slug);

function visibleText(): string {
  // Structured data keeps dollars on purpose (crawlers read it); only what
  // a visitor sees counts.
  const visible = document.body.cloneNode(true) as HTMLElement;
  visible.querySelectorAll("script").forEach((script) => script.remove());
  return visible.textContent ?? "";
}

const recipe = (id: string): Recipe => ({ id, title: `Recipe ${id}`, ingredients: ["1 egg"], instructions: ["Cook"] }) as unknown as Recipe;

// Every surface that quotes one of our prices. Each is given dollars, the way
// the app authors them; a visitor in Britain must never read a dollar sign.
const SURFACES: Record<string, () => ReactNode> = {
  "free preview full dialog": () => (
    <BookCapDialog found={14} kept={10} freeRecipes={10} price={COOKBOOK_PRICE_FALLBACK} willAddRest busy={false} onBuy={() => {}} onClose={() => {}} />
  ),
  "found recipes dialog": () => (
    <FoundRecipesDialog
      choice={{ itemId: "q", source: "url", recipes: [recipe("a"), recipe("b"), recipe("c")], metered: false }}
      limit={1}
      cookbook
      bookPrice={COOKBOOK_PRICE_FALLBACK}
      onAdd={() => {}}
      onCancel={() => {}}
      onGetAll={() => {}}
    />
  ),
  "free plan cards": () => <FreePlanCards onUpgrade={() => {}} />,
  "pricing page": () => <PricingPage />,
};

describe("prices in the visitor's currency", () => {
  beforeEach(() => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("IntersectionObserver", class { observe() {} unobserve() {} disconnect() {} });
    vi.stubGlobal("matchMedia", (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }));
    vi.stubEnv("NEXT_PUBLIC_LOCAL_CURRENCIES", "on");
    document.cookie = `${VISITOR_COUNTRY_COOKIE}=GB; path=/`;
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    document.cookie = `${VISITOR_COUNTRY_COOKIE}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  });

  it.each(Object.keys(SURFACES))("%s shows no dollar price to a visitor in pounds", (name) => {
    render(<>{SURFACES[name]()}</>);
    const text = visibleText();
    expect(text).toMatch(/£\d/);
    expect(text).not.toMatch(/\$\d/);
  });

  it.each(PRICED_SEO_PAGES)("/%s shows none of our dollar prices to a visitor in pounds", async (slug) => {
    render(await SeoLandingPage({ params: Promise.resolve({ slug }) }));
    const text = visibleText();
    expect(text).toMatch(/£\d/);
    expect(text).not.toMatch(OUR_DOLLARS);
  });

  // Every currency we charge, in every way the upgrade dialog shows its plans:
  // the prices on screen are that currency's own, for the plan and period
  // picked, and checkout is asked for the same currency.
  it.each(["US", "SE", "CA", "GB", "DE", "AU", "NZ", "CN", "JP", "HK", "SG", "PL", "CH", "BR"])("the upgrade dialog quotes %s its own prices", (country) => {
    document.cookie = `${VISITOR_COUNTRY_COOKIE}=${country}; path=/`;
    const { currency, amounts } = priceSheetFor(currencyForCountry(country));
    expect(visitorCurrency()).toBe(currency);
    const price = (amount: number) => formatPrice(amount, currency, country);
    const PLANS = {
      pro: [price(Math.round(amounts.pro_annual / 12)), price(amounts.pro_annual), price(amounts.pro_monthly)],
      studio: [price(Math.round(amounts.studio_annual / 12)), price(amounts.studio_annual), price(amounts.studio_monthly)],
    };
    const tiles = () => screen.getAllByRole("radio").map((tile) => tile.textContent);
    for (const [trigger, plans, inBook] of [["print_button", "pro", false], ["print_button", "both", false], ["import_limit", "both", false], ["import_limit", "both", true]] as const) {
      render(<ProUpgradeDialog {...proUpgradeCopy(["card_size"], trigger)} proLedPlans={plans} offer={upgradeOfferFor(trigger, "free", inBook)!} trigger={trigger} onClose={vi.fn()} onChoose={vi.fn()} busy={false} cookPilotUser={null} />);
      if (plans === "both") {
        for (const [i, plan] of (["pro", "studio"] as const).entries()) for (const amount of PLANS[plan].slice(0, 2)) expect(tiles()[i]).toContain(amount);
        fireEvent.click(screen.getByRole("switch"));
        for (const [i, plan] of (["pro", "studio"] as const).entries()) expect(tiles()[i]).toContain(PLANS[plan][2]);
      } else {
        for (const plan of ["pro", "studio"] as const) {
          for (const amount of PLANS[plan].slice(0, 2)) expect(tiles()[0]).toContain(amount);
          expect(tiles()[1]).toContain(PLANS[plan][2]);
          fireEvent.click(document.querySelector("[data-switch-plan]")!);
        }
      }
      cleanup();
    }
  });
});
