import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { LINK, RECIPE_TITLE, deckSettled, startAddingRecipes } from "./workspace";

/**
 * A printing landing page's import box opens a printable page, even when the
 * last thing this browser had open was a cookbook.
 *
 * It used to hand the recipe to /print, which reopens the working copy, so a
 * cook who had a cookbook open found their recipe added to the book instead of
 * a page to print (Round 1 brief, R1-01). The book is set aside, the way the
 * homepage sets it aside, and stays on this device's shelf. The cookbook pages'
 * own button still starts a cookbook.
 */

const SECOND_LINK = "https://www.wikipedia.org/recipes/second-lemon-herb-chicken";

async function workingCopy(page: Page) {
  return page.evaluate(() => {
    const meta = JSON.parse(sessionStorage.getItem("recipeprinter:project-meta:v1") ?? "{}");
    const queue = JSON.parse(sessionStorage.getItem("recipeprinter:queue:v1") ?? "[]");
    const shelf = JSON.parse(localStorage.getItem("recipeprinter:local-projects:v1") ?? "[]");
    return {
      cookbook: Boolean(meta.cookbookMode),
      projectId: String(meta.projectId ?? ""),
      urls: (Array.isArray(queue) ? queue : (queue.items ?? [])).map((it: { url?: string }) => it.url ?? null),
      shelf: JSON.stringify(shelf),
    };
  });
}

test("a printing page's import opens a printable page, not the open cookbook", async ({ page }) => {
  // A cookbook, started from a cookbook page's own button, with a recipe in it.
  await page.goto("/cookbook-maker");
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);
  await startAddingRecipes(page);
  const addField = page.getByPlaceholder("Paste a recipe link").filter({ visible: true }).first();
  await addField.fill(LINK);
  await addField.press("Enter");
  await expect(page.getByText(RECIPE_TITLE).filter({ visible: true }).first()).toBeVisible();
  await expect.poll(async () => (await workingCopy(page)).cookbook).toBe(true);
  const book = await workingCopy(page);

  // Then a printing landing page's import box.
  await page.goto("/print-recipe-from-website");
  const field = page.getByPlaceholder("Paste a recipe link").first();
  await expect(async () => {
    await field.fill(SECOND_LINK);
    await field.press("Enter");
    await expect(page).toHaveURL(/\/print$/, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });

  await expect(page.locator(".recipe-card").filter({ hasText: RECIPE_TITLE }).first()).toBeVisible();
  const after = await workingCopy(page);
  expect(after.cookbook, "opened as a printable page, not the cookbook").toBe(false);
  expect(after.projectId, "a new project, not the book's").not.toBe(book.projectId);
  expect(after.urls, "only the new recipe").not.toContain(LINK);
  expect(after.shelf, "the book is still on this device").toContain(book.projectId);
});

/**
 * While the next recipe is still being read, the deck stays on its loading
 * page, even on a page that arrives with an earlier recipe already on it.
 *
 * A new Pro member (recording 01a261b4, 2026-12-10, Android Chrome) imported a
 * second recipe from a landing page. /print reopened with her first card plus
 * the loading page for the new one. The deck went to the loading page, then
 * jumped back up to the old card when that card's layout landed: its "first
 * layout" reset always parked on page one. She pressed Print, and printed
 * the old recipe again.
 */
test.describe("an earlier card on the page", () => {
  test.use({ viewport: { width: 360, height: 640 } });

  test("the deck waits on the new recipe's loading page, not the card before it", async ({ page }) => {
    await page.goto("/print-recipe-from-website");
    const field = page.getByPlaceholder("Paste a recipe link").first();
    await expect(async () => {
      await field.fill(LINK);
      await field.press("Enter");
      await expect(page).toHaveURL(/\/print$/, { timeout: 5_000 });
    }).toPass({ timeout: 30_000 });
    await expect(page.locator(".recipe-card").filter({ hasText: RECIPE_TITLE }).first()).toBeVisible();

    // A Pro member: the next import joins this card instead of replacing it
    // (`captureImportStartsFresh`). And a parse slow enough to look at.
    await page.evaluate(() => localStorage.setItem("recipeprinter:import-unlimited:v1", "true"));
    let releaseParse = () => {};
    const parseHeld = new Promise<void>((resolve) => (releaseParse = resolve));
    await page.route("**/api/parse", async (route) => {
      if ((route.request().postData() ?? "").includes(SECOND_LINK)) await parseHeld;
      await route.continue();
    });

    await page.goto("/print-recipe-from-website");
    await expect(async () => {
      await field.fill(SECOND_LINK);
      await field.press("Enter");
      await expect(page).toHaveURL(/\/print$/, { timeout: 5_000 });
    }).toPass({ timeout: 30_000 });

    const deck = page.locator("#recipe-page-deck");
    const loadingPage = deck.locator("[data-pending-page]");
    await expect(loadingPage).toBeVisible();
    await expect(deck.locator(".recipe-card").filter({ hasText: RECIPE_TITLE }).first()).toBeAttached();
    await deckSettled(page);

    // The loading page is the one in the middle of the deck.
    const inView = await page.evaluate(() => {
      const deckEl = document.querySelector("#recipe-page-deck")!.getBoundingClientRect();
      const pending = document.querySelector("#recipe-page-deck [data-pending-page]")!.getBoundingClientRect();
      const middle = deckEl.top + deckEl.height / 2;
      return pending.top <= middle && pending.bottom >= middle;
    });
    releaseParse();
    expect(inView, "the deck shows the recipe being read").toBe(true);
  });
});
