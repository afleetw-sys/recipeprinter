// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AccountExtraImports } from "@/components/AccountExtraImports";

const meter = vi.hoisted(() => ({ extra: { left: 0, onAccount: false } }));
vi.mock("@/lib/importMeter", () => ({
  refreshImportUsage: vi.fn(async () => undefined),
  rememberedExtraImports: () => meter.extra,
  subscribeImportUsage: () => () => {},
}));

/** Bought imports in Settings (docs/import-packs.md): shown on every plan while any are left. */
afterEach(cleanup);

describe("extra imports in Settings", () => {
  test("none left: nothing shown", () => {
    meter.extra = { left: 0, onAccount: false };
    render(<AccountExtraImports onPaidPlan={false} />);
    expect(document.querySelector("[data-account-extra-imports]")).toBeNull();
  });

  test("shown on Free and on a paid plan, with the count, worded for each", () => {
    meter.extra = { left: 7, onAccount: false };
    const lines = [false, true].map((onPaidPlan) => {
      render(<AccountExtraImports onPaidPlan={onPaidPlan} />);
      const card = document.querySelector("[data-account-extra-imports]")!;
      expect(card.textContent).toContain("7");
      const text = card.textContent;
      cleanup();
      return text;
    });
    expect(lines[0]).not.toBe(lines[1]);
  });
});
