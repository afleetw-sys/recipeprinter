// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import type { PublicGift } from "@/lib/gift";

const auth = vi.hoisted(() => ({ user: null as null | { uid: string }, ready: true }));
const peek = vi.hoisted(() => ({ gift: null as PublicGift | null }));

vi.mock("@/components/SiteHeader", () => ({ SiteHeader: () => null }));
vi.mock("@/components/SiteFooter", () => ({ SiteFooter: () => null }));
vi.mock("@/components/CookPilotAuth", () => ({
  useCookPilotAuth: () => auth,
  CookPilotLoginDialog: () => null,
}));
vi.mock("@/lib/useSiteOrigin", () => ({ useSiteOrigin: () => "http://localhost" }));
vi.mock("@/lib/analytics", () => ({ track: () => {} }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }) }));
vi.mock("@/lib/gift", () => ({
  peekGift: async () => ({ ok: true, gift: peek.gift }),
  redeemGift: vi.fn(),
  rememberPendingGift: vi.fn(),
  takePendingGift: () => null,
}));

import { RedeemPage } from "./RedeemPage";

afterEach(cleanup);

/**
 * A gift that's already been redeemed (or refunded) never offers to be
 * redeemed again. /redeem ignored the lookup's `redeemable`, so coming back to
 * a gift's link after redeeming it (Back from the homepage, or the link again)
 * showed the gift as new, with a Redeem button (Amelia, 2026-12-02).
 *
 * Both gifts, signed in and out; and a gift still to redeem keeps its button,
 * so the rule is about the gift, not the page.
 */
test("a gift link offers Redeem only while the gift can still be redeemed", async () => {
  const wrong: string[] = [];
  for (const kind of ["pro_year", "cookbook"] as const) {
    for (const signedIn of [false, true]) {
      for (const redeemable of [true, false]) {
        auth.user = signedIn ? { uid: "someone" } : null;
        peek.gift = { kind, fromName: "Gigi", toName: "June", design: "classic", message: null, redeemable };
        render(<RedeemPage initialCode="ABCD2345" />);
        // The page shows nothing but a spinner until the gift is in.
        await screen.findByRole("heading", { level: 1 });
        const offered = screen.queryAllByRole("button", { name: /redeem/i }).length > 0;
        if (offered !== redeemable) {
          wrong.push(`${kind}, ${signedIn ? "signed in" : "signed out"}, redeemable ${redeemable}: Redeem ${offered ? "offered" : "missing"}`);
        }
        cleanup();
      }
    }
  }
  expect(wrong).toEqual([]);
});
