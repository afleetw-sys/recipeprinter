// @vitest-environment jsdom
import { act } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { HolidayCookbookBanner } from "./HolidayCookbookBanner";
import { HOLIDAY_GIFT_PANEL_ENDS_AT_MS } from "@/lib/holidayGiftPanel";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | null = null;
afterEach(() => {
  act(() => root?.unmount());
  vi.restoreAllMocks();
});

describe("the homepage's Christmas cookbook panel", () => {
  it.each([
    ["before the end", HOLIDAY_GIFT_PANEL_ENDS_AT_MS - 1, true],
    ["after the end", HOLIDAY_GIFT_PANEL_ENDS_AT_MS, false],
  ])("a page built before Christmas and opened %s hydrates cleanly", (_when, openedAt, shown) => {
    const panel = <HolidayCookbookBanner onStart={() => {}} busy={false} />;
    const now = vi.spyOn(Date, "now").mockReturnValue(HOLIDAY_GIFT_PANEL_ENDS_AT_MS - 86_400_000);
    const page = document.createElement("div");
    page.innerHTML = renderToString(panel);

    now.mockReturnValue(openedAt);
    const mismatch = vi.fn();
    act(() => {
      root = hydrateRoot(page, panel, { onRecoverableError: mismatch });
    });
    expect(mismatch).not.toHaveBeenCalled();
    expect(page.querySelector("section") !== null).toBe(shown);
  });
});
