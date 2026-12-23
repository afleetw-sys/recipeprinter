import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  markPostPrintDialogShown,
  offerBeforePrint,
  POST_PRINT_DIALOG_STORAGE_KEY,
  resetPostPrintDialogForTest,
  shouldShowPostPrintDialog,
} from "@/lib/postPrintDialog";

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
  removeItem(key: string) { this.values.delete(key); }
}

let memory: MemoryStorage;

beforeEach(() => {
  resetPostPrintDialogForTest();
  memory = new MemoryStorage();
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { localStorage: memory },
  });
});

afterEach(() => {
  Reflect.deleteProperty(globalThis, "window");
});

describe("post-print dialog", () => {
  it("shows the first time", () => {
    expect(shouldShowPostPrintDialog()).toBe(true);
  });

  it("stops showing once marked shown", () => {
    void markPostPrintDialogShown();
    expect(memory.getItem(POST_PRINT_DIALOG_STORAGE_KEY)).toBe("1");
    expect(shouldShowPostPrintDialog()).toBe(false);
  });

  it("shows once per page when storage is unreadable, rather than never", () => {
    Reflect.deleteProperty(globalThis, "window");
    expect(shouldShowPostPrintDialog()).toBe(true);
    void markPostPrintDialogShown();
    expect(shouldShowPostPrintDialog()).toBe(false);
  });
});

describe("offering it before a print", () => {
  const free = { cookbookMode: false, planKnown: true, hasPro: false, proLocked: false, paywallSeen: false, account: "unseen" } as const;

  it("asks a free cook printing cards, signed in or out", () => {
    expect(offerBeforePrint(free)).toBe(true);
    expect(offerBeforePrint({ ...free, account: "signed_out" })).toBe(true);
  });

  it("never asks a paid plan, a cookbook, or a print the Pro dialog is about to stop", () => {
    expect(offerBeforePrint({ ...free, hasPro: true })).toBe(false);
    expect(offerBeforePrint({ ...free, cookbookMode: true })).toBe(false);
    expect(offerBeforePrint({ ...free, proLocked: true })).toBe(false);
  });

  // Several recipes on a free plan is a Pro lock, so Print opens the Pro dialog.
  it.each(
    (["free", "pro", "studio"] as const).flatMap((plan) =>
      [false, true].flatMap((paywallSeen) => [1, 3].map((recipes) => ({ plan, paywallSeen, recipes }))),
    ),
  )("$plan, paywall seen: $paywallSeen, $recipes recipe(s)", ({ plan, paywallSeen, recipes }) => {
    const hasPro = plan !== "free";
    const press = { ...free, hasPro, paywallSeen, proLocked: !hasPro && recipes > 1 };
    const asks = plan === "free" && !paywallSeen && recipes === 1;
    expect(offerBeforePrint(press)).toBe(asks);
    expect(offerBeforePrint({ ...press, account: "signed_out" })).toBe(asks);
  });

  it("a print let through for a paywall leaves the one showing unspent", () => {
    expect(offerBeforePrint({ ...free, paywallSeen: true })).toBe(false);
    expect(offerBeforePrint(free)).toBe(true);
  });

  it("lets the print through while the plan loads: a member not known yet reads as free", () => {
    expect(offerBeforePrint({ ...free, planKnown: false })).toBe(false);
    expect(offerBeforePrint({ ...free, planKnown: false, account: "signed_out" })).toBe(false);
  });

  it("lets the print through while the account is read, and once the account has seen it", () => {
    expect(offerBeforePrint({ ...free, account: "reading" })).toBe(false);
    expect(offerBeforePrint({ ...free, account: "seen" })).toBe(false);
  });

  it("asks once: shown on this browser, the next press prints", () => {
    void markPostPrintDialogShown();
    expect(offerBeforePrint(free)).toBe(false);
    expect(offerBeforePrint({ ...free, account: "signed_out" })).toBe(false);
  });
});
