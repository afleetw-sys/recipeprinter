// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { User } from "firebase/auth";
import {
  forgetImportPackIntent,
  importPackPending,
  PENDING_PACK_MS,
  takeImportPackIntent,
  useImportPackPurchase,
} from "@/lib/useImportPackPurchase";
import { offersImportPack } from "@/lib/importPackProduct";
import { IMPORT_LIMIT_TRIGGER } from "@/lib/proUpgradeCopy";

/**
 * Buying an import pack (docs/import-packs.md). The imports are the server's
 * to give (CookPilot's webhook); this hook buys as the account, waits for them
 * to show, and never sells a second pack while the first is on its way.
 * RevenueCat and the meter are mocks: never a real checkout or import.
 */
const meter = vi.hoisted(() => ({
  extra: { left: 0, onAccount: false } as { left: number; onAccount: boolean; packsBought?: number },
  landed: true,
}));
const { track, purchase, wait } = vi.hoisted(() => ({
  track: vi.fn(),
  purchase: vi.fn(),
  wait: vi.fn(),
}));
vi.mock("@/lib/analytics", () => ({ track, truncateReason: (e: unknown) => String(e) }));
vi.mock("@/lib/recipePrinterPurchases", () => ({ purchaseRecipePrinterImportPack: purchase }));
vi.mock("@/lib/importMeter", () => ({
  refreshImportUsage: vi.fn(async () => undefined),
  rememberedExtraImports: () => meter.extra,
  subscribeImportUsage: () => () => {},
  waitForExtraImports: wait,
}));

const user = { uid: "u1", email: "cook@example.test" } as unknown as User;

function setup(signedIn: User | null = user) {
  const onDone = vi.fn();
  const notify = vi.fn();
  const notifyError = vi.fn();
  const hook = renderHook(({ who }: { who: User | null }) =>
    useImportPackPurchase({ user: who, trigger: "import_limit", price: "$2.99", onDone, notify, notifyError }),
    { initialProps: { who: signedIn } },
  );
  return { hook, onDone, notify, notifyError };
}

beforeEach(() => {
  meter.extra = { left: 0, onAccount: false, packsBought: 0 };
  purchase.mockResolvedValue({ cancelled: false });
  wait.mockImplementation(async (atLeast: number) => {
    meter.extra = { ...meter.extra, left: atLeast };
    return true;
  });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  window.localStorage.clear();
});

const events = () => track.mock.calls.map(([name, props]) => [name, props]);

describe("buying an import pack", () => {
  test("bought as the account, tracked from the import limit door, and done once the imports show", async () => {
    meter.extra = { left: 3, onAccount: false, packsBought: 1 };
    const { hook, onDone, notify } = setup();
    await act(async () => hook.result.current.onBuy());
    expect(purchase).toHaveBeenCalledWith({ userId: "u1", email: "cook@example.test" });
    // Waits for what was there plus this pack.
    expect(wait).toHaveBeenCalledWith(28, expect.any(Number));
    const door = { product: "import_pack", trigger: "import_limit", customerId: "u1", packsBefore: 1 };
    expect(events()).toEqual([
      ["import_pack_clicked", { trigger: "import_limit", signedIn: true, onAccount: false }],
      ["purchase_started", door],
      ["purchase_completed", door],
      ["import_pack_credited", { landed: true, waitedMs: expect.any(Number) }],
    ]);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(notify).toHaveBeenCalledTimes(1);
    expect(hook.result.current.pending).toBe(false);
    expect(importPackPending()).toBe(false);
  });

  test("a slow webhook: still on its way, for a fresh dialog too, so it can't be bought twice", async () => {
    wait.mockResolvedValue(false);
    const { hook, notify } = setup();
    await act(async () => hook.result.current.onBuy());
    expect(track).toHaveBeenCalledWith("import_pack_credited", { landed: false, waitedMs: expect.any(Number) });
    expect(notify).toHaveBeenCalledTimes(1);
    expect(hook.result.current.pending).toBe(true);
    cleanup();
    const again = setup();
    expect(again.hook.result.current.pending).toBe(true);

    // Once the imports show, the marker goes.
    meter.extra = { left: 25, onAccount: false };
    expect(importPackPending()).toBe(false);
  });

  test("a pack that never shows stops blocking after its window", () => {
    window.localStorage.setItem("recipeprinter:import-pack-pending:v1", JSON.stringify({ at: 1_000, atLeast: 25 }));
    expect(importPackPending(1_000 + PENDING_PACK_MS - 1)).toBe(true);
    expect(importPackPending(1_000 + PENDING_PACK_MS + 1)).toBe(false);
  });

  test("cancelled checkout: nothing pending, dialog left open", async () => {
    purchase.mockResolvedValue({ cancelled: true });
    const { hook, onDone } = setup();
    await act(async () => hook.result.current.onBuy());
    expect(events().map(([name]) => name)).toEqual(["import_pack_clicked", "purchase_started", "purchase_cancelled"]);
    expect(onDone).not.toHaveBeenCalled();
    expect(hook.result.current.pending).toBe(false);
    expect(wait).not.toHaveBeenCalled();
  });

  test("a failed checkout is recorded and said, and nothing is pending", async () => {
    purchase.mockRejectedValue(new Error("card declined"));
    const { hook, onDone, notifyError } = setup();
    await act(async () => hook.result.current.onBuy());
    expect(track).toHaveBeenCalledWith("purchase_failed", expect.objectContaining({ product: "import_pack", trigger: "import_limit", reason: expect.stringContaining("card declined") }));
    expect(notifyError).toHaveBeenCalledTimes(1);
    expect(onDone).not.toHaveBeenCalled();
    expect(hook.result.current.pending).toBe(false);
    expect(hook.result.current.busy).toBe(false);
  });

  test("pressed twice: one checkout", async () => {
    let finish!: (v: { cancelled: boolean }) => void;
    purchase.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { hook } = setup();
    await act(async () => {
      hook.result.current.onBuy();
      hook.result.current.onBuy();
    });
    await act(async () => finish({ cancelled: false }));
    expect(purchase).toHaveBeenCalledTimes(1);
  });

  test("signed out: nothing is bought until the account is there; then checkout, unless it already has imports", async () => {
    const { hook } = setup(null);
    act(() => hook.result.current.onBuy());
    expect(track).toHaveBeenCalledWith("import_pack_clicked", { trigger: "import_limit", signedIn: false, onAccount: false });
    expect(purchase).not.toHaveBeenCalled();
    await act(async () => hook.rerender({ who: user }));
    await vi.waitFor(() => expect(purchase).toHaveBeenCalledTimes(1));

    cleanup();
    vi.clearAllMocks();
    // The account had bought imports all along: none sold, dialog closed.
    const second = setup(null);
    act(() => second.hook.result.current.onBuy());
    meter.extra = { left: 9, onAccount: false };
    await act(async () => second.hook.rerender({ who: user }));
    await vi.waitFor(() => expect(second.onDone).toHaveBeenCalledTimes(1));
    expect(second.notify).toHaveBeenCalledTimes(1);
    expect(purchase).not.toHaveBeenCalled();
  });

  test("a phone's sign-in reloads the page: the press survives it, and closing the dialog drops it", async () => {
    const first = setup(null);
    act(() => first.hook.result.current.onBuy());
    // The redirect: this page is gone, a new one loads signed in.
    cleanup();
    setup(user);
    await vi.waitFor(() => expect(purchase).toHaveBeenCalledTimes(1));

    cleanup();
    vi.clearAllMocks();
    const second = setup(null);
    act(() => second.hook.result.current.onBuy());
    forgetImportPackIntent();
    cleanup();
    setup(user);
    await act(async () => undefined);
    expect(purchase).not.toHaveBeenCalled();

    // A stale press never starts a checkout.
    window.localStorage.setItem("recipeprinter:import-pack-after-signin:v1", JSON.stringify({ at: 1_000 }));
    expect(takeImportPackIntent(1_000 + 31 * 60_000)).toBe(false);
  });

  test("Settings never starts a checkout pressed in the dialog, and leaves the press for the dialog", async () => {
    const first = setup(null);
    act(() => first.hook.result.current.onBuy());
    cleanup();
    renderHook(() =>
      useImportPackPurchase({
        user,
        trigger: "account_settings",
        price: "$2.99",
        onDone: vi.fn(),
        notify: vi.fn(),
        notifyError: vi.fn(),
        resumesAfterSignIn: false,
      }),
    );
    await act(async () => undefined);
    expect(purchase).not.toHaveBeenCalled();
    expect(takeImportPackIntent()).toBe(true);
  });

  test("signed out, the account's imports are said only while signed out", () => {
    meter.extra = { left: 0, onAccount: true };
    expect(setup(null).hook.result.current.onAccount).toBe(true);
    cleanup();
    expect(setup(user).hook.result.current.onAccount).toBe(false);
  });
});

describe("which dialogs offer a pack", () => {
  test("only the import limit dialog, and only when it sells Pro", () => {
    expect(offersImportPack(IMPORT_LIMIT_TRIGGER, ["pro", "studio"])).toBe(true);
    expect(offersImportPack("import_limit", ["pro"])).toBe(true);
    // Nothing to sell (Pro or Studio member), or Studio alone: no pack.
    expect(offersImportPack("import_limit", null)).toBe(false);
    expect(offersImportPack("import_limit", ["studio"])).toBe(false);
    for (const trigger of ["print_button", "image_import_limit", "add_more_recipes", "account_menu"]) {
      expect(offersImportPack(trigger, ["pro", "studio"])).toBe(false);
    }
  });
});
