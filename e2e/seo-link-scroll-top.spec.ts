import { expect, test } from "./guarded";

/**
 * A link from one SEO page to another opens the new page at its top.
 *
 * It used to keep the old page's scroll position: Next scrolls to a new
 * page's first element only when that element is off screen, and the first
 * element was GiftLinkTracker's `display: contents` wrapper, which has no box,
 * so it always measured as on screen and Next never scrolled.
 */
test("links between SEO pages open the new page at the top", async ({ page }) => {
  const from = "/make-your-own-cookbook";
  await page.goto(from);

  // A link in the body copy and one in the related-pages list at the foot.
  const links = page.locator("main a[href^='/']:not([href='/']):not([href^='/print'])");
  await expect(links.first()).toBeVisible();
  // Only links well below the first screenful, where the bug showed.
  const hrefs = await links.evaluateAll((as) =>
    as
      .filter((a) => a.getBoundingClientRect().top + window.scrollY > window.innerHeight * 1.5)
      .map((a) => a.getAttribute("href") as string),
  );
  expect(hrefs.length).toBeGreaterThan(1);
  const picks = [hrefs[0], hrefs[hrefs.length - 1]];

  for (const href of picks) {
    await page.goto(from);
    const link = page.locator(`main a[href='${href}']`).last();
    await link.scrollIntoViewIfNeeded();
    expect(await page.evaluate(() => window.scrollY), `${href} is below the first screenful`).toBeGreaterThan(300);

    await link.click();
    await page.waitForURL(`**${href}`);
    await expect(page.locator("h1")).toBeVisible();
    await expect.poll(() => page.evaluate(() => window.scrollY), { message: `${href} opens at the top` }).toBe(0);
  }
});
