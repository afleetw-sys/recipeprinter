import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { closeCookbookWalkthrough } from "./workspace";

/**
 * On a phone the deck runs right down to the bottom bar. The room kept for the
 * bar was a guessed height (132px, or 156 with the tip line in it) and the bar
 * was 143, so a padded band of empty grey sat between the page and the bar,
 * cutting the page off above it. Checked idle and with a line open (the tip
 * changes then), at every phone width.
 *
 * Real layout, so a real browser: jsdom has no boxes to measure.
 */

const LINK = "https://www.wikipedia.org/recipes/lemon-herb-chicken";

async function importLink(page: Page) {
  await page.goto("/");
  const field = page.getByPlaceholder("Paste a recipe link");
  await expect(async () => {
    await field.fill(LINK);
    await field.press("Enter");
    await expect(page).toHaveURL(/\/print$/, { timeout: 5_000 });
  }).toPass({ timeout: 30_000 });
}

/** How far the deck stops short of the bar (negative: it runs under it). */
async function gapAboveBar(page: Page) {
  return page.evaluate(() => {
    const deck = document.querySelector("#recipe-page-deck")!.getBoundingClientRect();
    const bar = document.querySelector(".recipe-mobile-actions")!.getBoundingClientRect();
    return bar.top - deck.bottom;
  });
}

test("the deck reaches the phone's bottom bar, with no band between them", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await importLink(page);
  await expect(page.locator(".recipe-mobile-actions")).toBeVisible();

  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => gapAboveBar(page), { message: `${width}px, idle` }).toBeCloseTo(0, 0);

    // Open a line: the bar holds its height while editing too.
    await page.locator(".recipe-card__inline-rich, .recipe-card__inline-input").filter({ visible: true }).first().click();
    await expect.poll(() => gapAboveBar(page), { message: `${width}px, editing` }).toBeCloseTo(0, 0);
    await page.keyboard.press("Escape");
  }
});

/**
 * A tool's label is never wider than its tile. The tiles were a fixed 92px with
 * no wrapping, sized to our English words, so a browser translating the page
 * ("Add more" became "Füge mehr hinzu" in German) ran the label out past both
 * edges of its tile. Translation swaps the words in place, which is what this
 * does, to every tile, at every phone width.
 */
test("every phone tool's label fits inside its tile, whatever its length", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await importLink(page);
  await expect(page.locator(".recipe-mobile-toolbar__btn").first()).toBeVisible();

  const overflowing = () =>
    page.evaluate(() =>
      Array.from(document.querySelectorAll<HTMLElement>(".recipe-mobile-toolbar__btn")).flatMap((tile) => {
        const label = Array.from(tile.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
        if (!label) return [];
        const range = document.createRange();
        range.selectNodeContents(label);
        const words = range.getBoundingClientRect();
        const box = tile.getBoundingClientRect();
        return words.left < box.left || words.right > box.right ? [label.textContent!.trim()] : [];
      }),
    );

  await page.evaluate(() => {
    for (const tile of Array.from(document.querySelectorAll(".recipe-mobile-toolbar__btn"))) {
      const label = Array.from(tile.childNodes).find((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
      if (label) label.textContent = "Füge mehr hinzu";
    }
  });

  for (const width of [320, 390, 430]) {
    await page.setViewportSize({ width, height: 800 });
    expect(await overflowing(), `${width}px`).toEqual([]);
  }
});

/**
 * A phone's cookbook offers the settings a desktop's does. The desktop panel's
 * Page tab was hidden (PAGE_SETTINGS_TAB_ENABLED) but the phone kept its "This
 * page" tile, so the two showed different books' worth of settings. Whichever
 * way the flag is set, the phone's tile follows the desktop's tab.
 *
 * A book opened from session storage: no import, nothing billed.
 */
test("a phone offers a page's own settings only when the desktop panel does", async ({ page, hasTouch }) => {
  // A touch screen gets the phone layout at any tablet width, so there is no
  // desktop panel to compare with; the desktop projects make this check.
  test.skip(Boolean(hasTouch), "a touch screen never shows the desktop panel");
  await page.addInitScript(() => {
    if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
    const item = {
      id: "r1",
      method: "manual",
      source: "test",
      status: "ready",
      title: "Lemon Chicken",
      addedAt: 0,
      recipe: { title: "Lemon Chicken", ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix." }] },
    };
    sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1"] }));
    sessionStorage.setItem(
      "recipeprinter:project-meta:v1",
      JSON.stringify({ cookbookIntent: true, sections: [{ id: "s1", title: "Dinners", itemIds: ["r1"] }] }),
    );
  });

  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/print");
  await closeCookbookWalkthrough(page);
  await expect(page.locator(".recipe-config-panel").filter({ visible: true })).toBeVisible();
  // A Page tab, not any tab bar: Recipe design's Appearance / Layout aren't one.
  const desktopHasPageTab =
    (await page.locator(".recipe-config-panel__tabs").getByRole("button", { name: "Page", exact: true }).filter({ visible: true }).count()) > 0;

  await page.setViewportSize({ width: 390, height: 800 });
  const tiles = page.locator('.recipe-mobile-toolbar__btn[aria-haspopup="dialog"]').filter({ visible: true });
  await expect(tiles.first()).toBeVisible();
  // Tap every tile that opens a sheet and see whether one is the page's own.
  let phoneHasPageSheet = false;
  for (let i = 0; i < (await tiles.count()); i++) {
    await tiles.nth(i).click();
    if (await page.locator(".recipe-page-sheet").filter({ visible: true }).count()) phoneHasPageSheet = true;
    await page.keyboard.press("Escape");
  }
  expect(phoneHasPageSheet).toBe(desktopHasPageTab);
});

/**
 * A phone sets text size in one place, Recipe design's Customize, as a desktop does.
 * When text size moved under Customize the phone kept its own Text size tile
 * on recipe cards, and a cookbook's Every recipe sheet kept a slider too, so
 * there were two. Every tile on the bar is tapped, for cards and for a book.
 *
 * Books opened from session storage: no import, nothing billed.
 */
test("a phone shows text size only under Recipe design's Customize, for cards and cookbooks", async ({ page }) => {
  const textSize = page
    .locator('.recipe-config-section--text-size, [role="menu"][aria-label="Text size"]')
    .filter({ visible: true });

  for (const cookbook of [false, true]) {
    await page.addInitScript((cookbook) => {
      const item = {
        id: "r1",
        method: "manual",
        source: "test",
        status: "ready",
        title: "Lemon Chicken",
        addedAt: 0,
        recipe: { title: "Lemon Chicken", ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix." }] },
      };
      const other = { ...item, id: "r2", title: "Pea Soup", recipe: { ...item.recipe, title: "Pea Soup" } };
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item, other]));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1", "r2"] }));
      if (cookbook) {
        sessionStorage.setItem(
          "recipeprinter:project-meta:v1",
          JSON.stringify({ cookbookIntent: true, sections: [{ id: "s1", title: "Dinners", itemIds: ["r1", "r2"] }] }),
        );
      } else {
        sessionStorage.removeItem("recipeprinter:project-meta:v1");
      }
    }, cookbook);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto("/print");
    if (cookbook) {
      await closeCookbookWalkthrough(page);
    }
    // Every tile that opens something on this page.
    const tiles = page.locator(".recipe-mobile-toolbar__btn").filter({ visible: true });
    await expect(tiles.first()).toBeVisible();

    const showing: string[] = [];
    for (let i = 0; i < (await tiles.count()); i++) {
      const tile = tiles.nth(i);
      const name = (await tile.innerText()).trim();
      await tile.click();
      await page.waitForTimeout(300);
      if ((await textSize.count()) > 0) showing.push(name);
      await page.keyboard.press("Escape");
      await expect(textSize).toHaveCount(0);
    }
    expect(showing, cookbook ? "cookbook" : "cards").toEqual(["Layout"]);
  }
});

/**
 * Print (or Buy & download) spans a phone's bar, but stops at a readable width
 * on the phone layout's bigger screens. An 11-inch iPad keeps the phone layout
 * (834px wide), and there the button ran 800px edge to edge under a row of
 * tools half that width, the loudest thing on the screen. Checked from the
 * narrowest phone to the widest screen the phone layout runs at, which
 * depends on the pointer.
 */
test("the bar's Print button spans a phone but stays a button's width on a tablet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await importLink(page);
  const action = page.locator(".recipe-mobile-actions .recipe-print-split--wide");
  await expect(action).toBeVisible();

  // The widest phone layout: 834px is an 11" iPad, a touch screen. With a
  // mouse, the phone layout stops at 820px and 834px is the desktop layout,
  // which has no bar (lib/breakpoints.json).
  const touch = await page.evaluate(() => matchMedia("(pointer: coarse)").matches);
  for (const width of [320, 390, 600, touch ? 834 : 820]) {
    await page.setViewportSize({ width, height: 1000 });
    await expect
      .poll(async () => {
        const box = (await action.boundingBox())!;
        const max = await page.evaluate(() => 28 * parseFloat(getComputedStyle(document.documentElement).fontSize));
        return {
          // Up to the cap, the bar's full width less its 16px insets.
          width: Math.round(box.width) === Math.round(Math.min(width - 32, max)),
          centred: Math.abs(box.x + box.width / 2 - width / 2) <= 1,
        };
      }, { message: `${width}px` })
      .toEqual({ width: true, centred: true });
  }
});

/**
 * A card's Size sheet is as tall as what's in it. It took Theme's full height
 * for two tiles, most of the screen empty under them (Amelia, 2026-12-24).
 * Theme keeps the full height, for its themes.
 */
test("the phone's Size sheet ends where its settings do, and Theme's stays tall", async ({ page }) => {
  await page.addInitScript(() => {
    const recipe = { title: "Pea Soup", ingredients: [{ raw: "1 cup peas" }], instructions: [{ step: 1, text: "Simmer." }] };
    sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([{ id: "r1", method: "manual", source: "test", status: "ready", title: "Pea Soup", addedAt: 0, recipe }]));
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1"] }));
  });
  const sheet = page.locator(".recipe-design-panel.is-mobile-open");
  const open = (name: string) => page.locator(".recipe-mobile-toolbar__btn").filter({ hasText: name, visible: true }).click();
  const height = () => sheet.evaluate((panel) => panel.getBoundingClientRect().height);

  for (const viewport of [{ width: 320, height: 568 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    // Cut lines join the sheet on a 4×6 card, so both sizes are measured.
    for (const size of ["letter", "card-6x4"]) {
      const told = `${viewport.width}px, ${size}`;
      await page.goto(`/print?size=${size}`);
      await open("Size");
      await expect(sheet.locator(".print-format-toggle")).toBeVisible();
      const room = await sheet.evaluate((panel) => {
        const shown = [...panel.querySelectorAll<HTMLElement>(".recipe-config-section")].filter((section) => section.offsetHeight > 0);
        const end = Math.max(...shown.map((section) => section.getBoundingClientRect().bottom));
        return panel.getBoundingClientRect().bottom - end;
      });
      expect(room, `${told}: empty room under the settings`).toBeLessThan(48);
      expect(room, `${told}: settings run off the sheet`).toBeGreaterThanOrEqual(0);
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
    }
    await open("Theme");
    await expect(sheet).toBeVisible();
    expect(await height(), `${viewport.width}px, Theme`).toBeGreaterThan(viewport.height * 0.7);
  }
});
