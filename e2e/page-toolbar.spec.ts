import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { deckSettled, startAddingRecipes, bookStartedBeforeStudio } from "./workspace";

// About the design tools themselves, on a book that keeps them free.
test.beforeEach(({ page }) => bookStartedBeforeStudio(page));

/**
 * The bar over a deck page is one row at every width. Where its controls do
 * not fit, the ones that fall off the end go into a More menu instead of the
 * bar wrapping onto a second line (a phone showed the link and delete icons
 * sitting alone on a row of their own under the rest).
 *
 * Real layout, so a real browser: jsdom has no widths to run out of.
 */

const LINK = "https://www.wikipedia.org/recipes/lemon-herb-chicken";

/**
 * Imports a recipe with no time or servings, the state in the report. Missing
 * both, the toolbar has its "+" for adding them as well as every other
 * button, which is what pushed the icons off a phone's row. Long enough to run onto the
 * card's back, so Front/Back is in the bar too.
 */
async function importLink(page: Page) {
  await page.route("**/api/parse", async (route) => {
    const response = await route.fetch();
    const body = await response.json();
    for (const recipe of body.recipes ?? []) {
      for (const key of ["totalTime", "cookTime", "prepTime", "servings", "yield"]) delete recipe[key];
      recipe.instructions = Array.from({ length: 20 }, () => recipe.instructions ?? []).flat();
    }
    await route.fulfill({ response, json: body });
  });
  await page.goto("/");
  const field = page.getByPlaceholder("Paste a recipe link");
  await expect(async () => {
    await field.fill(LINK);
    await field.press("Enter");
    await expect(page).toHaveURL(/\/print$/, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

const bar = (page: Page) => page.locator(".recipe-page-toolbar").filter({ visible: true }).first();

/** The recipe has no time or servings, so the bar has its "+" too. */
async function expectAddButton(page: Page) {
  await expect(bar(page).locator(".recipe-page-toolbar__btn--fields")).toBeVisible();
}
/** Every shown group's box, relative to the bar. */
async function groupBoxes(page: Page) {
  return bar(page).evaluate((node) => {
    const outer = node.getBoundingClientRect();
    return (Array.from(node.children) as HTMLElement[])
      .filter((child) => child.getClientRects().length > 0 && getComputedStyle(child).visibility !== "hidden")
      .map((child) => {
        const rect = child.getBoundingClientRect();
        return {
          top: rect.top - outer.top,
          bottom: rect.bottom - outer.top,
          left: rect.left - outer.left,
          right: rect.right - outer.left,
          barWidth: outer.width,
        };
      });
  });
}

for (const width of [320, 360, 375, 390, 430, 600, 820, 1280]) {
  test(`the page toolbar is one row at ${width}px, with nothing lost`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await importLink(page);
    await expect(bar(page)).toBeVisible();
    // Let the bar settle after the deck finishes sizing itself.
    await expect(async () => {
      const boxes = await groupBoxes(page);
      expect(boxes.length).toBeGreaterThan(0);
      const firstBottom = Math.min(...boxes.map((box) => box.bottom));
      // One row: no group starts below another group's bottom edge.
      for (const box of boxes) expect(box.top).toBeLessThan(firstBottom);
      // And nothing is drawn outside the bar.
      for (const box of boxes) {
        expect(box.left).toBeGreaterThanOrEqual(-0.5);
        expect(box.right).toBeLessThanOrEqual(box.barWidth + 0.5);
      }
    }).toPass({ timeout: 10_000 });

    // Delete is on every page. Wherever the width put it, it is reachable:
    // in the bar, or in the More menu.
    const deleteInBar = bar(page).getByRole("button", { name: /^Delete / });
    if (await deleteInBar.isVisible()) return;
    await bar(page).getByRole("button", { name: "More" }).click();
    await expect(page.getByRole("menuitem", { name: "Delete" })).toBeVisible();
  });
}

/**
 * Zoomed in, the card is taller (and wider) than the deck, and scrolling down
 * it carried the bar off the top with the card's top edge: the photo, link and
 * Done buttons were gone until you scrolled all the way back. The bar stays in
 * view for as long as any of its page is, and no wider than the deck. Desktop
 * and phone share the deck zoom, so both are checked (and a desktop window
 * narrow enough to squeeze the deck), at both ends of the page and both sides.
 */
test("the page toolbar stays on screen while a zoomed-in page is scrolled", async ({ page, isMobile }) => {
  // The widths are set here; the phone project's emulated device has no wheel.
  test.skip(isMobile, "covered at phone width by the desktop projects");
  await page.setViewportSize({ width: 1280, height: 800 });
  await importLink(page);
  // With the bar at its widest, as when it ran off the side of a narrow deck.
  await expectAddButton(page);
  for (const width of [1280, 900, 390]) {
    await page.setViewportSize({ width, height: 800 });
    await expect(bar(page)).toBeVisible();
    const deck = page.locator("#recipe-page-deck");
    const box = await deck.boundingBox();
    if (!box) throw new Error("no deck");

    // Pinch in (ctrl+wheel is the trackpad pinch) until the page is past the
    // deck in both directions.
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.keyboard.down("Control");
    for (let i = 0; i < 12; i += 1) await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    // The page itself, not the deck: how many pages the recipe fills depends
    // on the theme's face, and a second page made the deck tall on its own.
    await expect
      .poll(() =>
        deck.evaluate((el) => {
          const slide = el.querySelector<HTMLElement>(".recipe-page-slide.is-active");
          return !!slide && slide.offsetHeight > el.clientHeight && el.scrollWidth > el.clientWidth;
        }),
      )
      .toBe(true);

    const where = [
      { label: "start", top: 0.25, left: 0 },
      { label: "middle", top: 0.5, left: 0.5 },
      { label: "end", top: 0.75, left: 1 },
    ];
    for (const spot of where) {
      // Into the page itself, not the padding above or below it.
      await deck.evaluate((el, { top, left }) => {
        const slide = el.querySelector<HTMLElement>(".recipe-page-slide.is-active")!;
        el.scrollTop = slide.offsetTop + (slide.offsetHeight - el.clientHeight) * top;
        el.scrollLeft = (el.scrollWidth - el.clientWidth) * left;
      }, spot);
      await expect(async () => {
        const [deckRect, barRect] = await Promise.all([
          deck.evaluate((el) => el.getBoundingClientRect().toJSON()),
          bar(page).evaluate((el) => el.getBoundingClientRect().toJSON()),
        ]);
        const where = `${width}px, ${spot.label}`;
        expect(barRect.top, where).toBeGreaterThanOrEqual(deckRect.top - 0.5);
        expect(barRect.bottom, where).toBeLessThanOrEqual(deckRect.bottom + 0.5);
        expect(barRect.left, where).toBeGreaterThanOrEqual(deckRect.left - 0.5);
        expect(barRect.right, where).toBeLessThanOrEqual(deckRect.right + 0.5);
      }).toPass({ timeout: 5_000 });
    }
  }
});

/**
 * The bar belongs to the deck, not the page's edges. It was boxed to the page's
 * own width, so a small or zoomed-out page squeezed it: the tip wrapped and
 * buttons went into More with empty canvas either side. Wherever the deck has
 * the room, the bar is one row however small the page, and never past the
 * deck's edges.
 */
test("the page toolbar can be wider than a small page", async ({ page, isMobile }) => {
  test.skip(isMobile, "a phone's bar is already the screen's width");
  await page.setViewportSize({ width: 1440, height: 900 });
  await importLink(page);
  await expectAddButton(page);
  const deck = page.locator("#recipe-page-deck");
  const box = await deck.boundingBox();
  if (!box) throw new Error("no deck");

  // Pinch out, a step at a time, down to the smallest page.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let step = 0; step < 4; step += 1) {
    await page.keyboard.down("Control");
    for (let i = 0; i < 3; i += 1) await page.mouse.wheel(0, 100);
    await page.keyboard.up("Control");
    await expect(async () => {
      const m = await page.evaluate(() => {
        const toolbar = document.querySelector<HTMLElement>(".recipe-page-slide.is-active .recipe-page-toolbar")!;
        const card = document.querySelector(".recipe-page-slide.is-active .recipe-page-scaler")!.getBoundingClientRect();
        const deckRect = document.querySelector("#recipe-page-deck")!.getBoundingClientRect();
        const groups = (Array.from(toolbar.children) as HTMLElement[]).filter(
          (child) => child.getClientRects().length > 0 && getComputedStyle(child).visibility !== "hidden",
        );
        return {
          card: card.width,
          bar: toolbar.getBoundingClientRect().toJSON(),
          deck: deckRect.toJSON(),
          // One row: no group starts below another group's bottom edge.
          rows:
            groups.some((group) =>
              groups.some((other) => group.getBoundingClientRect().top >= other.getBoundingClientRect().bottom - 0.5),
            )
              ? 2
              : 1,
          collapsed: toolbar.querySelector("[data-overflowed]") !== null,
        };
      });
      // The deck has room for everything on one row at this width.
      expect(m.rows, `one row beside a ${Math.round(m.card)}px page`).toBe(1);
      expect(m.collapsed).toBe(false);
      expect(m.bar.left).toBeGreaterThanOrEqual(m.deck.left - 0.5);
      expect(m.bar.right).toBeLessThanOrEqual(m.deck.right + 0.5);
    }).toPass({ timeout: 5_000 });
  }
});

/**
 * On a phone the bar is the screen's width, but it was still shifted half a
 * page toward whichever side of a spread was tapped. The contents page's hint
 * fills that width, so on a left-hand page it ran off the screen's left edge
 * with its first words cut off. Every page of a book, either side of its
 * spread, keeps its whole bar on screen.
 */
test("a cookbook page's bar stays on a phone's screen, whichever side of the spread", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const tab = page.getByRole("tab", { name: /cookbook/i });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1_000 });
  }).toPass();
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);
  // Every new book opens with its welcome, the Cookbook tab's included, and
  // its Start adding recipes is the way into Add at every width.
  await startAddingRecipes(page);
  const field = page.getByPlaceholder("Paste a recipe link").filter({ visible: true }).first();
  await field.fill(LINK);
  await field.press("Enter");
  await expect(page.locator("#recipe-add-dialog-title")).toHaveCount(0);
  // The contents page is in the book once the recipe is.
  await expect(page.getByRole("list", { name: "Contents entries" })).toHaveCount(1);

  const halves = page.locator(".recipe-spread__page");
  const count = await halves.count();
  for (let i = 0; i < count; i += 1) {
    const half = halves.nth(i);
    // Twice: the first tap can bring the spread into view, the second focuses the half.
    await half.click();
    await half.click();
    await expect(async () => {
      const rect = await bar(page).evaluate((el) => el.getBoundingClientRect().toJSON());
      expect(rect.left, `page ${i + 1}`).toBeGreaterThanOrEqual(-0.5);
      expect(rect.right, `page ${i + 1}`).toBeLessThanOrEqual(390.5);
    }).toPass({ timeout: 5_000 });
  }
});

/**
 * A phone's cookbook bar opens with the page's name ("Cover", "Contents").
 * The bar's `__group:first-child { padding-left: 0 }` matched it at the same
 * specificity and came later, so the name sat hard against the bar's rounded
 * edge, twice now. Every kind of page keeps its name clear of that edge.
 */
test("a phone's page name stands clear of the bar's edge, on every kind of page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const tab = page.getByRole("tab", { name: /cookbook/i });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1_000 });
  }).toPass();
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);
  await startAddingRecipes(page);
  const field = page.getByPlaceholder("Paste a recipe link").filter({ visible: true }).first();
  await field.fill(LINK);
  await field.press("Enter");
  await expect(page.locator("#recipe-add-dialog-title")).toHaveCount(0);
  await expect(page.getByRole("list", { name: "Contents entries" })).toHaveCount(1);

  const halves = page.locator(".recipe-spread__page");
  const count = await halves.count();
  const seen = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    const half = halves.nth(i);
    await half.click();
    await half.click();
    const name = bar(page).locator(".recipe-page-toolbar__page-name");
    if ((await name.count()) === 0) continue;
    const inset = await name.evaluate((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const toolbar = el.closest(".recipe-page-toolbar")!;
      return {
        label: el.textContent ?? "",
        gap: range.getBoundingClientRect().left - toolbar.getBoundingClientRect().left,
      };
    });
    seen.add(inset.label);
    expect(inset.gap, inset.label).toBeGreaterThanOrEqual(14);
  }
  expect(seen.size).toBeGreaterThan(1);
});

/**
 * Pressing a button on the bar leaves the deck on the page it belongs to.
 *
 * Where the page fills the deck's height, the bar is pinned in the strip the
 * deck keeps clear above the page, and the browser took focusing one of its
 * buttons as a reason to scroll it into view: the deck ran back to the first
 * page, the bar was rebuilt for that page, and the Photo dialog the press had
 * opened closed with it (seen when the Black Friday banner took 52px off the
 * window, 2026-11-24). Checked at window sizes on both sides of that line.
 * Safari doesn't focus a button it clicks, so there the button is focused
 * the way Tab does it; and Playwright's own scroll before a WebKit click
 * moves the deck by itself, which no cook's click does.
 * The book is opened from session storage, so nothing is imported.
 */
test("pressing a page's toolbar keeps the deck on that page, at any window height", async ({ page, isMobile, browserName }) => {
  test.skip(isMobile, "the desktop deck's pinned toolbar");
  const recipe = (id: string, title: string) => ({
    id,
    method: "manual",
    source: "test",
    status: "ready",
    title,
    addedAt: 0,
    recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix and bake." }] },
  });
  const items = [recipe("r1", "Pancakes"), recipe("r2", "Waffles"), recipe("r3", "Toast")];
  for (const size of [
    { width: 1600, height: 900 },
    { width: 1600, height: 800 },
    { width: 1280, height: 720 },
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
      sessionStorage.setItem(
        "recipeprinter:project-meta:v1",
        JSON.stringify({ cookbookMode: true, ownPhotosOnly: true, photoStyle: "none", sections: [] }),
      );
    }, items);
    await page.goto("/print");
    await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: /^\d+ Waffles$/ }).click();
    await deckSettled(page);
    const deck = page.locator("#recipe-page-deck");
    const before = await deck.evaluate((el) => el.scrollTop);
    const photo = page.locator(".recipe-page-toolbar__photo").filter({ visible: true });
    if (browserName === "webkit") {
      await photo.focus();
      await page.waitForTimeout(500);
    } else {
      await photo.click();
      await page.waitForTimeout(500);
      await expect(page.getByRole("dialog", { name: "Recipe photo" }), at).toBeVisible();
    }
    expect(await deck.evaluate((el) => el.scrollTop), at).toBe(before);
  }
});

/**
 * A phone's tap on the contents brings up the text bar and its Size, as a
 * click does on a desktop. The entries have no field to type in, only a
 * tabindex so the bar can find them, and a tap on a phone never focused
 * them: the cook could not change the contents' text size at all. Tapped the
 * way a cook does, twice over (the first can be the one that picks the page).
 * The book is opened from session storage, so nothing is imported.
 */
test("tapping a book's contents on a phone opens the text bar with its Size", async ({ page, isMobile }) => {
  test.skip(!isMobile, "a phone's tap");
  const recipe = (id: string, title: string) => ({
    id,
    method: "manual",
    source: "test",
    status: "ready",
    title,
    addedAt: 0,
    recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix and bake." }] },
  });
  const items = [recipe("r1", "Pancakes"), recipe("r2", "Waffles")];
  await page.goto("/robots.txt");
  await page.evaluate((seed) => {
    sessionStorage.clear();
    sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify(seed));
    sessionStorage.setItem(
      "recipeprinter:print-job:current:v1",
      JSON.stringify({ ids: seed.map((item: { id: string }) => item.id) }),
    );
    sessionStorage.setItem(
      "recipeprinter:project-meta:v1",
      JSON.stringify({ cookbookMode: true, tableOfContents: true, ownPhotosOnly: true, photoStyle: "none", sections: [] }),
    );
  }, items);
  await page.goto("/print");
  const entries = page.getByRole("list", { name: "Contents entries" }).filter({ visible: true }).first();
  await expect(entries).toBeVisible();
  const sizeControl = page.getByRole("toolbar", { name: "Text formatting" }).getByRole("button", { name: /text size/i });
  await expect(async () => {
    await entries.scrollIntoViewIfNeeded();
    await entries.tap();
    await expect(sizeControl).toBeVisible({ timeout: 1_500 });
  }).toPass({ timeout: 15_000 });
});
