// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";
import { FreePlanSummary } from "@/components/AccountPlanCard";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";

vi.mock("@/components/AccountImportAllowanceUsage", () => ({ AccountImportAllowanceUsage: () => null }));

/**
 * The import pack on Settings' Free plan card (Amelia, 2026-12-21): offered
 * whether or not the free imports are used up, as a link, and never twice
 * while one is on its way.
 */
afterEach(cleanup);

function offer(over: Partial<ImportPackOffer> = {}): ImportPackOffer {
  return { price: "$2.99", imports: 25, busy: false, pending: false, onAccount: false, onBuy: vi.fn(), ...over };
}

describe("import pack on the Free plan card", () => {
  test("offered as an accent link that buys; on its way, a status and nothing to press", () => {
    const ready = offer();
    render(<FreePlanSummary onUpgrade={vi.fn()} importPack={ready} />);
    const button = document.querySelector<HTMLButtonElement>("[data-import-pack] button")!;
    expect(button.className).toContain("btn-ghost--accent");
    expect(button.textContent).toContain("$2.99");
    fireEvent.click(button);
    expect(ready.onBuy).toHaveBeenCalledTimes(1);
    cleanup();

    render(<FreePlanSummary onUpgrade={vi.fn()} importPack={offer({ pending: true })} />);
    expect(document.querySelector("[data-import-pack] button")).toBeNull();
    expect(document.querySelector("[data-import-pack][role=status]")).not.toBeNull();
    cleanup();

    render(<FreePlanSummary onUpgrade={vi.fn()} />);
    expect(document.querySelector("[data-import-pack]")).toBeNull();
  });
});
