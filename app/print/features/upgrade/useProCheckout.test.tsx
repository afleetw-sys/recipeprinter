// @vitest-environment jsdom
import { useState } from "react";
import { act, renderHook } from "@testing-library/react";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { holdsPlan } from "@/lib/access/plans";
import { ownershipFromCustomerInfo } from "@/lib/recipePrinterPurchases";
import { STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import { useProPurchase, type PlanChoice } from "@/lib/useProPurchase";
import { usePrintActions } from "@/app/print/features/print-button";
import { useProCheckout } from "./useProCheckout";

/**
 * Paying from the Print button carries on to the print. It reopened the
 * upgrade dialog instead (2026-12-17): the resumed print was the one from the
 * render the checkout started in, which still had the cook on the free plan.
 *
 * The real purchase, checkout and Print hooks run together here, with the lock
 * worked out from the purchase state on every render as the page does it. Only
 * RevenueCat's checkout and the stores are stand-ins.
 */
const { checkout, stores, printNow, showExport, deckReady } = vi.hoisted(() => ({
  checkout: vi.fn(),
  stores: { printPending: false, setPrintPending: (() => {}) as (pending: boolean) => void },
  printNow: vi.fn(),
  showExport: vi.fn(),
  deckReady: vi.fn(),
}));
vi.mock("@/lib/recipePrinterPurchases", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/recipePrinterPurchases")>()),
  loadStripeEarly: vi.fn(),
  purchaseRecipePrinterPro: checkout,
  purchaseRecipePrinterStudio: checkout,
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), truncateReason: String }));
vi.mock("@/app/print/state/stores", () => ({
  usePageDialogsStore: () => ({
    setCookbookInsteadOpen: vi.fn(),
    setCookbookJustPurchased: vi.fn(),
    cookbookJustPurchased: false,
    setShowCookbookPrintDialog: showExport,
  }),
  usePrintOutputStore: () => ({ ...stores, releasePrintPress: vi.fn(), printNow }),
  useProjectMetaStore: () => ({ meta: {} }),
  usePrintJobStore: () => ({ items: [] }),
  useBookSettingsStore: () => ({ template: "document", cardSize: "4x6", showPhoto: true, doubleSided: false, twoPerSheet: false }),
  useToastStore: () => ({ setToastTone: vi.fn(), setToastMessage: deckReady }),
}));

function customer(plan?: "pro" | "studio"): CustomerInfo {
  const active = plan
    ? { [plan]: { identifier: plan, isActive: true, willRenew: true, productIdentifier: `${plan}_monthly`, expirationDate: null } }
    : {};
  return { entitlements: { active, all: active } } as unknown as CustomerInfo;
}

const reopenDialog = vi.fn();

function usePage({ cookbook, recipeCount }: { cookbook: boolean; recipeCount: number }) {
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(customer());
  const [printPending, setPrintPending] = useState(false);
  Object.assign(stores, { printPending, setPrintPending });
  const owned = ownershipFromCustomerInfo(customerInfo);
  const cookPilotUser = { uid: "user-1", email: null } as never;
  const { proBusy, purchaseProAndContinue } = useProPurchase({
    customerInfo,
    setCustomerInfo,
    markCustomerInfoVerified: vi.fn(),
    cookPilotUser,
    showToast: vi.fn(),
    clearToast: vi.fn(),
    onFreshPurchase: vi.fn(),
  });
  usePrintActions({
    arrivedByHandoff: false,
    printBlocked: proBusy,
    cookbookMode: cookbook,
    choosePrintPrimary: vi.fn(),
    twoPerSheetOffered: false,
    handoffPhotosRef: { current: new Map() },
    handoffPassRef: { current: null },
    cookbookPurchaseBusy: false,
    proBusy,
    // An empty deck has nothing to measure, so it never reports ready.
    printLayoutReady: recipeCount > 0,
    recipeCount,
    cookbookLocked: cookbook && !holdsPlan(owned, "studio"),
    downloadSellsStudio: true,
    cookbookProjectId: "book-1",
    proLocked: !cookbook && !holdsPlan(owned, "pro"),
    purchaseCookbookAndContinue: vi.fn(),
    cookPilotUser,
    handleSaveProject: vi.fn(),
    proLockFeature: () => "card_size",
    openProUpgradeDialog: reopenDialog,
    activePreset: { id: "us-letter" } as never,
    offerMoreBeforePrint: () => false,
  });
  return useProCheckout({
    purchaseProAndContinue,
    proUpgradeTrigger: "print_button",
    setShowProUpgradeDialog: vi.fn(),
    proLockFeature: () => "card_size",
    cookPilotUser,
    autosaveEnabledForCurrentMode: false,
    handleSaveProject: vi.fn(),
  });
}

async function pay({ trigger, plan, cookbook = false, recipeCount = 1, cancelled = false }: {
  trigger: string; plan: Extract<PlanChoice, "pro" | "studio">; cookbook?: boolean; recipeCount?: number; cancelled?: boolean;
}) {
  // Checkout takes a while, as a person's does: it settles in a later task.
  checkout.mockImplementation(async () => {
    await new Promise((done) => setTimeout(done, 5));
    return { customerInfo: customer(cancelled ? undefined : plan), cancelled };
  });
  const { result } = renderHook(() => usePage({ cookbook, recipeCount }));
  await act(async () => {
    result.current("monthly", trigger, plan);
    await new Promise((done) => setTimeout(done, 30));
  });
  expect(checkout).toHaveBeenCalledTimes(1);
}

beforeEach(() => vi.clearAllMocks());

describe("after paying from a locked Print or Download", () => {
  test.each([
    { what: "Pro from Print", trigger: "print_button", plan: "pro" as const, then: printNow },
    { what: "Studio from Print", trigger: "print_button", plan: "studio" as const, then: printNow },
    { what: "Studio from a cookbook's Download", trigger: STUDIO_TRIGGERS.download, plan: "studio" as const, cookbook: true, then: showExport },
    { what: "Studio from an empty cookbook's Download", trigger: STUDIO_TRIGGERS.download, plan: "studio" as const, cookbook: true, recipeCount: 0, then: showExport },
  ])("$what carries on once, and never reopens the dialog", async ({ then, ...purchase }) => {
    await pay(purchase);
    expect(reopenDialog).not.toHaveBeenCalled();
    expect(then).toHaveBeenCalledTimes(1);
  });

  test("nothing prints when checkout is cancelled or began somewhere else", async () => {
    await pay({ trigger: "print_button", plan: "pro", cancelled: true });
    checkout.mockClear();
    await pay({ trigger: "add_more_recipes", plan: "pro" });
    expect(printNow).not.toHaveBeenCalled();
    expect(reopenDialog).not.toHaveBeenCalled();
  });
});
