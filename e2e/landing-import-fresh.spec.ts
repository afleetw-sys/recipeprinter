import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { LINK, RECIPE_TITLE, startAddingRecipes } from "./workspace";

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
