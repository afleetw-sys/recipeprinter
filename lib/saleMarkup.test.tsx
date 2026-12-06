import { afterEach, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import { BLACK_FRIDAY_ENDS_AT_MS, BLACK_FRIDAY_STARTS_AT_MS, saleInlineScript } from "./blackFriday";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push() {}, replace() {}, prefetch() {} }) }));

// After the sale, its bar and "Claim offer" were still in every page's HTML,
// hidden only by CSS, so crawlers and AI agents read a Black Friday offer on a
// site with no sale (2026-12-05). Sale markup belongs in the HTML only until
// the sale ends: before it starts the inline script still needs it there to
// switch it on without a flash.
describe("sale markup in the page HTML", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.resetModules();
  });

  const moments = [
    { at: "before the sale", ms: BLACK_FRIDAY_STARTS_AT_MS - 60_000, inHtml: true },
    { at: "during the sale", ms: BLACK_FRIDAY_STARTS_AT_MS + 60_000, inHtml: true },
    { at: "the moment it ends", ms: BLACK_FRIDAY_ENDS_AT_MS, inHtml: false },
    { at: "a week after", ms: BLACK_FRIDAY_ENDS_AT_MS + 7 * 24 * 3600_000, inHtml: false },
  ];

  it.each(moments)("is in the HTML $at: $inHtml", async ({ ms, inHtml }) => {
    vi.useFakeTimers({ now: ms, toFake: ["Date"] });
    const { SaleBanner } = await import("@/components/SaleBanner");
    const { FrontDoorUpgradeButton } = await import("@/components/FrontDoorUpgrade");

    const banner = renderToString(<SaleBanner />);
    const header = renderToString(<FrontDoorUpgradeButton />);

    expect(banner.includes("rp-sale-banner")).toBe(inHtml);
    expect(header.includes("rp-sale-only")).toBe(inHtml);
    expect(saleInlineScript() !== "").toBe(inHtml);
  });
});
