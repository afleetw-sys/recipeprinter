import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, deckSettled } from "./workspace";

/**
 * A chapter opener's photo set to Background fills the whole page behind the
 * words, in every theme. Heirloom and Keepsake drew it as a small framed
 * picture above the title instead, the same as In page (Amelia, 2026-12-03),
 * so the one choice made a different page depending on the theme.
 *
 * Real layout, so a browser test. Desktop Chromium is enough: the book is
 * opened from session storage, so nothing is imported or billed.
 */
test.skip(({ isMobile }) => isMobile, "the theme picker and page rail are the desktop panels");

const PHOTO =
  "data:image/svg+xml;utf8," +
  encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="#c86b3c"/></svg>');

const recipe = (id: string, title: string) => ({
  id,
  method: "manual",
  source: "test",
  status: "ready",
  title,
  addedAt: 0,
  recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix and bake." }] },
});

test("a Background chapter photo fills the page in every theme", async ({ page }) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript(
    ({ items, photo }) => {
      if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
      const queue = JSON.parse(items) as Array<{ id: string }>;
      sessionStorage.setItem("recipeprinter:queue:v1", items);
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: queue.map((item) => item.id) }));
      sessionStorage.setItem(
        "recipeprinter:project-meta:v1",
        JSON.stringify({
          cookbookIntent: true,
          sections: [
            {
              id: "s1",
              title: "Dinners",
              itemIds: queue.map((item) => item.id),
              cardPhotoMode: "photo",
              cardPhotoUrl: photo,
              cardPhotoPlacement: "background",
            },
          ],
        }),
      );
    },
    { items: JSON.stringify([recipe("r1", "Lemon Chicken"), recipe("r2", "Banana Bread")]), photo: PHOTO },
  );
  await page.goto("/print");
  await closeCookbookWalkthrough(page);

  const themes = await page
    .locator(".recipe-template-option")
    .evaluateAll((options) => {
      const ids = options.map((el) =>
        Array.from(el.classList).find((name) => name.startsWith("recipe-template-option--"))?.slice("recipe-template-option--".length),
      );
      return ids.filter((id, index): id is string => Boolean(id) && ids.indexOf(id) === index);
    });
  expect(themes.length).toBeGreaterThan(5);

  const misses: string[] = [];
  for (const theme of themes) {
    await page.locator(".recipe-template-option").filter({ has: page.locator(`.recipe-template--${theme}`) }).first().click();
    await page.locator(".recipe-page-rail__item-main").filter({ hasText: "Dinners" }).first().click();
    await deckSettled(page);
    const chapter = page.locator(`.recipe-page-canvas .recipe-template--${theme} .recipe-card--chapter`).first();
    await expect(chapter, theme).toBeVisible();
    const fit = await chapter.evaluate((card) => {
      const photo = card.querySelector<HTMLElement>(".recipe-card__chapter-image");
      if (!photo || getComputedStyle(photo).display === "none") return null;
      const page = card.getBoundingClientRect();
      const box = photo.getBoundingClientRect();
      return { width: box.width / page.width, height: box.height / page.height };
    });
    // Behind the words means the page's full size; the card's own border may
    // take a hairline, so 97% of each side.
    if (!fit || fit.width < 0.97 || fit.height < 0.97) {
      misses.push(`${theme}: ${fit ? `${Math.round(fit.width * 100)}% x ${Math.round(fit.height * 100)}%` : "no photo"}`);
    }
  }
  expect(misses, "themes whose Background photo doesn't fill the page").toEqual([]);
});
