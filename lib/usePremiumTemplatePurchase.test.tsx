// @vitest-environment jsdom
import { afterEach, describe, expect, test, vi } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import type { User } from "firebase/auth";
import { usePremiumTemplatePurchase } from "./usePremiumTemplatePurchase";

const { identifyRecipePrinterCustomer, recipePrinterCustomerId } = vi.hoisted(() => ({
  identifyRecipePrinterCustomer: vi.fn(),
  recipePrinterCustomerId: vi.fn(),
}));
vi.mock("@/lib/recipePrinterPurchases", () => ({
  hasTemplateEntitlement: () => false,
  identifyRecipePrinterCustomer,
  loadRecipePrinterCustomerInfo: vi.fn().mockResolvedValue(null),
  recipePrinterCustomerId,
  syncRecipePrinterCustomerAttributes: vi.fn().mockResolvedValue(undefined),
  proEntitlementEndsAt: () => null,
}));

afterEach(() => {
  identifyRecipePrinterCustomer.mockReset();
  recipePrinterCustomerId.mockReset();
});

describe("reading what a cook owns before there's anything to print", () => {
  // A partner's brand-new cookbook showed "Buy & download" until its first
  // recipe: with nothing to print, RevenueCat was never asked, so the book
  // couldn't learn the cook was a partner.
  test("an empty cookbook reads a signed-in cook's purchases; signed out, nothing is read", async () => {
    identifyRecipePrinterCustomer.mockResolvedValue({ customerInfo: null });
    recipePrinterCustomerId.mockResolvedValue("anon-1");
    const cases = [
      { user: { uid: "cook-1" } as User, status: "ok" },
      { user: null, status: "idle" },
    ] as const;
    for (const { user, status } of cases) {
      const hook = renderHook(() =>
        usePremiumTemplatePurchase({
          items: [],
          cookPilotUser: user,
          cookPilotAuthReady: true,
          template: "classic",
          readWhenEmpty: true,
        }),
      );
      await waitFor(() => expect(hook.result.current.customerInfoStatus).toBe(status));
      hook.unmount();
    }
    expect(identifyRecipePrinterCustomer).toHaveBeenCalledWith("cook-1");
    expect(recipePrinterCustomerId).not.toHaveBeenCalled();
  });
});
