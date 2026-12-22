import type { APIRequestContext, Locator, Page } from "@playwright/test";
import { expect } from "./guarded";
import reply from "./fixtures/cookpilot-reply.json";
import { returningUser, savedProjectIds, savedProjectText, signIn } from "./account";

/**
 * Driving the print workspace: starting a book, reaching a page, and waiting
 * for it to hold still. Shared by every spec that builds something.
 */

export const LINK = "https://www.wikipedia.org/recipes/lemon-herb-chicken";
export const RECIPE_TITLE = reply.recipe.title;

/**
 * Runs the page's clock from the day before Studio went on sale
 * (lib/studioProduct.ts STUDIO_LAUNCHED_AT_MS), still ticking, so a book the
 * test starts is one started before Studio: it keeps the free design tools
 * (chapters, themes, layouts, page editing) for good, as such books do for
 * customers (lib/access/plans.ts isGrandfatheredBook). For specs about those
 * tools themselves; a book started today is Studio's, and the specs about
 * buying test that. Call before the first `goto`; it holds for every tab the
 * test opens.
 */
export async function bookStartedBeforeStudio(page: Page): Promise<void> {
  await page.context().addInitScript((startMs) => {
    const RealDate = Date;
    const shift = startMs - RealDate.now();
    class ShiftedDate extends RealDate {
      constructor(...args: unknown[]) {
        if (args.length === 0) super(RealDate.now() + shift);
        else super(...(args as [string]));
      }
      static now() {
        return RealDate.now() + shift;
      }
    }
    (globalThis as { Date: DateConstructor }).Date = ShiftedDate as DateConstructor;
  }, Date.UTC(2026, 11, 11, 12, 0, 0));
}

/**
 * Every new cookbook opens under its walkthrough; this closes it as a cook
 * would (Escape, or the X).
 */
export async function closeCookbookWalkthrough(page: Page): Promise<void> {
  const tour = page.locator(".cookbook-tour");
  await expect(tour).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tour).toHaveCount(0);
}

/** Next through a new cookbook's welcome to its last step, the recipes. */
export async function reachWelcomeRecipeStep(page: Page): Promise<Locator> {
  const tour = page.locator(".cookbook-tour");
  await expect(tour).toBeVisible();
  for (let i = 0; i < 3 && (await page.locator(".cookbook-tour__next").isVisible()); i++) {
    await page.locator(".cookbook-tour__next").click();
  }
  await expect(tour.getByText("Step 3 of 3")).toBeVisible();
  return tour;
}

/**
 * A new cookbook's first recipe, from one link, as a cook adds it: the
 * welcome ends on "Let's add your recipes", which imports right there. A cook
 * with saved recipes finds none of them picked (they're picked from Apps), and
 * any that are get cleared, so the book starts with the link alone. Leaves the book open with
 * the recipe in it, or on its way.
 */
export async function addFirstRecipe(page: Page, link: string = LINK): Promise<void> {
  const tour = await reachWelcomeRecipeStep(page);
  const field = tour.getByPlaceholder("Paste a recipe link");
  await expect(field).toBeVisible();
  await expect(tour.getByText("Finding your recipes…")).toHaveCount(0, { timeout: 15_000 });
  const summary = tour.locator(".cookbook-tour__picked-head");
  if (await summary.isVisible()) {
    await summary.click();
    await tour.getByRole("button", { name: "Clear selection" }).click();
    // Only picked recipes are listed, so with none picked the list and its
    // summary are gone (Amelia, 2026-12-20).
    await expect(summary).toHaveCount(0);
  }
  await field.fill(link);
  await field.press("Enter");
  await expect(tour.locator(".cookbook-tour__added")).toContainText("added", { timeout: 30_000 });
  await tour.getByRole("button", { name: "Create cookbook" }).click();
  await expect(tour).toHaveCount(0);
}

/** Signs in, starts a cookbook from one link, and returns the project's id once it is on the account with that recipe. */
export async function startCookbook(
  page: Page,
  request: APIRequestContext,
  account?: { email: string; uid: string },
): Promise<{ uid: string; email: string; projectId: string }> {
  const { email, uid } = account ?? (await returningUser(request));
  if (!account) await signIn(page, email);
  else await page.goto("/");
  const before = await savedProjectIds(request, uid);

  const tab = page.getByRole("tab", { name: /cookbook/i });
  // A tab pressed while the page is still settling after sign-in can be lost.
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1_000 });
  }).toPass();
  // The Cookbook tab opens an empty book (no link field) under its welcome;
  // the recipe goes in from inside it, as a cook's first one does.
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);
  // A first book's welcome ends on its recipes, imported right there.
  await addFirstRecipe(page);
  await expect(page.locator("#recipe-add-dialog-title")).toHaveCount(0);
  // The first match can be the page rail, which a phone keeps hidden.
  await expect(page.getByText(RECIPE_TITLE).filter({ visible: true }).first()).toBeVisible();

  let projectId = "";
  await expect(async () => {
    projectId = (await savedProjectIds(request, uid)).find((id) => !before.includes(id)) ?? "";
    expect(projectId).toBeTruthy();
    // With its recipe: a cookbook is saved the moment it exists, still empty,
    // and the recipe lands in a later save.
    expect(await savedProjectText(request, uid, projectId)).toContain(RECIPE_TITLE);
  }).toPass();
  return { uid, email, projectId };
}

/** Recipe design's Customize tab, for every recipe (the panel's book-wide
    settings). */
export async function showBookSettings(page: Page) {
  await expect(page.getByRole("complementary", { name: "Recipe design" })).toBeVisible();
  const customize = page.getByRole("button", { name: "Customize", exact: true }).filter({ visible: true });
  if ((await customize.count()) > 0 && (await customize.first().getAttribute("aria-pressed")) !== "true") {
    await customize.first().click();
  }
}

/** Recipe design's Basics tab, where every theme's tile is. A pick stays
    there; calling this again is harmless. */
export async function openThemes(page: Page) {
  const basics = page.getByRole("button", { name: "Basics", exact: true }).filter({ visible: true });
  if ((await basics.count()) > 0) await basics.first().click();
  await expect(page.locator(".recipe-template-option").filter({ visible: true }).first()).toBeVisible();
}

/** Sets every recipe's Photo placement, from Recipe design's Customize. */
/** Opens one of Customize's sections (Theme customization, Recipe layout,
    Photos, Recipe headings & fields) if it's closed. */
export async function openCustomizeSection(page: Page, name: string) {
  await showBookSettings(page);
  const toggle = page.locator(".recipe-design-section__toggle").filter({ hasText: name }).filter({ visible: true }).first();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
}

export async function choosePhotoPlacement(page: Page, placement: string) {
  await openCustomizeSection(page, "Photos");
  const trigger = page.getByRole("button", { name: /^Photo placement/ }).filter({ visible: true }).first();
  if ((await trigger.innerText()).trim() === placement) return;
  await trigger.click();
  await page.getByRole("menuitemradio", { name: new RegExp(`^${placement}`) }).click();
  await expect(trigger).toContainText(placement);
}

/** Picks a theme from the library. */
export async function pickTheme(page: Page, theme: string) {
  await openThemes(page);
  const option = page.locator(`.recipe-template-option--${theme}`).filter({ visible: true });
  // The seasonal themes sit behind their own toggle.
  if ((await option.count()) === 0) await page.getByRole("button", { name: /seasonal themes/i }).filter({ visible: true }).first().click();
  await option.first().click();
}

/** The page the deck is showing, where its editable fields are. */
export const selectedPage = (page: Page): Locator => page.getByRole("region", { name: "Selected page" });

/** Picking a page smooth-scrolls the deck to it; a click during the scroll
    lands on whatever passes under it. Wait until it has stopped. */
export async function deckSettled(page: Page) {
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);
  const deck = page.locator("#recipe-page-deck");
  let last = -1;
  await expect
    .poll(async () => {
      const now = await deck.evaluate((el) => el.scrollTop + el.scrollLeft).catch(() => 0);
      const still = now === last;
      last = now;
      return still;
    }, { intervals: [150] })
    .toBe(true);
}

/** Opens the recipe's own page from the page rail (desktop). */
export async function openRecipePage(page: Page) {
  await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: new RegExp(RECIPE_TITLE) }).click();
  await deckSettled(page);
}

/** The header's save state once everything has been written. */
export async function saved(page: Page) {
  await expect(page.getByRole("banner").getByRole("button", { name: "Saved to Projects" })).toBeVisible();
}
