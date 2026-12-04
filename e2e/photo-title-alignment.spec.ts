import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, deckSettled } from "./workspace";
import { RECIPE_PRINT_TEMPLATE_OPTIONS } from "../lib/printTemplates";

/**
 * Two recipes with a photo beside the title started their titles at different
 * heights on the page: one had a source link under its title and the other
 * didn't, and the title block was centred against the photo, so the extra line
 * pushed that title up (a customer, 2026-12-04). Turning pages in a book, the
 * title jumped.
 *
 * The rule, on every theme: a title beside a photo starts at the same height
 * whatever prints under it. A book opened from session storage: no import,
 * nothing billed.
 */
test.skip(({ isMobile }) => isMobile, "the theme picker is the desktop panel");

const photo = "/images/show-photo.png";

const recipe = (id: string, title: string, sourceUrl?: string) => ({
  id,
  method: "manual",
  source: "test",
  status: "ready",
  title,
  addedAt: 0,
  recipe: {
    title,
    image: photo,
    sourceUrl,
    ingredients: [{ raw: "1 cup flour" }, { raw: "2 eggs" }],
    instructions: [{ step: 1, text: "Mix and bake." }],
  },
});

test("a title beside a photo starts at the same height with or without a source link", async ({
  page,
}) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript(
    (items) => {
      if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
      const queue = JSON.parse(items) as Array<{ id: string }>;
      sessionStorage.setItem("recipeprinter:queue:v1", items);
      sessionStorage.setItem(
        "recipeprinter:print-job:current:v1",
        JSON.stringify({ ids: queue.map((item) => item.id) }),
      );
      sessionStorage.setItem(
        "recipeprinter:project-meta:v1",
        JSON.stringify({
          cookbookIntent: true,
          websitePhotos: true,
          sections: [
            {
              id: "s1",
              title: "Dinners",
              itemIds: queue.map((item) => item.id),
            },
          ],
        }),
      );
    },
    JSON.stringify([
      recipe("r1", "Lemon Chicken"),
      recipe("r2", "Banana Bread", "https://example.com/banana-bread"),
    ]),
  );
  await page.goto("/print");
  await closeCookbookWalkthrough(page);
  await page.getByRole("radiogroup", { name: "Photos" }).getByText("Next to title").click();
  await expect(page.getByRole("radio", { name: "Next to title" })).toBeChecked();

  const failures: string[] = [];
  for (const { id: theme } of RECIPE_PRINT_TEMPLATE_OPTIONS) {
    const option = page
      .locator(`.recipe-template-option--${theme}`)
      .filter({ visible: true });
    if ((await option.count()) === 0)
      await page.getByRole("button", { name: /seasonal themes/i }).click();
    await option.first().click();
    await deckSettled(page);

    const cards = page.locator(
      `.recipe-page-canvas .recipe-template--${theme} .recipe-card--with-photo`,
    );
    const titleTop = async (title: string) => {
      const card = cards.filter({ hasText: title }).first();
      await card.scrollIntoViewIfNeeded();
      await expect(card.locator(".recipe-card__photo-img")).toBeVisible();
      if (title === "Banana Bread")
        await expect(card.locator(".recipe-card__source-line")).toBeVisible();
      return card.evaluate((card) => {
        const c = card.getBoundingClientRect();
        const t = card
          .querySelector(".recipe-card__title")!
          .getBoundingClientRect();
        // As a share of the page's height, so the deck's own scale drops out.
        return (t.top - c.top) / c.height;
      });
    };
    const [plain, linked] = [
      await titleTop("Lemon Chicken"),
      await titleTop("Banana Bread"),
    ];
    if (Math.abs(plain - linked) > 0.001)
      failures.push(
        `${theme}: ${plain.toFixed(4)} without a link, ${linked.toFixed(4)} with`,
      );
  }
  expect(failures, "titles that move when a source link is added").toEqual([]);
});
