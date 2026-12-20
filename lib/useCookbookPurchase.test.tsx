// @vitest-environment jsdom
import { FULL_PRICE_COOKBOOK_OFFER } from "@/lib/cookbookProduct";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { User } from "firebase/auth";
import { afterEach, describe, expect, test, vi } from "vitest";
import { useCookbookPurchase } from "./useCookbookPurchase";

/**
 * A cookbook is only sold to an account.
 *
 * A signed-out purchase was recorded against an anonymous RevenueCat id and
 * meant to reach the account on a TRANSFER event at sign-in. Signing up turns
 * that id into an alias instead, which sends no TRANSFER, so the buyer signed
 * in to "We couldn't find this cookbook on your account" with no way to pay
 * again (a customer report, 2026-10-31). Signed out, Buy now asks for sign-in
 * and never opens checkout. Signed in, checkout is always the account's own
 * id: just after sign-in (or when linking failed) the session is still the
 * guest id, and buying there is the same lost purchase.
 */

const { purchaseRecipePrinterCookbook, unlockPartnerCookbooks, waitForServerCookbookUnlock } = vi.hoisted(() => ({
  purchaseRecipePrinterCookbook: vi.fn(),
  unlockPartnerCookbooks: vi.fn(),
  waitForServerCookbookUnlock: vi.fn(() => Promise.resolve(true)),
}));
vi.mock("@/lib/partner", () => ({ unlockPartnerCookbooks }));
vi.mock("@/lib/recipePrinterPurchases", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/recipePrinterPurchases")>()),
  purchaseRecipePrinterCookbook,
}));
vi.mock("@/lib/cookbookUnlocks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/cookbookUnlocks")>()),
  loadCookbookProjectUnlock: vi.fn().mockResolvedValue(false),
  waitForServerCookbookUnlock,
}));
vi.mock("@/lib/analytics", () => ({ track: vi.fn(), truncateReason: (e: unknown) => String(e) }));

function setup(cookPilotUser: User | null, isPartner: boolean | null = false, downloadsEveryBook = false) {
  const onSignInRequired = vi.fn();
  const hook = renderHook(() =>
    useCookbookPurchase({
      cookPilotUser,
      cookbookMode: true,
      projectId: "book-1",
      offer: FULL_PRICE_COOKBOOK_OFFER,
      isPartner,
      downloadsEveryBook,
      showToast: vi.fn(),
      clearToast: vi.fn(),
      onFreshPurchase: vi.fn(),
      onCookbookGranted: vi.fn(),
      onSignInRequired,
      linkCustomer: vi.fn().mockResolvedValue(null),
    }),
  );
  return { ...hook, onSignInRequired };
}

afterEach(() => {
  purchaseRecipePrinterCookbook.mockReset();
  unlockPartnerCookbooks.mockReset();
  waitForServerCookbookUnlock.mockReset().mockResolvedValue(true);
  window.localStorage.clear();
});

describe("useCookbookPurchase", () => {
  test("checkout needs an account: signed out asks for sign-in, signed in buys as the account", async () => {
    const signedOut = setup(null);
    const onUnlocked = vi.fn();
    await act(() => signedOut.result.current.purchaseCookbookAndContinue(onUnlocked));
    expect(purchaseRecipePrinterCookbook).not.toHaveBeenCalled();
    expect(signedOut.onSignInRequired).toHaveBeenCalledTimes(1);
    expect(onUnlocked).not.toHaveBeenCalled();

    purchaseRecipePrinterCookbook.mockResolvedValue({ cancelled: false });
    const signedIn = setup({ uid: "uid-1", email: "cook@example.com" } as User);
    await act(() => signedIn.result.current.purchaseCookbookAndContinue(onUnlocked));
    expect(purchaseRecipePrinterCookbook).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "uid-1", projectId: "book-1" }),
    );
    expect(signedIn.onSignInRequired).not.toHaveBeenCalled();
    expect(onUnlocked).toHaveBeenCalledWith(true);
  });

  // Buy & download went straight from checkout to the PDF route, which reads
  // only the unlock RevenueCat's webhook writes, seconds to a minute later. It
  // answered "We couldn't find this cookbook on your account" to someone who
  // had just paid (Amelia, 2026-12-08). A download after buying now waits for
  // the server's unlock; one that wasn't just bought here never waits.
  test("a download straight after buying waits for the server's unlock", async () => {
    let landUnlock: (landed: boolean) => void = () => undefined;
    waitForServerCookbookUnlock.mockReturnValue(
      new Promise<boolean>((resolve) => {
        landUnlock = resolve;
      }),
    );

    const notBought = setup({ uid: "uid-1", email: null } as User);
    await expect(notBought.result.current.cookbookAccessReady()).resolves.toBe(true);
    expect(waitForServerCookbookUnlock).not.toHaveBeenCalled();
    notBought.unmount();

    purchaseRecipePrinterCookbook.mockResolvedValue({ cancelled: false });
    const buyer = setup({ uid: "uid-1", email: null } as User);
    await act(() => buyer.result.current.purchaseCookbookAndContinue(vi.fn()));
    expect(waitForServerCookbookUnlock).toHaveBeenCalledWith("uid-1", "book-1", expect.any(Number));

    let ready = false;
    const readiness = buyer.result.current.cookbookAccessReady().then((value) => {
      ready = value;
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(ready).toBe(false);

    landUnlock(true);
    await readiness;
    expect(ready).toBe(true);
  });

  // A partner's new book sat on "Preparing…" forever: the unlock's own state
  // change re-ran its effect, which cancelled the unlock it had just started.
  test("a partner's book is unlocked from the start, and a download waits for the server's answer", async () => {
    const outcomes = [
      { server: () => Promise.resolve({ ok: true }), ready: true },
      { server: () => Promise.resolve({ ok: false, reason: "not_partner" }), ready: false },
      { server: () => Promise.reject(new Error("offline")), ready: false },
    ] as const;
    for (const outcome of outcomes) {
      window.localStorage.clear();
      unlockPartnerCookbooks.mockReset();
      unlockPartnerCookbooks.mockImplementation(outcome.server);
      const partner = setup({ uid: "partner-1", email: null } as User, true);
      expect(partner.result.current.cookbookAccessStatus).toBe("unlocked");
      await waitFor(() => expect(unlockPartnerCookbooks).toHaveBeenCalled());
      await expect(partner.result.current.cookbookAccessReady()).resolves.toBe(outcome.ready);
      expect(partner.result.current.cookbookAccessStatus).toBe("unlocked");
      partner.unmount();
    }
  });

  test("Studio downloads a book it never bought, without recording an unlock, and only while it lasts", async () => {
    const studio = setup({ uid: "studio-1", email: null } as User, false, true);
    await waitFor(() => expect(studio.result.current.cookbookAccessStatus).toBe("locked"));
    expect(studio.result.current.cookbookLocked).toBe(false);
    await expect(studio.result.current.cookbookAccessReady()).resolves.toBe(true);
    expect(unlockPartnerCookbooks).not.toHaveBeenCalled();
    expect(purchaseRecipePrinterCookbook).not.toHaveBeenCalled();
    studio.unmount();
    const ended = setup({ uid: "studio-1", email: null } as User, false, false);
    await waitFor(() => expect(ended.result.current.cookbookLocked).toBe(true));
    ended.unmount();
  });
});
