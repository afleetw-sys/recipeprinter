import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, startAddingRecipes } from "./workspace";

/**
 * The welcome a new cookbook opens with ends on "Start adding recipes". It used
 * to just close itself, leaving a cook with an empty book and no idea where
 * adding happens. Pressing it has to put them in the Add recipes dialog.
 *
 * Started empty from a cookbook landing page, so nothing is imported.
 */
test("the new-cookbook welcome's Start adding recipes opens Add recipes", async ({ page }) => {
  await page.goto("/cookbook-maker");
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);

  await startAddingRecipes(page);

  // The Add dialog by its heading, not its words: from here it's titled for
  // the first recipe.
  await expect(page.locator("#recipe-add-dialog-title")).toBeVisible();
});

/**
 * A signed-out cook's way to keep a book is Save, which signs them in. The
 * phone's top bar offered it from the start, but the desktop header held it
 * back until the first recipe, so an empty book on a computer had no Save at
 * all. Every width offers it on a book that hasn't had a recipe yet: the save
 * cloud in the header, and a row of the "⋯" in the phone's top bar.
 */
test("a new signed-out cookbook offers Save at every width", async ({ page }) => {
  const missing: string[] = [];
  for (const { name, width, height } of [
    { name: "desktop", width: 1440, height: 900 },
    { name: "phone", width: 390, height: 844 },
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/");
    const tab = page.getByRole("tab", { name: /cookbook/i });
    await expect(async () => {
      await tab.click();
      await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1_000 });
    }).toPass();
    await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
    await expect(page).toHaveURL(/\/print$/);
    // Every new book opens with its welcome, the Cookbook tab's included.
    await closeCookbookWalkthrough(page);

    // The save cloud on a computer; in the phone layout, a row of the bar's
    // "⋯" (Amelia, 2026-12-16). By the layout shown, not the width: a phone
    // keeps the phone layout in a wide window.
    const phoneBar = page.locator(".recipe-mobile-topbar");
    const phone = await phoneBar.isVisible();
    if (phone) await phoneBar.getByRole("button", { name: "More", exact: true }).click();
    const save = page.getByRole(phone ? "menuitem" : "button", { name: "Sign in to save to Projects" });
    await save
      .filter({ visible: true })
      .first()
      .waitFor({ state: "visible", timeout: 5_000 })
      .catch(() => missing.push(name));
    if (phone) await page.keyboard.press("Escape");
  }
  expect(missing).toEqual([]);
});

/**
 * The welcome's pictures are drawn for the computer's tall panel (1440×1600).
 * When each step's height followed its words alone, a short step showed its
 * picture in a wide, short box with object-fit: cover and cut a quarter off
 * its top and bottom, so every picture looked squashed. On a computer every
 * step shows the whole picture: how much of it is visible, whatever the box's
 * shape and the fit, must be all of it.
 */
test("the new-cookbook welcome shows every picture whole", async ({ page, isMobile }) => {
  test.skip(isMobile, "the computer's tall picture panel; the phone's band is its own layout");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/cookbook-maker");
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);
  const tour = page.locator(".cookbook-tour");
  await expect(tour).toBeVisible();

  const cut: string[] = [];
  for (let step = 1; ; step++) {
    // Measured once the step's words have settled.
    await page.waitForTimeout(400);
    const shown = await page.locator(".cookbook-tour__picture.is-active img").evaluate((img: HTMLImageElement) => {
      const box = img.getBoundingClientRect();
      const boxRatio = box.width / box.height;
      const drawn = img.naturalWidth / img.naturalHeight;
      const fit = getComputedStyle(img).objectFit;
      // The share of the picture on screen: cover crops the longer way,
      // contain and fill keep all of it.
      return fit === "cover" ? Math.min(boxRatio / drawn, drawn / boxRatio) : fit === "none" ? 0 : fit === "fill" ? Math.min(boxRatio / drawn, drawn / boxRatio) : 1;
    });
    if (shown < 0.97) cut.push(`step ${step}: ${Math.round(shown * 100)}% shown`);
    const next = tour.getByRole("button", { name: /^Next/ });
    if (!(await next.isVisible())) break;
    await next.click();
  }
  expect(cut).toEqual([]);
});
