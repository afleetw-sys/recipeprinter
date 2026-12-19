// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import type { CustomerInfo } from "@revenuecat/purchases-js";
import { beforeEach, describe, expect, test, vi } from "vitest";
import { accessFor, type Ownership, type Place } from "@/lib/access/plans";
import { RECIPEPRINTER_STUDIO_ENTITLEMENT_ID, studioProductId } from "@/lib/studioProduct";

const track = vi.fn();
vi.mock("@/lib/analytics", () => ({ track: (...args: unknown[]) => track(...args) }));

const { useStudioGate } = await import("./studioGate");

/**
 * Monthly Studio's "you can switch plans or cancel" reminder after a
 * cookbook's download. Someone who paid once for a cookbook owns it for good,
 * so downloading it must never ask them to cancel anything, whatever else
 * they have; only a paying monthly Studio member finishing a book Studio
 * unlocked is reminded.
 */
type Plan = "monthly" | "annual" | "promotional" | "lapsing" | "addon" | "none";
function customer(plan: Plan): CustomerInfo | null {
  if (plan === "none") return null;
  const studio = {
    identifier: RECIPEPRINTER_STUDIO_ENTITLEMENT_ID,
    isActive: true,
    store: plan === "promotional" ? "promotional" : "stripe",
    productIdentifier: plan === "addon" ? "studio_addon_monthly" : studioProductId(plan === "annual" ? "annual" : "monthly"),
    willRenew: plan !== "lapsing",
    expirationDate: new Date(Date.now() + 86_400_000),
  };
  return { entitlements: { active: { [RECIPEPRINTER_STUDIO_ENTITLEMENT_ID]: studio }, all: {} } } as unknown as CustomerInfo;
}

const studio: Ownership = { plans: new Set(["studio"]), ownsTheme: () => false };
const nothing: Ownership = { plans: new Set(), ownsTheme: () => false };
const newBook: Place = { kind: "book", bought: false, grandfathered: false };
const oldUnbought: Place = { kind: "book", bought: false, grandfathered: true };
const boughtBook: Place = { kind: "book", bought: true };

function downloadAndClose(plan: Plan, place: Place, bookId = "book-1"): boolean {
  track.mockClear();
  const { result } = renderHook(() => useStudioGate());
  const { studioDone } = result.current.bind({
    access: accessFor(plan === "none" ? nothing : studio, place),
    cookbookMode: true,
    openUpgrade: vi.fn(),
    bookId,
    cookPilotUser: { uid: "cook-1" } as never,
    customerInfo: customer(plan),
    closeDialog: vi.fn(),
    showErrorToast: vi.fn(),
  });
  act(() => {
    studioDone.downloaded();
    studioDone.readyClosed();
  });
  return track.mock.calls.some(([event]) => event === "studio_done_prompt_shown");
}

beforeEach(() => window.localStorage.clear());

describe("Studio's reminder after a cookbook download", () => {
  test("a bought cookbook never reminds, whatever plan its owner has", () => {
    for (const plan of ["monthly", "annual", "promotional", "lapsing", "none"] as Plan[]) {
      expect(downloadAndClose(plan, boughtBook), plan).toBe(false);
    }
  });

  test("without a paying, renewing monthly Studio plan, no book reminds", () => {
    for (const plan of ["annual", "promotional", "lapsing", "none"] as Plan[]) {
      for (const place of [newBook, oldUnbought]) {
        expect(downloadAndClose(plan, place), plan).toBe(false);
      }
    }
  });

  test("monthly Studio finishing a book it unlocked is reminded, once", () => {
    expect(downloadAndClose("monthly", newBook)).toBe(true);
    expect(downloadAndClose("monthly", newBook)).toBe(false);
    window.localStorage.clear();
    expect(downloadAndClose("monthly", oldUnbought, "book-2")).toBe(true);
  });

  test("Studio added to Pro Annual is reminded too, offering to cancel the add-on", () => {
    expect(downloadAndClose("addon", newBook)).toBe(true);
    const { result } = renderHook(() => useStudioGate());
    const { studioDone } = result.current.bind({
      access: accessFor(studio, newBook),
      cookbookMode: true,
      openUpgrade: vi.fn(),
      bookId: "book-1",
      cookPilotUser: { uid: "cook-1" } as never,
      customerInfo: customer("addon"),
      closeDialog: vi.fn(),
      showErrorToast: vi.fn(),
    });
    expect(studioDone.addon).toBe(true);
  });
});
