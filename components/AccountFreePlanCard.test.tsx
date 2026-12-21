// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FreePlanSummary } from "@/components/AccountPlanCard";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";

const meter = vi.hoisted(() => ({ extra: { left: 0, onAccount: false } }));
vi.mock("@/lib/importMeter", () => ({
  rememberedExtraImports: () => meter.extra,
  subscribeImportUsage: () => () => {},
}));
vi.mock("@/components/AccountImportAllowanceUsage", () => ({
  AccountImportAllowanceUsage: () => <div data-import-allowance="" />,
  ImportCount: ({ count, rest }: { count: number; rest: string }) => <p>{count} {rest}</p>,
}));

/**
 * Settings' Free plan card (Amelia's mockups, 2026-12-21): Upgrade as the
 * card's one primary button; the free imports on the left; on the right,
 * before buying, the pack as a button, and once they have extra imports,
 * those, with the pack moved under them as an accent link.
 */
afterEach(cleanup);

function offer(over: Partial<ImportPackOffer> = {}): ImportPackOffer {
  return { price: "$2.99", imports: 25, busy: false, pending: false, onAccount: false, onBuy: vi.fn(), ...over };
}
const card = () => document.querySelector("[data-free-plan]")!;
const buy = () => card().querySelector<HTMLButtonElement>("button[data-import-pack]");

describe("the Free plan card", () => {
  test("before buying: the pack as a button; after: the extra imports, and the pack as a link", () => {
    const words: string[] = [];
    for (const left of [0, 25]) {
      meter.extra = { left, onAccount: false };
      const ready = offer();
      const onUpgrade = vi.fn();
      render(<FreePlanSummary onUpgrade={onUpgrade} importPack={ready} />);
      expect(card().querySelector("[data-import-allowance]")).not.toBeNull();
      expect(card().querySelector("[data-extra-imports]")?.textContent?.includes("25") ?? false).toBe(left > 0);

      const primary = card().querySelectorAll(".btn-primary");
      expect(primary).toHaveLength(1);
      fireEvent.click(primary[0]);
      expect(onUpgrade).toHaveBeenCalledTimes(1);

      expect(card().querySelectorAll("button[data-import-pack]")).toHaveLength(1);
      expect(buy()!.className).toContain(left > 0 ? "btn-ghost--accent" : "btn-secondary");
      expect(buy()!.textContent).toContain("$2.99");
      fireEvent.click(buy()!);
      expect(ready.onBuy).toHaveBeenCalledTimes(1);
      words.push(buy()!.textContent!);
      cleanup();
    }
    expect(words[0]).not.toBe(words[1]);
  });

  test("a pack on its way: a status and nothing to buy, with or without extra imports; signed out: no pack", () => {
    for (const left of [0, 25]) {
      meter.extra = { left, onAccount: false };
      render(<FreePlanSummary onUpgrade={vi.fn()} importPack={offer({ pending: true })} />);
      expect(buy()).toBeNull();
      expect(card().querySelector("[role=status][data-import-pack]")).not.toBeNull();
      cleanup();
    }

    meter.extra = { left: 0, onAccount: false };
    render(<FreePlanSummary onUpgrade={vi.fn()} />);
    expect(card().querySelector("[data-import-pack]")).toBeNull();
    expect(card().querySelectorAll("button")).toHaveLength(1);
  });
});
