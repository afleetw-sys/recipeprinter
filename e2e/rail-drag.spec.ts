import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, bookStartedBeforeStudio } from "./workspace";

// About the design tools themselves, on a book that keeps them free.
test.beforeEach(({ page }) => bookStartedBeforeStudio(page));

/**
 * Dragging in the page rail, outside the organizer: a recipe card dragged up
 * or down the plain list, and a whole chapter dragged by its grip. The
 * organizer's grid drops have their own specs (organize.spec.ts); these two
 * had none, and the code that decides where a drop lands moved out of the
 * print page in A-3 (app/print/features/rail).
 *
 * Real pointer events against real layout, so a real browser. The book opens
 * from session storage, so nothing is imported or billed.
 */
test.skip(({ isMobile }) => isMobile, "the page rail is the desktop layout");

const recipe = (id: string, title: string) => ({
  id,
  method: "manual",
  source: "test",
  status: "ready",
  title,
  addedAt: 0,
  recipe: {
    title,
    ingredients: [{ raw: "1 cup flour" }],
    instructions: [{ step: 1, text: "Mix and bake." }],
  },
});

const RECIPES = [
  recipe("r1", "Lemon Chicken"),
  recipe("r2", "Banana Bread"),
  recipe("r3", "Oregano Potatoes"),
  recipe("r4", "Plain Toast"),
];

async function open(page: Page, meta: Record<string, unknown> | null) {
  await page.addInitScript(([items, projectMeta]) => {
    if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
    const queue = JSON.parse(items) as Array<{ id: string }>;
    sessionStorage.setItem("recipeprinter:queue:v1", items);
    sessionStorage.setItem(
      "recipeprinter:print-job:current:v1",
      JSON.stringify({ ids: queue.map((item) => item.id) }),
    );
    if (projectMeta) sessionStorage.setItem("recipeprinter:project-meta:v1", projectMeta);
  }, [JSON.stringify(RECIPES), meta ? JSON.stringify(meta) : ""] as const);
  await page.goto("/print");
}

const rail = (page: Page) => page.getByRole("navigation", { name: "Pages" });

/** The recipes in the rail, top to bottom. */
const recipeOrder = (page: Page) =>
  rail(page)
    .locator("[data-rail-recipe]")
    .evaluateAll((rows) => rows.map((row) => (row as HTMLElement).dataset.railRecipe));

/** The chapters in the rail, top to bottom. */
const chapterOrder = (page: Page) =>
  rail(page)
    .locator("[data-rail-section]")
    .evaluateAll((groups) => groups.map((group) => (group as HTMLElement).dataset.railSection));

/** Press on `from`, move in steps to (x, y), let go. */
async function drag(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 12 });
  await page.mouse.move(to.x, to.y + 1, { steps: 2 });
  await page.mouse.up();
}

const centre = (box: { x: number; y: number; width: number; height: number }) => ({
  x: box.x + box.width / 2,
  y: box.y + box.height / 2,
});

/**
 * A fresh tab: session storage is per tab, so every case starts from the
 * seed. Tall enough that the whole rail is on screen: a drop near the
 * window's edge scrolls the rail under the pointer, which is a different
 * behaviour from where a drop lands.
 */
async function freshTab(page: Page) {
  const tab = await page.context().newPage();
  await tab.setViewportSize({ width: 1280, height: 1800 });
  return tab;
}

/**
 * The plain list drops a card between the two rows the pointer is between:
 * above a row's middle is before it, below the last row's middle is the end.
 * Each case starts from the same order in its own tab.
 */
test("a recipe card dragged in the page list lands where it was let go", async ({ page }) => {
  const cases: Array<{ id: string; onto: string; half: "top" | "bottom"; expected: string[] }> = [
    // Down, before a later card.
    { id: "r1", onto: "r3", half: "top", expected: ["r2", "r1", "r3", "r4"] },
    // Down, past the last card: the end.
    { id: "r1", onto: "r4", half: "bottom", expected: ["r2", "r3", "r4", "r1"] },
    // Up, before the first card: the start.
    { id: "r4", onto: "r1", half: "top", expected: ["r4", "r1", "r2", "r3"] },
    // Up, into the middle.
    { id: "r4", onto: "r2", half: "top", expected: ["r1", "r4", "r2", "r3"] },
  ];
  for (const { id, onto, half, expected } of cases) {
    const tab = await freshTab(page);
    await open(tab, null);
    await expect.poll(() => recipeOrder(tab)).toEqual(["r1", "r2", "r3", "r4"]);
    const from = await rail(tab).locator(`[data-rail-recipe="${id}"]`).boundingBox();
    const target = await rail(tab).locator(`[data-rail-recipe="${onto}"]`).boundingBox();
    const y = half === "top" ? target!.y + target!.height * 0.25 : target!.y + target!.height * 0.75;
    await drag(tab, centre(from!), { x: target!.x + target!.width / 2, y });
    await expect
      .poll(() => recipeOrder(tab), { message: `${id} dropped on the ${half} of ${onto}` })
      .toEqual(expected);
    await tab.close();
  }
});

/**
 * A chapter dragged lands above the chapter whose middle the pointer is
 * above, or at the end below the last one, and takes its recipes with it.
 * Both handles: its opener page's row in the page rail, and its grip in the
 * organizer.
 */
test("a chapter dragged by its handle moves, carrying its recipes", async ({ page }) => {
  const sections = [
    { id: "s1", title: "Dinners", itemIds: ["r1", "r2"] },
    { id: "s2", title: "Breakfast", itemIds: ["r3"] },
    { id: "s3", title: "Sides", itemIds: ["r4"] },
  ];
  const cases: Array<{ id: string; onto: string; half: "top" | "bottom"; expected: string[]; recipes: string[] }> = [
    // Down, to the end.
    { id: "s1", onto: "s3", half: "bottom", expected: ["s2", "s3", "s1"], recipes: ["r3", "r4", "r1", "r2"] },
    // Down one, before the last.
    { id: "s1", onto: "s3", half: "top", expected: ["s2", "s1", "s3"], recipes: ["r3", "r1", "r2", "r4"] },
    // Up, to the start.
    { id: "s3", onto: "s1", half: "top", expected: ["s3", "s1", "s2"], recipes: ["r4", "r1", "r2", "r3"] },
  ];
  const handles = {
    "opener row": (tab: Page, id: string) =>
      rail(tab).locator(
        `[data-rail-section="${id}"] .recipe-page-rail__item--draggable:not([data-rail-recipe]) .recipe-page-rail__item-main`,
      ),
    "organizer grip": (tab: Page, id: string) =>
      rail(tab).locator(`[data-rail-section="${id}"] .recipe-page-rail__grip--section`),
  };
  for (const [handle, locate] of Object.entries(handles)) {
    for (const { id, onto, half, expected, recipes } of cases) {
      const tab = await freshTab(page);
      await open(tab, { cookbookIntent: true, sections });
      await closeCookbookWalkthrough(tab);
      if (handle === "organizer grip") {
        await tab.locator(".recipe-page-rail__organize").click();
        await expect(tab.locator(".recipe-print-shell--organize-animating")).toHaveCount(0);
      }
      await expect.poll(() => chapterOrder(tab)).toEqual(["s1", "s2", "s3"]);
      const from = await locate(tab, id).boundingBox();
      const target = await rail(tab).locator(`[data-rail-section="${onto}"]`).boundingBox();
      const y = half === "top" ? target!.y + target!.height * 0.25 : target!.y + target!.height * 0.75;
      await drag(tab, centre(from!), { x: target!.x + target!.width / 2, y });
      const label = `${id} dragged by its ${handle} onto the ${half} of ${onto}`;
      await expect.poll(() => chapterOrder(tab), { message: label }).toEqual(expected);
      await expect.poll(() => recipeOrder(tab), { message: `${label}: its recipes` }).toEqual(recipes);
      await tab.close();
    }
  }
});
