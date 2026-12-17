import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, deckSettled, bookStartedBeforeStudio } from "./workspace";
import { RECIPE_PRINT_TEMPLATE_OPTIONS } from "../lib/printTemplates";

// About the design tools themselves, on a book that keeps them free.
test.beforeEach(({ page }) => bookStartedBeforeStudio(page));

/**
 * With the photo above the recipe, Poster's title tab rode up under the
 * photo: the tab is pulled up by the card's whole top padding so it hangs
 * from the card's edge, and with a photo there instead it slid under the
 * picture, which covered the tab's padding and sat right on the title's
 * letters (Amelia, 2026-12-12).
 *
 * The rule, on every theme: with the photo above the recipe, the title starts
 * clear of the photo's bottom edge. A book opened from session storage: no
 * import, nothing billed.
 */
test.skip(({ isMobile }) => isMobile, "the theme picker is the desktop panel");

const photo = "/images/show-photo.png";
const title = "Orzo With King Prawns";

// The least room between the photo's bottom edge and the title's top, as a
// share of the page's width so the deck's own scale drops out. About 0.1in on
// a Letter page.
const MIN_CLEARANCE = 0.012;

test("with the photo above the recipe, the title clears the photo on every theme", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.goto("/robots.txt");
  await page.evaluate(
    ({ photo, title }) => {
      sessionStorage.clear();
      const item = {
        id: "r1",
        method: "manual",
        source: "test",
        status: "ready",
        title,
        addedAt: 0,
        recipe: {
          title,
          image: photo,
          ingredients: [{ raw: "450 g king prawns" }, { raw: "225 g orzo" }],
          instructions: [{ step: 1, text: "Cook the orzo." }],
        },
      };
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1"] }));
      sessionStorage.setItem(
        "recipeprinter:project-meta:v1",
        JSON.stringify({
          cookbookIntent: true,
          websitePhotos: true,
          sections: [{ id: "s1", title: "Dinners", itemIds: ["r1"] }],
        }),
      );
    },
    { photo, title },
  );
  await page.goto("/print");
  await closeCookbookWalkthrough(page);
  await page.getByRole("radiogroup", { name: "Photos" }).getByText("Above recipe").click();
  await expect(page.getByRole("radio", { name: "Above recipe" })).toBeChecked();

  const failures: string[] = [];
  for (const { id: theme } of RECIPE_PRINT_TEMPLATE_OPTIONS) {
    const option = page.locator(`.recipe-template-option--${theme}`).filter({ visible: true });
    if ((await option.count()) === 0) await page.getByRole("button", { name: /seasonal themes/i }).click();
    await option.first().click();
    await deckSettled(page);

    const card = page
      .locator(`.recipe-page-canvas .recipe-template--${theme} .recipe-card`)
      .filter({ has: page.locator(".recipe-card__header--photo-above") })
      .first();
    await card.scrollIntoViewIfNeeded();
    await expect(card.locator(".recipe-card__photo-img")).toBeVisible();
    const clearance = await card.evaluate((card) => {
      const c = card.getBoundingClientRect();
      const p = card.querySelector(".recipe-card__photo")!.getBoundingClientRect();
      const t = card.querySelector(".recipe-card__title")!.getBoundingClientRect();
      return (t.top - p.bottom) / c.width;
    });
    if (clearance < MIN_CLEARANCE) failures.push(`${theme}: ${clearance.toFixed(4)}`);
  }
  expect(failures, "themes whose title is too close to the photo above it").toEqual([]);
});
