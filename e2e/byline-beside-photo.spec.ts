import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, deckSettled } from "./workspace";
import { RECIPE_PRINT_TEMPLATE_OPTIONS } from "../lib/printTemplates";

/**
 * A long Source ran behind the recipe photo in a customer's cookbook while
 * the description beside it wrapped (2026-12-07). Contributor, Source and
 * Category were single-line inputs on the page being edited, sized to their
 * text with no cap, so they could not wrap; printed, a value with no spaces
 * (a pasted address) could not break either.
 *
 * The rule, on every theme, on book pages, full-page cards and 4x6 cards:
 * the byline stays in the column beside the photo, shown and while typed in,
 * however long its words. A deck opened from session storage: no import,
 * nothing billed.
 */
test.skip(({ isMobile }) => isMobile, "clicking into a line is the desktop deck");

const decks = [
  { name: "book", book: true, size: "letter" },
  { name: "full page", book: false, size: "letter" },
  { name: "4x6", book: false, size: "card-6x4" },
] as const;

const recipe = {
  title: "Southwest Cornbread-Pecan Stuffing",
  image: "/images/show-photo.png",
  contributedBy: "Aunt Carroll FitzPatrick Scott and the whole O'Brien family of Austin",
  contributor: "The O'Brien Family Recipes cookbook, second edition, page 112, handed down from Aunt Carroll",
  category: "https://www.theobrienfamilyrecipes.com/sides/southwest-cornbread-pecan-stuffing",
  ingredients: [{ raw: "1 pan cornbread" }, { raw: "1 cup pecans" }],
  instructions: [{ step: 1, text: "Mix and bake." }],
};

async function openDeck(page: Page, deck: (typeof decks)[number], theme: string) {
  // Seeded from a page that isn't the app. An empty /print sends the page on
  // to the homepage, which files and clears what's stored when it arrives, and
  // a running /print rewrites storage as it goes: either way, on a slow WebKit
  // run the seeded book was gone or no longer new, so no walkthrough (CI,
  // 2026-12-09).
  await page.goto("/robots.txt");
  await page.evaluate(
    ({ item, book }) => {
      sessionStorage.clear();
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: [item.id] }));
      if (book)
        sessionStorage.setItem(
          "recipeprinter:project-meta:v1",
          JSON.stringify({
            cookbookIntent: true,
            websitePhotos: true,
            sections: [{ id: "s1", title: "Sides", itemIds: [item.id] }],
          }),
        );
    },
    {
      item: { id: "r1", method: "manual", source: "test", status: "ready", title: recipe.title, addedAt: 0, recipe },
      book: deck.book,
    },
  );
  await page.goto(`/print?size=${deck.size}&template=${theme}`);
  if (deck.book) {
    await closeCookbookWalkthrough(page);
    const beside = page.getByRole("radio", { name: "Next to title" });
    if (!(await beside.isChecked())) {
      await page.getByRole("radiogroup", { name: "Photos" }).getByText("Next to title").click();
      await expect(beside).toBeChecked();
    }
  }
  await deckSettled(page);
}

/** What of the byline crosses into the photo's column: each value's text and,
    while one is open, its field. Empty when it all stays beside the photo. */
function strays(page: Page) {
  return page
    .locator(".recipe-page-canvas .recipe-card__header--with-photo")
    .first()
    .evaluate((header) => {
      const photo = header.querySelector(".recipe-card__photo")!.getBoundingClientRect();
      const out: string[] = [];
      header.querySelectorAll<HTMLElement>(".recipe-card__byline .recipe-card__fact-value").forEach((value) => {
        const range = document.createRange();
        range.selectNodeContents(value);
        const right = Math.max(
          value.matches("input, textarea") ? value.getBoundingClientRect().right : 0,
          range.getBoundingClientRect().right,
        );
        if (right > photo.left + 0.5) out.push(`${value.tagName.toLowerCase()} by ${Math.round(right - photo.left)}px`);
        if (value.scrollWidth > value.clientWidth + 1) out.push(`${value.tagName.toLowerCase()} scrolls`);
      });
      return out;
    });
}

test("a long contributor, source or category stays beside the photo", async ({ page }) => {
  test.setTimeout(900_000);
  await page.setViewportSize({ width: 1600, height: 1000 });

  const failures: string[] = [];
  for (const deck of decks) {
    for (const { id: theme } of RECIPE_PRINT_TEMPLATE_OPTIONS) {
      await openDeck(page, deck, theme);
      const where = `${deck.name} ${theme}`;
      const header = page.locator(".recipe-page-canvas .recipe-card__header--with-photo").first();
      await expect(header.locator(".recipe-card__photo-img"), where).toBeVisible();
      await header.scrollIntoViewIfNeeded();

      for (const stray of await strays(page)) failures.push(`${where}, shown: ${stray}`);

      // Open the Source. The first press can only select the recipe.
      const source = header.locator(".recipe-card__byline .recipe-card__fact-value").nth(1);
      const open = header.locator(".recipe-card__byline .recipe-card__fact-value:focus");
      await source.click();
      if ((await open.count()) === 0) await source.click();
      await expect(open, where).toBeFocused();
      for (const stray of await strays(page)) failures.push(`${where}, typing: ${stray}`);
      await page.keyboard.press("Escape");
    }
  }
  expect(failures, "byline text in the photo's column").toEqual([]);
});
