// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { RecipeImportsCard } from "@/components/AccountPlanCard";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";

const meter = vi.hoisted(() => ({ extra: { left: 0, onAccount: false } }));
vi.mock("@/lib/importMeter", () => ({
  rememberedExtraImports: () => meter.extra,
  subscribeImportUsage: () => () => {},
}));
vi.mock("@/components/AccountImportAllowanceUsage", () => ({
  AccountImportAllowanceUsage: () => <div data-import-allowance="" />,
}));

/**
 * Settings on the Free plan (Amelia, 2026-12-21): one Recipe imports card,
 * no Plan card. The meter, bought imports when there are any, Upgrade as the
 * primary action, the pack beside it, and Compare plans as the quieter link.
 */
afterEach(cleanup);

function offer(over: Partial<ImportPackOffer> = {}): ImportPackOffer {
  return { price: "$2.99", imports: 25, busy: false, pending: false, onAccount: false, onBuy: vi.fn(), ...over };
}
const card = () => document.querySelector("[data-recipe-imports]")!;
const buy = () => card().querySelector<HTMLButtonElement>("button[data-import-pack]");

describe("the Recipe imports card", () => {
  test("the meter, Upgrade first, the pack beside it, Compare plans; bought imports only when there are some", () => {
    for (const left of [0, 25]) {
      meter.extra = { left, onAccount: false };
      const ready = offer();
      const onUpgrade = vi.fn();
      render(<RecipeImportsCard onUpgrade={onUpgrade} importPack={ready} />);
      expect(card().querySelector("[data-import-allowance]")).not.toBeNull();
      expect(card().querySelector("[data-extra-imports]")?.textContent?.includes("25") ?? false).toBe(left > 0);

      const buttons = [...card().querySelectorAll("button")];
      expect(buttons[0].className).toContain("btn-primary");
      fireEvent.click(buttons[0]);
      expect(onUpgrade).toHaveBeenCalledTimes(1);
      expect(buy()!.className).not.toContain("btn-primary");
      fireEvent.click(buy()!);
      expect(ready.onBuy).toHaveBeenCalledTimes(1);
      expect(card().textContent).toContain("$2.99");
      expect(card().querySelector("a[href='/pricing']")).not.toBeNull();
      cleanup();
    }
  });

  test("a pack on its way: a status and nothing to buy; signed out: no pack at all", () => {
    render(<RecipeImportsCard onUpgrade={vi.fn()} importPack={offer({ pending: true })} />);
    expect(buy()).toBeNull();
    expect(card().querySelector("[role=status][data-import-pack]")).not.toBeNull();
    cleanup();

    render(<RecipeImportsCard onUpgrade={vi.fn()} />);
    expect(card().querySelector("[data-import-pack]")).toBeNull();
    expect(card().querySelectorAll("button")).toHaveLength(1);
  });
});
