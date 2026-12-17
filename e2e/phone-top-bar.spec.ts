import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";

/**
 * On a phone the homepage's top bar and /print's are the same bar: the same
 * height, with the logo and the account in the same boxes (the homepage's bar
 * carries its tabs where /print has undo and the crown).
 * They had drifted apart (the homepage 59px with a 28px logo and wider
 * padding, /print 51px with a 26px logo and a bigger account glyph), so moving
 * between the two pages made the bar jump. Checked at every phone width,
 * including the narrow ones where /print packs its buttons closer.
 *
 * Real layout, so a real browser: jsdom has no boxes to measure.
 */

type Box = { left: number; top: number; width: number; height: number } | null;

async function measureBar(page: Page, barSelector: string) {
  return page.evaluate((selector) => {
    const bar = document.querySelector<HTMLElement>(selector);
    if (!bar) return null;
    const box = (el: Element | null | undefined): Box => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0) return null;
      const round = (n: number) => Math.round(n * 2) / 2;
      return { left: round(r.left), top: round(r.top), width: round(r.width), height: round(r.height) };
    };
    // The shown one: the homepage's bar also holds a copy for wider
    // screens, hidden here.
    const shown = (label: string) =>
      Array.from(bar.querySelectorAll(`[aria-label="${label}"]`)).find((el) => el.getBoundingClientRect().width > 0);
    const account = shown("Open account or sign in");
    return {
      height: Math.round(bar.getBoundingClientRect().height * 2) / 2,
      logo: box(bar.querySelector('a[aria-label="RecipePrinter home"] img')),
      account: box(account),
      accountGlyph: box(account?.querySelector("svg")),
    };
  }, barSelector);
}

test("the phone top bar is the same on the homepage and /print", async ({ page }) => {
  for (const width of [320, 360, 390, 430, 768]) {
    await page.setViewportSize({ width, height: 800 });

    await page.goto("/");
    await expect(page.locator(".rp-site-header [aria-label='Open account or sign in']")).toBeVisible();
    const home = await measureBar(page, ".rp-site-header");

    await page.goto("/print");
    await expect(page.locator(".recipe-mobile-topbar [aria-label='Open account or sign in']")).toBeVisible();
    const print = await measureBar(page, ".recipe-mobile-topbar");

    expect(home, `${width}px`).toEqual(print);
  }
});
