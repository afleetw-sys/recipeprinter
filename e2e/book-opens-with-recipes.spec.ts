import { expect, test } from "./guarded";

/**
 * A book that already holds recipes stays behind its loading screen until
 * those recipes are laid out.
 *
 * A 400-recipe cookbook opened on its contents and empty chapter pages, with
 * no recipes in the rail, and filled in 8 to 20 seconds later (Amelia,
 * 2026-12-08: "it feels misleading"). The first layout measures every recipe
 * before any is shown, and the page showed the rest of the book meanwhile.
 *
 * Checked on every frame from navigation: whenever the deck is what's on
 * screen (not covered), every recipe is already in the rail. The book opens
 * from session storage, so nothing is imported or billed. Desktop only: the
 * phone shows the same deck behind the same screen.
 */
test.skip(({ isMobile }) => isMobile, "one layout covers both");

const RECIPES = 150;

const items = Array.from({ length: RECIPES }, (_, i) => {
  const title = `Recipe ${i + 1} ${["Lemon Chicken", "Banana Bread", "Tomato Soup"][i % 3]}`;
  return {
    id: `r${i + 1}`,
    method: "manual",
    source: "test",
    status: "ready",
    title,
    addedAt: i,
    recipe: {
      title,
      ingredients: Array.from({ length: 10 }, (_, k) => ({ raw: `${k + 1} cup ingredient number ${k + 1}, chopped` })),
      instructions: Array.from({ length: 6 }, (_, k) => ({ step: k + 1, text: `Stir everything together over medium heat, step ${k + 1}.` })),
    },
  };
});
const sections = Array.from({ length: 5 }, (_, c) => ({
  id: `s${c + 1}`,
  title: `Chapter ${c + 1}`,
  itemIds: items.slice(c * 30, (c + 1) * 30).map((item) => item.id),
}));

test("a cookbook never shows its pages before its recipes", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/robots.txt");
  await page.evaluate(
    ([queue, chapters]) => {
      sessionStorage.clear();
      sessionStorage.setItem("recipeprinter:queue:v1", queue);
      sessionStorage.setItem(
        "recipeprinter:print-job:current:v1",
        JSON.stringify({ ids: JSON.parse(queue).map((item: { id: string }) => item.id) }),
      );
      sessionStorage.setItem(
        "recipeprinter:project-meta:v1",
        JSON.stringify({ cookbookMode: true, photoStyle: "none", sections: JSON.parse(chapters) }),
      );
    },
    [JSON.stringify(items), JSON.stringify(sections)] as const,
  );
  // Every frame: is the deck uncovered, and how many recipes does the rail list?
  await page.addInitScript(() => {
    const w = window as unknown as { __shown: number[] };
    w.__shown = [];
    const frame = () => {
      const deck = document.querySelector("#recipe-page-deck");
      if (deck) {
        const box = deck.getBoundingClientRect();
        const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (box.width > 0 && top && deck.contains(top)) w.__shown.push(document.querySelectorAll("[data-rail-recipe]").length);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await page.goto("/print");
  await expect(page.locator("[data-rail-recipe]")).toHaveCount(RECIPES, { timeout: 90_000 });
  await expect.poll(() => page.evaluate(() => (window as unknown as { __shown: number[] }).__shown.length)).toBeGreaterThan(0);

  const shown = await page.evaluate(() => (window as unknown as { __shown: number[] }).__shown);
  expect(shown.filter((count) => count < RECIPES), "frames showing the book with recipes missing from the rail").toEqual([]);
});
