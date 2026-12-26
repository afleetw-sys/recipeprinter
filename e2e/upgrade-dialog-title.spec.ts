import type { Page } from "@playwright/test";
import { firestoreRunning } from "./account";
import { expect, test } from "./guarded";
import { startCookbook } from "./workspace";

/**
 * On a computer an upgrade dialog's title uses its whole column (Amelia,
 * 2026-12-10: "why do the titles on the dialogs wrap way early"). It kept
 * 40px clear for the close button, which on a computer sits over the
 * picture, so "Upgrade to print 4×6 recipe cards" broke onto two lines with
 * room to spare. On a phone the button is over the text, and the room stays.
 */

const recipe = {
  title: "Tomato Soup",
  servings: "4",
  ingredients: [{ raw: "6 tomatoes" }],
  instructions: [{ step: 1, text: "Simmer, then blend." }],
};

async function openDeck(page: Page, size: string) {
  await page.addInitScript(
    ({ item }) => {
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: [item.id] }));
      window.print = () => {};
    },
    { item: { id: "title-1", method: "text", source: "test", status: "ready", title: recipe.title, recipe } },
  );
  await page.goto(`/print?ids=title-1&size=${size}&template=document`);
  await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible();
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);
}

/** How many lines the title takes, and whether it runs under the close button. */
function titleLayout(page: Page) {
  return page.locator("#pro-upgrade-title").evaluate((title) => {
    const style = getComputedStyle(title);
    const lineHeight = parseFloat(style.lineHeight);
    const box = title.getBoundingClientRect();
    const close = title.closest("[role=dialog]")!.querySelector('[aria-label="Close"]')!.getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(title);
    const text = range.getBoundingClientRect();
    const overlapsClose = text.right > close.left && text.left < close.right && text.top < close.bottom && text.bottom > close.top;
    return { lines: Math.round(box.height / lineHeight), overlapsClose };
  });
}

test("an upgrade dialog's title uses its column on a computer, and clears the close button on a phone", async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 800, oneLine: true },
    { width: 390, height: 844, oneLine: false },
  ]) {
    await page.setViewportSize(viewport);
    await openDeck(page, "card-6x4");
    await page
      .locator(".recipe-print-topbar button, button.recipe-mobile-actions__print")
      .filter({ hasText: /^Print$/, visible: true })
      .click();
    await expect(page.locator("#pro-upgrade-title")).toBeVisible();
    const { lines, overlapsClose } = await titleLayout(page);
    if (viewport.oneLine) expect(lines, `${viewport.width}px wide`).toBe(1);
    expect(overlapsClose, `${viewport.width}px wide`).toBe(false);
  }
});

// Two of Studio's titles ran under the close button on a phone, found
// 2026-12-24: only a cookbook tool opens them, and their dialog kept no room.
test("a cookbook tool's title clears the close button on a phone", async ({ page, request }) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator, which needs Java");
  await startCookbook(page, request);
  await page.getByRole("button", { name: "More add options" }).click();
  await page.getByRole("menuitem", { name: "Add chapter" }).click();
  await expect(page.locator("#pro-upgrade-title")).toBeVisible();
  for (const width of [390, 375]) {
    await page.setViewportSize({ width, height: 844 });
    expect((await titleLayout(page)).overlapsClose, `${width}px wide`).toBe(false);
  }
});
