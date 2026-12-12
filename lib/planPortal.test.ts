// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/recipePrinterPurchases", () => ({
  authenticatedProManagementUrl: vi.fn(async () => ({ kind: "url", url: "https://billing.example/portal" })),
}));

import { openPlanPortal } from "@/lib/planPortal";
import { PRO_CHANGED_EVENT } from "@/lib/proWelcome";

function setVisibility(state: "visible" | "hidden") {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
  document.dispatchEvent(new Event("visibilitychange"));
}

/**
 * A plan changed in the billing portal's tab (Pro → Studio, a cancel, a
 * switch of period) happens where this page can't see it. Coming back must
 * read the plan again, and keep reading for a little while, because
 * RevenueCat hears of the change from Stripe some seconds after the portal
 * shows it done. The page must never need a manual reload.
 */
describe("coming back from the billing portal", () => {
  let reads = 0;
  // Each test starts hours after the last, past any watch it started (half an hour).
  let clock = Date.UTC(2027, 0, 1);
  const onChanged = () => reads++;

  beforeEach(() => {
    vi.useFakeTimers();
    clock += 2 * 60 * 60_000;
    vi.setSystemTime(clock);
    setVisibility("visible");
    reads = 0;
    window.addEventListener(PRO_CHANGED_EVENT, onChanged);
    vi.spyOn(window, "open").mockReturnValue({ location: { href: "" }, opener: window, close() {} } as unknown as Window);
  });
  afterEach(() => {
    window.removeEventListener(PRO_CHANGED_EVENT, onChanged);
    setVisibility("visible");
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("reads the plan again on return, and again while RevenueCat catches up", async () => {
    await openPlanPortal({ getIdToken: async () => "token", fallbackUrl: null });
    setVisibility("hidden");
    expect(reads).toBe(0);

    setVisibility("visible");
    expect(reads).toBe(1);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reads).toBeGreaterThan(1);

    // Every later return reads it too (the portal is often visited twice).
    const before = reads;
    setVisibility("hidden");
    setVisibility("visible");
    expect(reads).toBe(before + 1);
  });

  it("doesn't read anything when the portal never opened", async () => {
    const purchases = await import("@/lib/recipePrinterPurchases");
    vi.mocked(purchases.authenticatedProManagementUrl).mockResolvedValueOnce({ kind: "no-subscription" } as never);
    await openPlanPortal({ getIdToken: async () => "token", fallbackUrl: null });
    setVisibility("hidden");
    setVisibility("visible");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(reads).toBe(0);
  });
});
