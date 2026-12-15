import { expect, test } from "./guarded";
import { deckSettled } from "./workspace";

/**
 * Scrolled onto a failed import, the deck kept showing the toolbar of the
 * recipe above it, and its Delete deleted that recipe (Amelia, 2026-12-15).
 *
 * The rule, on a phone and a computer: the only toolbar showing is the failed
 * card's own, and its Delete removes the failure and nothing else. Real
 * scrolling and layout pick the current card, so a real browser. The deck is
 * opened from session storage: no import, nothing billed.
 */

const recipe = (id: string, title: string) => ({
  id,
  method: "manual",
  source: "test",
  status: "ready",
  title,
  addedAt: 0,
  recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix and bake." }] },
});
const failed = {
  id: "f1",
  method: "url",
  source: "example.com",
  status: "error",
  title: "example.com",
  addedAt: 0,
  originalUrl: "https://example.com/recipes/anything",
  error: "We couldn't find a recipe on that page.",
  errorCode: "no_recipe",
};

test("a failed import's toolbar acts on the failed import", async ({ page }) => {
  for (const size of [
    { width: 1280, height: 900 },
    { width: 390, height: 844 },
  ]) {
    const at = `${size.width}x${size.height}`;
    await page.setViewportSize(size);
    await page.goto("/robots.txt");
    await page.evaluate((seed) => {
      sessionStorage.clear();
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify(seed));
      sessionStorage.setItem(
        "recipeprinter:print-job:current:v1",
        JSON.stringify({ ids: seed.map((item: { id: string }) => item.id) }),
      );
    }, [recipe("r1", "Pancakes"), recipe("r2", "Waffles"), failed]);
    await page.goto("/print");
    const deck = page.locator("#recipe-page-deck");
    const failedCard = deck.locator('[data-failed-import-id="f1"]');
    await expect(deck.locator(".recipe-card").filter({ hasText: "Waffles" }).first(), at).toBeVisible({ timeout: 60_000 });
    await deckSettled(page);

    await failedCard.evaluate((el) => el.scrollIntoView({ block: "center", inline: "center" }));
    await deckSettled(page);
    await expect(failedCard, at).toHaveAttribute("aria-current", "true");

    // No other page's bar is showing while the failure is the current card.
    const otherBars = () =>
      page.evaluate(
        () =>
          Array.from(document.querySelectorAll<HTMLElement>(".recipe-page-toolbar")).filter(
            (bar) => bar.getClientRects().length > 0 && !bar.closest("[data-failed-import-id]"),
          ).length,
      );
    await expect.poll(otherBars, { message: at }).toBe(0);

    const bar = failedCard.locator(".recipe-page-toolbar");
    await expect(bar.getByRole("button", { name: "Change recipe" }), at).toBeVisible();
    // Dispatched, not clicked: before a click Playwright scrolls the button into
    // view, and WebKit scrolls a sticky bar to where it would be unstuck, which
    // carries the deck off the card (page-toolbar.spec.ts meets the same).
    await expect(bar.getByRole("button", { name: /Delete/ }), at).toBeInViewport();
    await bar.getByRole("button", { name: /Delete/ }).dispatchEvent("click");

    await expect(failedCard, at).toHaveCount(0);
    for (const title of ["Pancakes", "Waffles"]) {
      await expect(deck.locator(".recipe-card").filter({ hasText: title }).first(), `${at}: ${title}`).toBeAttached();
    }
  }
});
