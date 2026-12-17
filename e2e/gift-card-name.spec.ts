import { expect, test } from "./guarded";
import { untilHydrated } from "./hydrated";

/**
 * A gift card never cuts off the letters of a name. Christmas sets the name in
 * Grand Hotel, a script taller than the line it sits on, and the line clipped
 * top and bottom (for the ellipsis), so the tails of the g and J in "Grandma
 * June" were cut off on screen and on paper (Amelia, 2026-12-01).
 *
 * Every design, and the "from" name too: each line's letters (the font's own
 * height, which is what a Range measures) fit inside whatever clips them.
 * The /gift preview is the same component the PDF and pictures are made from.
 */
test("a gift card shows every name whole, in every design", async ({ page }) => {
  await page.goto("/gift");
  const to = page.getByPlaceholder("Their name");
  await untilHydrated(to);
  await to.fill("Grandma June");
  await page.getByPlaceholder("Your name").fill("Gigi Jagger");

  const designs = page.locator('input[name="gift-design"]');
  const count = await designs.count();
  expect(count).toBeGreaterThan(1);
  const problems: string[] = [];
  for (let index = 0; index < count; index++) {
    const design = designs.nth(index);
    const label = (await design.getAttribute("aria-label")) ?? String(index);
    // As a customer picks one: the card picture, not the hidden radio under it.
    await page.locator(".rp-gift-design-tile").nth(index).click();
    await expect(design).toBeChecked();
    const clipped = await page.locator(".rp-gift-canvas .rp-gift-card").evaluate((card) => {
      const lines = Array.from(card.querySelectorAll<HTMLElement>(".rp-gift-card__to, .rp-gift-card__value"));
      return lines.flatMap((line) => {
        const style = getComputedStyle(line);
        if (style.overflowY === "visible") return [];
        const box = line.getBoundingClientRect();
        const range = document.createRange();
        range.selectNodeContents(line);
        const text = range.getBoundingClientRect();
        // Half a pixel for rounding.
        const cut = Math.max(box.top - text.top, text.bottom - box.bottom);
        return cut > 0.5 ? [`"${line.textContent}" loses ${cut.toFixed(1)}px`] : [];
      });
    });
    problems.push(...clipped.map((problem) => `${label}: ${problem}`));
  }
  expect(problems).toEqual([]);
});
