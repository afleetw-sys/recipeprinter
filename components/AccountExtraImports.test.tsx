// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { AccountSavedExtraImports } from "@/components/AccountExtraImports";

const meter = vi.hoisted(() => ({ extra: { left: 0, onAccount: false } }));
vi.mock("@/lib/importMeter", () => ({
  refreshImportUsage: vi.fn(async () => undefined),
  rememberedExtraImports: () => meter.extra,
  subscribeImportUsage: () => () => {},
}));

/** Bought imports on a paid plan (Amelia, 2026-12-21): one line, only while some are left, nothing to buy. */
afterEach(cleanup);

describe("extra imports on a paid plan", () => {
  test("none left: nothing; some left: one line with the count and no button", () => {
    meter.extra = { left: 0, onAccount: false };
    render(<AccountSavedExtraImports />);
    expect(document.querySelector("[data-account-extra-imports]")).toBeNull();
    cleanup();

    meter.extra = { left: 7, onAccount: false };
    const { container } = render(<AccountSavedExtraImports />);
    expect(container.querySelector("[data-account-extra-imports]")!.textContent).toContain("7");
    expect(container.querySelector("button")).toBeNull();
  });
});
