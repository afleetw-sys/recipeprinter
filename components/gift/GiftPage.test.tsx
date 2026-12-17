// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

/* A gift chosen while signed out goes on to checkout once sign-in finishes,
   whichever way sign-in happens: the popup (computers) returns to the same
   page, the redirect (phones) reloads it with the gift saved. Before the fix
   both stopped at a filled-in form (Amelia, 2026-12-01: "after signing in
   nothing happens").

   Mocked: auth, the RevenueCat purchase, and what only paints. Real: the page,
   its effects, and the saved-gift handoff in lib/gift. */

const authStore = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let state: { user: unknown; ready: boolean } = { user: null, ready: true };
  return {
    get: () => state,
    set(next: Partial<typeof state>) {
      state = { ...state, ...next };
      listeners.forEach((listener) => listener());
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
});

vi.mock("@/components/CookPilotAuth", async () => {
  const react = await import("react");
  return {
    useCookPilotAuth: () => react.useSyncExternalStore(authStore.subscribe, authStore.get, authStore.get),
    // Stands in for the sign-in dialog: one press is a finished sign-in.
    CookPilotLoginDialog: ({ onAuthenticated }: { onAuthenticated?: () => void }) =>
      createElement("button", { type: "button", onClick: () => onAuthenticated?.() }, "Finish sign-in"),
  };
});
vi.mock("@/components/SiteHeader", () => ({ SiteHeader: () => null }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("@/lib/analytics", () => ({ track: vi.fn() }));
vi.mock("@/lib/visitorCurrency", () => ({ useVisitorPrices: () => ({ label: (price: string) => price }) }));

const purchases = vi.hoisted(() => ({
  identifyRecipePrinterCustomer: vi.fn(async () => undefined),
  // Cancelled, so the page stops at checkout rather than waiting for a webhook.
  purchaseRecipePrinterGift: vi.fn(async () => ({ cancelled: true })),
}));
vi.mock("@/lib/recipePrinterPurchases", () => purchases);

vi.mock("@/lib/gift", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/gift")>()),
  myGifts: vi.fn(async () => []),
  waitForGift: vi.fn(async () => null),
}));

import { GiftPage } from "@/components/gift/GiftPage";
import { rememberPendingGift } from "@/lib/gift";
import { track } from "@/lib/analytics";

const alice = { uid: "alice", email: "alice@example.com", displayName: "Alice", isAnonymous: false };

afterEach(() => {
  cleanup();
  authStore.set({ user: null });
  purchases.purchaseRecipePrinterGift.mockClear();
  vi.mocked(track).mockClear();
  window.sessionStorage.clear();
});

describe("a gift chosen signed out", () => {
  it.each(["popup", "redirect"] as const)("goes on to checkout after sign-in (%s)", async (signIn) => {
    if (signIn === "popup") {
      render(createElement(GiftPage));
      fireEvent.change(screen.getByPlaceholderText("Their name"), { target: { value: "Grandma June" } });
      fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Amelia" } });
      fireEvent.click(screen.getByRole("button", { name: /^Gift a Cookbook for/ }));
      // Signed out: sign-in opens, and nothing is bought yet.
      expect(screen.getByRole("button", { name: "Finish sign-in" })).toBeTruthy();
      expect(purchases.purchaseRecipePrinterGift).not.toHaveBeenCalled();
      // Signing in: the account arrives (the dialog goes as it does).
      act(() => authStore.set({ user: alice }));
    } else {
      // What the page saved before the phone left for the sign-in redirect.
      rememberPendingGift({ action: "buy", kind: "studio_2mo", toName: "Grandma June", fromName: "Amelia" });
      // The page comes back from the redirect; the account arrives after it loads.
      render(createElement(GiftPage));
      act(() => authStore.set({ user: alice }));
    }

    await waitFor(() => expect(purchases.purchaseRecipePrinterGift).toHaveBeenCalledTimes(1));
    expect(purchases.purchaseRecipePrinterGift).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "alice", kind: "studio_2mo", toName: "Grandma June", fromName: "Amelia" }),
    );
  });
});

/* A gift sale is a sale of the product it gives. It was logged as
   "gift_cookbook" / "gift_pro_year", so every chart of cookbook (or Pro)
   purchases read a gift as a lost sale (2026-12-04). Each gift kind's checkout
   events carry its everyday product, flagged `gift`. */
describe("a gift's purchase events", () => {
  it.each([
    ["studio_2mo", { product: "studio" }],
    ["pro_year", { product: "pro", cycle: "annual" }],
  ] as const)("count a %s gift under its everyday product", async (kind, expected) => {
    purchases.purchaseRecipePrinterGift.mockResolvedValueOnce({ cancelled: false } as never);
    authStore.set({ user: alice });
    const { container } = render(createElement(GiftPage));
    fireEvent.click(container.querySelector(`input[name="gift-kind"][value="${kind}"]`)!);
    fireEvent.change(screen.getByPlaceholderText("Their name"), { target: { value: "Grandma June" } });
    fireEvent.change(screen.getByPlaceholderText("Your name"), { target: { value: "Amelia" } });
    fireEvent.click(screen.getByRole("button", { name: /^Gift a (Cookbook|Year of Pro) for/ }));

    await waitFor(() => expect(vi.mocked(track)).toHaveBeenCalledWith("purchase_completed", expect.anything()));
    for (const name of ["purchase_started", "purchase_completed"] as const) {
      expect(vi.mocked(track)).toHaveBeenCalledWith(name, { ...expected, gift: true, customerId: "alice" });
    }
  });
});
