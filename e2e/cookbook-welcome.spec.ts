import { expect, test } from "./guarded";
import { LINK, RECIPE_TITLE, closeCookbookWalkthrough, reachWelcomeAddStep } from "./workspace";

/**
 * A new cookbook's welcome ends on its recipes (Amelia, 2026-12-16: of 86
 * people who opened an empty cookbook none bought, and every buyer had ten or
 * more). Its last step is the Add dialog itself, with the step and a title
 * over it (Amelia, 2026-12-22): adding there is adding, and the book opens
 * with the recipe in it. Started empty from a cookbook landing page.
 */
test("the new-cookbook welcome ends in the Add dialog, which adds the first recipe to the book", async ({ page }) => {
  await page.goto("/cookbook-maker");
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);

  const add = await reachWelcomeAddStep(page);
  await expect(add.getByRole("heading", { name: /Let's add your recipes/ })).toBeVisible();
  const field = add.getByPlaceholder("Paste a recipe link");
  await field.fill(LINK);
  await add.getByRole("button", { name: "Add", exact: true }).click();
  await expect(add).toHaveCount(0);
  // In the book, once: the contents page names it. (The rail's thumbnail of
  // that page draws a second copy of the list.)
  await expect(page.getByText(RECIPE_TITLE).filter({ visible: true }).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("list", { name: "Contents entries" }).first().getByRole("listitem")).toHaveCount(1);
  await expect(page.getByRole("list", { name: "Contents entries" }).first().getByText(RECIPE_TITLE)).toHaveCount(1);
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
    // Measured once the step's words have settled. Next on the last
    // picture closes the tour for the Add dialog.
    await page.waitForTimeout(400);
    if ((await tour.count()) === 0) break;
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
    await tour.getByRole("button", { name: /^Next/ }).click();
  }
  expect(cut).toEqual([]);
});

/**
 * On the narrowest phones (320px: an iPhone SE, or any iPhone with Display
 * Zoom) every step of the welcome fits the screen. On 2026-12-16 a cook's
 * last-step buttons, whose labels don't wrap, were wider than the sheet's
 * words column, so the column grew past the screen: the title and price ran
 * off the right edge and the words slid sideways under her thumb, which read
 * as the page being zoomed in.
 */
test("every step of the new-cookbook welcome fits a 320px phone", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto("/cookbook-maker");
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);
  const tour = page.locator(".cookbook-tour");
  await expect(tour).toBeVisible();

  const overflow = () =>
    page.evaluate(() => {
      const panel = document.querySelector(".cookbook-tour__panel")!.getBoundingClientRect();
      const copy = document.querySelector<HTMLElement>(".cookbook-tour__copy")!;
      const past = [...copy.querySelectorAll<HTMLElement>("*")]
        .filter((el) => el.getClientRects().length > 0)
        .map((el) => ({ el, r: el.getBoundingClientRect() }))
        .filter(({ r }) => r.width > 0 && r.right > panel.right + 0.5)
        .map(({ el, r }) => `${el.className || el.tagName} ends at ${Math.round(r.right)}`);
      return { sideways: copy.scrollWidth - copy.clientWidth, past: past.slice(0, 5) };
    });

  // The tour's own steps; the last, the Add dialog, is the Add dialog's layout.
  for (let step = 1; (await tour.count()) > 0; step++) {
    await expect(tour.locator(".cookbook-tour__count")).toContainText(`Step ${step} of`);
    expect(await overflow(), `step ${step} at 320px`).toEqual({ sideways: 0, past: [] });
    await tour.locator(".cookbook-tour__next").click();
  }
});
