// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  HOLIDAY_GIFT_PANEL_ATTR,
  HOLIDAY_GIFT_PANEL_ENDS_AT_MS,
  holidayGiftPanelInlineScript,
  holidayGiftPanelLive,
} from "./holidayGiftPanel";

const BEFORE = Date.UTC(2026, 11, 19, 15, 0, 0);

/** Runs the inline script as the browser would, at a given moment. */
function runScriptAt(script: string, nowMs: number) {
  document.documentElement.removeAttribute(HOLIDAY_GIFT_PANEL_ATTR);
  vi.spyOn(Date, "now").mockReturnValue(nowMs);
  new Function(script)();
  return document.documentElement.hasAttribute(HOLIDAY_GIFT_PANEL_ATTR);
}

afterEach(() => vi.restoreAllMocks());

describe("holiday gift panel", () => {
  it("runs through Christmas Day in Eastern time and stops at midnight", () => {
    const eastern = (ms: number) =>
      new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "2-digit", hourCycle: "h23" }).format(ms);
    expect(eastern(HOLIDAY_GIFT_PANEL_ENDS_AT_MS)).toBe("Dec 26, 00");
    expect(holidayGiftPanelLive(HOLIDAY_GIFT_PANEL_ENDS_AT_MS - 1)).toBe(true);
    expect(holidayGiftPanelLive(HOLIDAY_GIFT_PANEL_ENDS_AT_MS)).toBe(false);
  });

  it("a page built before the end turns itself off once it's over, and a later build leaves it out", () => {
    const script = holidayGiftPanelInlineScript(BEFORE);
    expect(runScriptAt(script, BEFORE)).toBe(true);
    expect(runScriptAt(script, HOLIDAY_GIFT_PANEL_ENDS_AT_MS - 1)).toBe(true);
    expect(runScriptAt(script, HOLIDAY_GIFT_PANEL_ENDS_AT_MS)).toBe(false);
    expect(holidayGiftPanelInlineScript(HOLIDAY_GIFT_PANEL_ENDS_AT_MS)).toBe("");
  });
});
