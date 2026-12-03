import { expect, test } from "./guarded";

/**
 * Christmas printed the recipe link high up the card, above the full-width
 * strip the hats are drawn in, while Winter put it on the card's bottom line
 * and stopped it short of its snowman (Amelia, 2026-12-03).
 *
 * The rule, on every seasonal theme at both sizes: the link sits as far from
 * the card's bottom as it does on a plain theme (Classic), and on Christmas
 * it ends before the hats (the art's first painted column is 2076 of 3000).
 * A card opened from session storage: no import, nothing billed.
 */

const THEMES = ["classic", "christmas", "fall", "halloween", "winter"];

test("the recipe link sits on the bottom line of every seasonal card", async ({ page }) => {
  for (const cardSize of ["card-6x4", "letter"]) {
    await page.addInitScript((cardSize) => {
      const recipe = {
        title: "Lemon Chicken",
        sourceUrl: "https://example.com/lemon-chicken",
        ingredients: [{ raw: "1 cup flour" }],
        instructions: [{ step: 1, text: "Mix." }],
      };
      const item = { id: "r1", method: "manual", source: "test", status: "ready", title: "Lemon Chicken", addedAt: 0, recipe };
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1"] }));
      localStorage.setItem("recipeprinter:print-settings:v1", JSON.stringify({ cardSize }));
    }, cardSize);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/print");
    await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible({ timeout: 60_000 });

    let plainGap = 0;
    for (const theme of THEMES) {
      const option = page.locator(`.recipe-template-option--${theme}`).filter({ visible: true });
      if ((await option.count()) === 0) await page.getByRole("button", { name: /seasonal themes/i }).click();
      await option.first().click();
      const card = page.locator(`#recipe-page-deck .recipe-template--${theme} .recipe-card`).first();
      await expect(card.locator(".recipe-card__footer-source")).toBeVisible();

      const box = await card.evaluate((el) => {
        const c = el.getBoundingClientRect();
        const f = el.querySelector(".recipe-card__footer")!.getBoundingClientRect();
        const t = el.querySelector(".recipe-card__footer-source")!.getBoundingClientRect();
        return { gap: c.bottom - f.bottom, height: c.height, hatsLeft: c.left + (c.width * 2076) / 3000, linkRight: t.right };
      });
      const where = `${theme} ${cardSize}`;
      // As a share of the card's height, so the deck's own scale drops out.
      const gap = box.gap / box.height;
      if (theme === "classic") {
        plainGap = gap;
        continue;
      }
      expect(gap, `${where}: link's distance from the card's bottom, against Classic's`).toBeCloseTo(plainGap, 3);
      if (theme === "christmas") expect(box.linkRight, `${where}: link ends before the hats`).toBeLessThanOrEqual(box.hatsLeft);
    }
  }
});
