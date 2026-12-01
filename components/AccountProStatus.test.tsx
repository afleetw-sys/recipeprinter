// @vitest-environment jsdom
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { User } from "firebase/auth";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { clearImportsUnlimited, importsKnownUnlimited, markImportsUnlimited } from "@/lib/importMeter";

/**
 * Settings knowing the plan is what the import count must follow: a Pro
 * member was told "10 free recipe imports every 30 days" in the account menu
 * (2026-11-30, on a phone that hadn't opened /print), because only /print, a
 * purchase or the import server ever told the count that the account is Pro.
 * The same rule /print has: Pro known switches the count off, and a live
 * answer of "not Pro" switches it back on.
 */

const live = vi.hoisted(() => ({ result: null as CustomerInfo | Error | null }));

vi.mock("@/lib/recipePrinterPurchases", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/recipePrinterPurchases")>();
  return {
    ...actual,
    loadRecipePrinterCustomerInfo: vi.fn(async () => {
      if (live.result instanceof Error) throw live.result;
      return live.result;
    }),
  };
});
vi.mock("@/lib/recipePrinterUserProfile", () => ({
  loadRecipePrinterUserProfile: vi.fn(async () => ({ mirroredEntitlements: null, syncedAtMs: null })),
}));
vi.mock("@/lib/useProPurchase", () => ({
  useProPurchase: () => ({ proBusy: false, purchaseProAndContinue: vi.fn() }),
}));

import { AccountProStatus } from "@/components/AccountProStatus";

function customerInfo(pro: boolean): CustomerInfo {
  const entitlement = {
    identifier: "pro",
    isActive: true,
    willRenew: true,
    productIdentifier: "pro_annual",
    expirationDate: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
  };
  return {
    entitlements: { all: pro ? { pro: entitlement } : {}, active: pro ? { pro: entitlement } : {} },
    managementURL: null,
    subscriptionsByProductIdentifier: {},
  } as unknown as CustomerInfo;
}

const user = { uid: "u1", getIdToken: async () => "t" } as unknown as User;

beforeEach(() => {
  // The plan cards' segmented control measures itself; jsdom has no observer.
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  localStorage.clear();
  clearImportsUnlimited();
});
afterEach(cleanup);

describe("Settings and the free-import count", () => {
  it.each([
    { plan: "a Pro member", before: false, answer: customerInfo(true), unlimited: true },
    { plan: "an account whose Pro has ended", before: true, answer: customerInfo(false), unlimited: false },
  ])("tells the count about $plan", async ({ before, answer, unlimited }) => {
    if (before) markImportsUnlimited();
    live.result = answer;
    render(<AccountProStatus user={user} />);
    await waitFor(() => expect(importsKnownUnlimited()).toBe(unlimited));
  });

  it("leaves the count alone when the plan couldn't be read", async () => {
    markImportsUnlimited();
    live.result = new Error("offline");
    render(<AccountProStatus user={user} />);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(importsKnownUnlimited()).toBe(true);
  });
});
