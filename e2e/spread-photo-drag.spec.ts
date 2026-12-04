import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, deckSettled } from "./workspace";

/**
 * Dragging a photo on a chapter's photo page did nothing on a computer
 * (Amelia, 2026-12-04). The page faces its chapter opener, and the rail opens
 * the opener: only the focused half of a spread could be dragged, so a press
 * on the facing page's photos was ignored until a click had focused it.
 *
 * The rule: every photo on the spread in front of the cook drags, whichever
 * half is focused. Checked on the opener's collage and the facing page's.
 * A book opened from session storage with the app's own images: nothing is
 * imported or billed. Desktop only: on a phone a press scrolls the deck.
 */
test.skip(({ isMobile }) => isMobile, "photo drag is mouse-only");

const A = "/images/bruschetta.jpg";
const B = "/images/card-basil-pesto.jpeg";
const C = "/images/cards-on-counter.jpeg";
const recipe = (id: string, title: string) => ({
  id,
  method: "manual",
  source: "test",
  status: "ready",
  title,
  addedAt: 0,
  recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix." }] },
});

async function dragBy(page: Page, photo: Locator) {
  await photo.scrollIntoViewIfNeeded();
  const box = (await photo.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 60, y + 40, { steps: 8 });
  await page.mouse.up();
}

test("every photo on a chapter's spread drags to reposition", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript(
    ({ items, meta }) => {
      if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
      sessionStorage.setItem("recipeprinter:queue:v1", items);
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1", "r2"] }));
      sessionStorage.setItem("recipeprinter:project-meta:v1", meta);
    },
    {
      items: JSON.stringify([recipe("r1", "Lemon Chicken"), recipe("r2", "Banana Bread")]),
      meta: JSON.stringify({
        cookbookIntent: true,
        sections: [
          {
            id: "s1",
            title: "Dinners",
            itemIds: ["r1", "r2"],
            cardPhotoMode: "grid",
            cardGridImages: [A, B],
            artPhotoMode: "grid",
            artGridImages: [A, B, C],
          },
        ],
      }),
    },
  );
  await page.goto("/print");
  await closeCookbookWalkthrough(page);
  await page.locator(".recipe-page-rail__item-main").filter({ hasText: "Dinners" }).first().click();
  await deckSettled(page);

  const opener = page.locator(".recipe-page-canvas .recipe-card--chapter .recipe-card__cover-grid-img");
  const facing = page.locator(".recipe-page-canvas .recipe-card-page--image .recipe-card__cover-grid-img");
  await expect(opener.first()).toBeVisible();
  await expect(facing.first()).toBeVisible();

  for (const [where, photos] of [
    ["facing photo page", facing],
    ["chapter opener", opener],
  ] as const) {
    const photo = photos.nth(1);
    await expect(photo, where).toHaveJSProperty("complete", true);
    const before = await photo.evaluate((el) => getComputedStyle(el).objectPosition);
    await dragBy(page, photo);
    await expect
      .poll(() => photo.evaluate((el) => getComputedStyle(el).objectPosition), { message: `${where}: photo moved` })
      .not.toBe(before);
    // A drag is not a click: the photo dialog stays shut.
    await expect(page.locator(".image-picker__panel"), where).toHaveCount(0);
  }
});
