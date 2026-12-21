import { expect, test } from "./guarded";

/**
 * The rail's Contents thumbnail always said "Contents / What's inside",
 * whatever the page said: the rail never passed the book's own contents words
 * to its thumbnails (found 2026-12-21, clearing the heading). The rule: the
 * thumbnail shows the same two lines as the page, for words the cook typed and
 * for a line they cleared. One book opened from session storage, nothing
 * imported. A real browser because rail thumbnails draw when scrolled into
 * view.
 */
test.skip(({ isMobile }) => isMobile, "the desktop rail");

test("the rail's contents thumbnail shows the page's own words", async ({ page }) => {
  await page.addInitScript(() => {
    if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
    const item = {
      id: "r1",
      method: "manual",
      source: "test",
      status: "ready",
      title: "Lemon Chicken",
      addedAt: 0,
      recipe: { title: "Lemon Chicken", ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix." }] },
    };
    sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1"] }));
    sessionStorage.setItem(
      "recipeprinter:project-meta:v1",
      JSON.stringify({
        cookbookMode: true,
        cookbookWelcomeCompleted: true,
        optionalLinesExplicit: true,
        tableOfContents: true,
        tocKicker: "",
        tocTitle: "Family Favorites",
        cover: { title: "Our Recipes", author: "The Smiths", template: "classic" },
        sections: [{ id: "s1", title: "Dinners", itemIds: ["r1"] }],
      }),
    );
  });
  await page.goto("/print");

  const deck = page.locator("#recipe-page-deck article.recipe-card--toc").first();
  const rail = page.locator(".recipe-page-rail article.recipe-card--toc").first();
  await expect(deck.locator(".recipe-card__toc-title")).toHaveText("Family Favorites");
  await rail.scrollIntoViewIfNeeded();
  await expect(rail.locator(".recipe-card__toc-title")).toHaveText("Family Favorites");
  await expect(rail.locator(".recipe-card__toc-kicker")).toHaveCount(0);
});
