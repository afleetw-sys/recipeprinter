import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { bookStartedBeforeStudio, closeCookbookWalkthrough, deckSettled } from "./workspace";

/**
 * "Photo page beside it" put the page in the book and left the cook on the
 * chapter opener, and pages added or moved elsewhere left the deck on whatever
 * page now had the old number (Amelia, 2026-12-23: "whatever is in focus is
 * supposed to be in focus").
 *
 * The rule: a page just added is the page selected and on screen, whichever
 * control added it; and a change elsewhere in the book leaves the cook on the
 * page they were looking at. Books opened from session storage: no import,
 * nothing billed.
 */
test.skip(({ isMobile }) => isMobile, "the page toolbar and rail are the desktop ones");
test.use({ actionTimeout: 15_000 });
test.beforeEach(({ page }) => bookStartedBeforeStudio(page));

const recipe = (id: string, title: string) => ({
  id, method: "manual", source: "test", status: "ready", title, addedAt: 0,
  recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix and bake." }] },
});

const CHAPTERS = [
  { id: "s1", title: "Dinners", itemIds: ["r1", "r2", "r3"] },
  { id: "s2", title: "Sweets", itemIds: ["r4", "r5"] },
  { id: "s3", title: "Drinks", itemIds: ["r6", "r7"] },
  // Nothing in it, on a left page: the page beside it is empty.
  { id: "s4", title: "Snacks", itemIds: [] },
];

async function openBook(page: Page, size = { width: 1600, height: 1000 }) {
  await page.setViewportSize(size);
  await page.addInitScript(([items, sections]) => {
    if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
    sessionStorage.setItem("recipeprinter:queue:v1", items);
    const ids = (JSON.parse(items) as { id: string }[]).map((item) => item.id);
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids }));
    sessionStorage.setItem(
      "recipeprinter:project-meta:v1",
      JSON.stringify({ cookbookIntent: true, sections: JSON.parse(sections) }),
    );
  }, [JSON.stringify([1, 2, 3, 4, 5, 6, 7].map((n) => recipe(`r${n}`, `Dish ${n}`))), JSON.stringify(CHAPTERS)] as const);
  await page.goto("/print");
  await closeCookbookWalkthrough(page);
  await deckSettled(page);
}

/** The page selected in the deck: what it is, and whether it is on screen. */
function selectedPage(page: Page) {
  return page.evaluate(() => {
    const deck = document.querySelector("#recipe-page-deck")!.getBoundingClientRect();
    const sheet = document.querySelector<HTMLElement>("#recipe-page-deck .recipe-spread__page.is-focused");
    if (!sheet) return "none";
    const box = sheet.getBoundingClientRect();
    const middle = box.top + box.height / 2;
    const name =
      sheet.querySelector(".recipe-card__title")?.textContent ??
      sheet.querySelector<HTMLTextAreaElement>("textarea.recipe-card__divider-title")?.value ??
      sheet.querySelector(".recipe-card__divider-title")?.textContent ??
      "photo page";
    return `${name.trim()}${middle > deck.top && middle < deck.bottom ? "" : " (off screen)"}`;
  });
}

async function openPage(page: Page, name: string) {
  // By its whole name: the contents page's row holds every chapter's.
  await page.getByRole("button", { name: new RegExp(`^\\d+ ${name}$`) }).first().click();
  await expect.poll(() => selectedPage(page)).toBe(name);
  await deckSettled(page);
}

test("a page just added is the one selected, and a change elsewhere leaves the cook where they were", async ({ page }) => {
  test.setTimeout(120_000);
  await openBook(page);

  await test.step("the + menu and the empty page beside a chapter go to its new photo page", async () => {
    const fromMenu = async () => {
      await page.getByRole("button", { name: "Add a line" }).filter({ visible: true }).first().click();
      await page.getByRole("menuitem", { name: /photo page/i }).click();
    };
    const besideIt = () => page.getByRole("button", { name: "Add photo page" }).filter({ visible: true }).click();
    for (const [chapter, add] of [["Snacks", besideIt], ["Dinners", fromMenu], ["Sweets", fromMenu], ["Drinks", fromMenu]] as const) {
      await openPage(page, chapter);
      await add();
      await expect.poll(() => selectedPage(page), { message: chapter }).toBe("photo page");
    }
  });

  await test.step("undoing pages earlier in the book leaves the recipe being read", async () => {
    await openPage(page, "Dish 6");
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("ControlOrMeta+z");
      await page.waitForTimeout(500);
      expect(await selectedPage(page), `undo ${i + 1}`).toBe("Dish 6");
    }
  });

  await test.step("a recipe moved to another chapter stays the one selected", async () => {
    await openPage(page, "Dish 1");
    await page.getByRole("button", { name: "Move to another chapter" }).click();
    await page.getByRole("menu").getByRole("menuitem", { name: "Drinks" }).click();
    await page.waitForTimeout(500);
    expect(await selectedPage(page)).toBe("Dish 1");
  });
});

test("a chapter added from the phone's pages panel is on screen when the panel closes", async ({ page }) => {
  await openBook(page, { width: 390, height: 844 });
  await page.getByRole("button", { name: /show all pages/i }).click();
  const panel = page.locator(".recipe-pages-view");
  await panel.getByRole("button", { name: "Add", exact: true }).click();
  await page.getByRole("menuitem", { name: "Chapter" }).click();
  await expect(panel.getByLabel("Chapter name").first()).toBeFocused();
  await panel.getByRole("button", { name: "Close pages" }).click();
  await deckSettled(page);
  await expect(
    page.locator("#recipe-page-deck .recipe-card__divider-title").filter({ hasText: "New chapter" }).first(),
  ).toBeInViewport();
});
