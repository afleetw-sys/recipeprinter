import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";

/**
 * Print calls `window.print()` inside the click that asked for it.
 *
 * Safari only opens its print sheet straight away from inside the cook's own
 * click. Called anywhere later — after an `await`, a frame, a timer — it is
 * "automatic printing": Safari's "this webpage is trying to print" alert, or
 * nothing at all. The Print button once awaited two frames (to paint a
 * spinner) before printing, and on Safari it took three clicks and a reload to
 * get a dialog (2026-10-01). This fails if anything is ever put back between
 * the click and `print()`.
 */

const recipe = {
  title: "Tomato Soup",
  servings: "4",
  ingredients: [{ raw: "6 tomatoes" }, { raw: "1 onion" }],
  instructions: [{ step: 1, text: "Simmer everything for twenty minutes, then blend." }],
};

/** A one-recipe deck on /print, with `window.print()` recording whether it ran
    inside a click. */
async function openDeck(page: Page, { firstPrint = false } = {}) {
  await page.addInitScript(
    ({ item, firstPrint }) => {
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: [item.id] }));
      // Past the one-time "Have more recipes to print?" (lib/postPrintDialog),
      // unless this is the cook's first print.
      if (!firstPrint) localStorage.setItem("recipeprinter:another-recipe-prompt-seen:v1", "1");
      // True from a click until the next macrotask: any frame, timer or await
      // on one between the click and print() lands after it has reset.
      let inClick = false;
      document.addEventListener(
        "click",
        () => {
          inClick = true;
          setTimeout(() => (inClick = false), 0);
        },
        true,
      );
      const calls: boolean[] = [];
      (window as unknown as { __printCalls: boolean[] }).__printCalls = calls;
      window.print = () => {
        calls.push(inClick);
      };
    },
    { item: { id: "button-1", method: "text", source: "test", status: "ready", title: recipe.title, recipe }, firstPrint },
  );
  // Letter, a free theme, one recipe: nothing between this click and printing.
  await page.goto("/print?ids=button-1&size=letter&template=document");
  await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible();
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);

  // The top bar's Print on a desktop, the bottom bar's on a phone. Both go
  // through the same handler, and Safari asks the same of both.
  return page
    .locator(".recipe-print-topbar button, button.recipe-mobile-actions__print")
    .filter({ hasText: /^Print$/, visible: true });
}

const printCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __printCalls: boolean[] }).__printCalls);

test("Print calls window.print() inside the click", async ({ page }) => {
  const print = await openDeck(page);
  await print.click();
  await expect.poll(() => printCalls(page)).toEqual([true]);
});

/**
 * A free cook's first Print asks "Have more recipes to print?" instead, and
 * its Print this recipe has to print inside its own click: Safari refuses a
 * print() anywhere else.
 */
test("the first Print asks first, and Print this recipe prints inside its click", async ({ page }) => {
  const print = await openDeck(page, { firstPrint: true });
  await print.click();
  const ask = page.getByRole("dialog").filter({ has: page.locator("#print-success-title") });
  await expect(ask).toBeVisible();
  expect(await printCalls(page)).toEqual([]);

  // The dialog's second action, by its place rather than its words.
  await ask.locator(".another-recipe__actions .btn-secondary").click();
  await expect.poll(() => printCalls(page)).toEqual([true]);
  await expect(ask).toHaveCount(0);
});

/**
 * A press on the button's icon prints too.
 *
 * Pressing Print swaps its printer icon for a spinner (see `pressPrint`). When
 * the press landed on the icon, the element under the pointer was gone by the
 * release, and Chrome and Safari fire no click for a press whose target has
 * left the page: the first click did nothing and the cook had to click again
 * (PostHog replay, 2026-10-04). Every `.btn` that swaps its icon is exposed the
 * same way, so this presses the icon itself rather than the label.
 */
test("pressing Print's icon prints on the first click", async ({ page }) => {
  const print = await openDeck(page);
  const icon = await print.locator("svg").first().boundingBox();
  if (!icon) throw new Error("Print has no icon");
  await page.mouse.move(icon.x + icon.width / 2, icon.y + icon.height / 2);
  await page.mouse.down();
  // A real press lasts a moment, long enough for the press to re-render the
  // button before the release.
  await page.waitForTimeout(80);
  await page.mouse.up();
  await expect.poll(() => printCalls(page)).toEqual([true]);
});
