import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { firestoreRunning, returningUser, savedProjectIds, savedProjectText, signIn } from "./account";

/**
 * A paywall offers its free way on as an action, and taking it finishes what
 * the cook set out to do (Amelia, 2026-12-10). Which way each door offers is
 * lib/proUpgradeCopy.test.ts; this is the part that needs a real page: after
 * the free way, the original task goes through.
 *
 * Nothing leaves localhost: the deck is seeded, and Change recipe's import is
 * answered by the CookPilot stand-in (e2e/stubs/cookpilot.mjs).
 */

const recipe = {
  title: "Tomato Soup",
  servings: "4",
  ingredients: [{ raw: "6 tomatoes" }, { raw: "1 onion" }],
  instructions: [{ step: 1, text: "Simmer everything for twenty minutes, then blend." }],
};

/** A signed-out, free one-recipe deck at `size`, with `window.print()` recorded. */
async function openDeck(page: Page, size: string) {
  await page.addInitScript(
    ({ item }) => {
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: [item.id] }));
      // Past the one-time "Have more recipes to print?" (lib/postPrintDialog).
      localStorage.setItem("recipeprinter:another-recipe-prompt-seen:v1", "1");
      const calls: number[] = [];
      (window as unknown as { __printCalls: number[] }).__printCalls = calls;
      window.print = () => {
        calls.push(Date.now());
      };
    },
    { item: { id: "free-way-1", method: "text", source: "test", status: "ready", title: recipe.title, recipe } },
  );
  await page.goto(`/print?ids=free-way-1&size=${size}&template=document`);
  await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible();
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);
}

const printButton = (page: Page) =>
  page.locator(".recipe-print-topbar button, button.recipe-mobile-actions__print").filter({ hasText: /^Print$/, visible: true });
const printCalls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __printCalls: number[] }).__printCalls.length);
// Dialogs by what they are (their title's id), not their words.
const proDialog = (page: Page) => page.getByRole("dialog").filter({ has: page.locator("#pro-upgrade-title") });

test("a Pro card size stops Print, and the free way prints on the next press", async ({ page }) => {
  await openDeck(page, "card-6x4");
  await printButton(page).click();
  await expect(proDialog(page)).toBeVisible();
  expect(await printCalls(page)).toBe(0);

  await proDialog(page).locator('[data-free-way="revert"]').click();
  await expect(proDialog(page)).toHaveCount(0);
  // The cook's own next press prints (an iPhone needs it to be theirs).
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);
  await printButton(page).click();
  await expect.poll(() => printCalls(page)).toBe(1);
  await expect(proDialog(page)).toHaveCount(0);
});

test("a Pro theme on 4×6 cards clears in one go, with no second paywall", async ({ page }) => {
  await openDeck(page, "card-6x4");
  // Picked here: a locked theme in the link opens as a free one.
  await page.locator(".recipe-template-option--bistro").click();
  await expect(page.locator(".recipe-template-option--bistro")).toHaveAttribute("aria-pressed", "true");
  await printButton(page).click();
  await proDialog(page).locator('[data-free-way="revert"]').click();
  await expect(proDialog(page)).toHaveCount(0);
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);
  await printButton(page).click();
  await expect.poll(() => printCalls(page)).toBe(1);
  await expect(proDialog(page)).toHaveCount(0);
});

test("on a phone, choosing a free theme shows the themes, and the next press prints", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openDeck(page, "letter");
  const themes = page.locator(".recipe-design-panel.is-mobile-open");
  await page.locator(".recipe-mobile-toolbar__btn").filter({ hasText: "Theme" }).click();
  await themes.locator(".recipe-template-option--bistro").click();
  await themes.getByRole("button", { name: "Close recipe design" }).click();
  await expect(themes).toHaveCount(0);
  await printButton(page).click();
  await proDialog(page).locator('[data-free-way="revert"]').click();
  await expect(themes.locator(".recipe-template-option--document")).toHaveAttribute("aria-pressed", "true");
  // The sheet stays open to try themes; closed, the next press prints.
  await themes.locator(".recipe-template-option--document").click();
  await themes.getByRole("button", { name: "Close recipe design" }).click();
  await expect(themes).toHaveCount(0);
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);
  await printButton(page).click();
  await expect.poll(() => printCalls(page)).toBe(1);
  await expect(proDialog(page)).toHaveCount(0);
});

test("Add more's Change recipe swaps the recipe instead of adding one", async ({ page }) => {
  await openDeck(page, "letter");
  await page.getByRole("button", { name: /^Add more\b/ }).filter({ visible: true }).first().click();
  await expect(proDialog(page)).toBeVisible();

  await proDialog(page).locator('[data-free-way="swap"]').click();
  const link = page.getByRole("dialog").getByPlaceholder("Paste a recipe link");
  await link.fill("https://www.wikipedia.org/recipes/lemon-herb-chicken");
  await link.press("Enter");

  // The new recipe took the old one's place: still one recipe, not Tomato Soup.
  await expect(page.locator("#recipe-page-deck .recipe-card").filter({ hasText: recipe.title })).toHaveCount(0);
  await expect(page.locator("#recipe-page-deck .recipe-card")).toHaveCount(1);
  await printButton(page).click();
  await expect.poll(() => printCalls(page)).toBe(1);
  await expect(proDialog(page)).toHaveCount(0);
});

test("several recipes stop Print, and one prints on its own while the job stays saved", async ({ page, request }) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator, which needs Java");
  const { email, uid } = await returningUser(request);
  await signIn(page, email);
  // Two recipes on a free account: cards kept from when it had Pro, say.
  const second = { ...recipe, title: "Garlic Bread", ingredients: [{ raw: "1 baguette" }] };
  await page.evaluate(
    ({ items }) => {
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify(items));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: items.map((i) => i.id) }));
    },
    {
      items: [
        { id: "solo-1", method: "text", source: "test", status: "ready", title: recipe.title, recipe },
        { id: "solo-2", method: "text", source: "test", status: "ready", title: second.title, recipe: second },
      ],
    },
  );
  await page.addInitScript(() => {
    // Past the one-time "Have more recipes to print?" (lib/postPrintDialog).
    localStorage.setItem("recipeprinter:another-recipe-prompt-seen:v1", "1");
    const calls: number[] = [];
    (window as unknown as { __printCalls: number[] }).__printCalls = calls;
    window.print = () => {
      calls.push(Date.now());
    };
  });
  await page.goto("/print?ids=solo-1,solo-2&size=letter&template=document");
  await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible();
  // Two recipes keep themselves for a signed-in cook.
  await expect.poll(() => savedProjectIds(request, uid), { timeout: 20_000 }).toHaveLength(1);
  const [kept] = await savedProjectIds(request, uid);

  await printButton(page).click();
  await expect(proDialog(page)).toBeVisible();
  await proDialog(page).locator('[data-free-way="solo"]').click();

  await expect(page).toHaveURL(/\/print(\?|$)/);
  await expect(page.locator("#recipe-page-deck .recipe-card")).toHaveCount(1);
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);
  await printButton(page).click();
  await expect.poll(() => printCalls(page)).toBe(1);
  await expect(proDialog(page)).toHaveCount(0);
  // The job it came from is still saved with both recipes.
  const text = await savedProjectText(request, uid, kept!);
  expect(text).toContain(recipe.title);
  expect(text).toContain(second.title);
});

test("a link with several recipes: a look at the plans, or a reload there, loses nothing", async ({ page }) => {
  await page.addInitScript(
    ({ base }) => {
      if (sessionStorage.getItem("seeded")) return;
      sessionStorage.setItem("seeded", "1");
      const recipes = ["Soup", "Bread", "Pie"].map((title) => ({ ...base, title }));
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([{ id: "found-1", method: "url", source: "https://example.com/roundup", status: "parsing", title: "Roundup" }]));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["found-1"] }));
      sessionStorage.setItem("recipeprinter:recipe-choice:v1", JSON.stringify({ itemId: "found-1", source: "url", recipes, metered: false }));
    },
    { base: recipe },
  );
  await page.goto("/print?ids=found-1&size=letter&template=document");
  const picker = page.getByRole("dialog").filter({ hasText: "Pie" });
  const lookAtPlans = async () => {
    await picker.getByRole("button", { name: /^Get all/ }).click();
    await expect(proDialog(page)).toBeVisible();
  };
  await picker.getByText("Pie", { exact: true }).click();
  await lookAtPlans();
  await page.reload();
  await lookAtPlans();
  await proDialog(page).locator('[data-free-way="add_one"]').click();
  await expect(proDialog(page)).toHaveCount(0);
  await expect(picker.getByText("Soup", { exact: true })).toBeVisible();
  await picker.getByRole("button", { name: "Add recipe" }).click();
  await expect(page.locator("#recipe-page-deck .recipe-card")).toHaveCount(1);
  await expect(page.locator("#recipe-page-deck .recipe-card")).toContainText("Pie");
});
