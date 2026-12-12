// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { peekProUpgradeIntent, rememberProUpgradeIntent, takeProUpgradeIntent } from "@/lib/proUpgradeIntent";

/**
 * A plan chosen signed out, then a trip to Mail for the sign-in code, often
 * back in a new tab: the dialog reopens from `peekProUpgradeIntent` and the
 * checkout runs from `takeProUpgradeIntent`. Both must name the same plan, or
 * the dialog shows one plan while checkout sells the other.
 */
describe("a plan waiting on sign-in", () => {
  beforeEach(() => localStorage.clear());

  it.each(["pro", "studio"] as const)("reopens on the %s plan it will check out", (plan) => {
    rememberProUpgradeIntent("pricing_page", "monthly", plan);
    const reopened = peekProUpgradeIntent();
    const checkedOut = takeProUpgradeIntent();
    expect(reopened?.plan).toBe(plan);
    expect(checkedOut?.plan).toBe(plan);
  });
});
