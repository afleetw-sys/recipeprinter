import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { iPhoneSafariLetter, pageHeightHeldIn } from "../lib/printAreaRecordings";

/**
 * A printed recipe card's page box must be the SHEET's size, in inches, in
 * every engine — never something derived from the browser window.
 *
 * Safari resolves print `vh` against the on-screen window, not the paper. A 6x4
 * page box of `100vh` came out ~8in tall there, so every card was centered
 * across a sheet break: title and photo at the bottom of one 4x6 sheet, the
 * ingredients on the next (customer report, 2026-10-01). Chrome resolves `vh`
 * against the paper, which is why it never showed there and why this runs in
 * the WebKit project too.
 *
 * Safari also prints CSS inches at a scale set by the document's WIDTH (the
 * wider of the content and 1.25x the paper width in points), so the box has to
 * be exactly sheet-wide as well: a box narrower than the paper made the card
 * the widest thing on the page, it printed ~4% large, and spilled a blank sheet
 * after every card.
 *
 * Playwright cannot print to PDF in WebKit, so this checks the layout that
 * print produces: print media, two very different window heights, and the
 * same answer from both. The real WebKit print path was verified with a
 * WKWebView printOperation harness against these same numbers.
 */

const DPI = 96;
const SHEETS = {
  "card-6x4": { width: 6 * DPI, height: 4 * DPI },
  letter: { width: 8.5 * DPI, height: 11 * DPI },
} as const;

const recipes = ["Buckeyes", "Chicken Parm Pasta"].map((title, index) => ({
  id: `print-sizing-${index}`,
  method: "text",
  source: "test",
  status: "ready",
  title,
  recipe: {
    title,
    servings: "4",
    ingredients: Array.from({ length: 6 }, (_, i) => ({ raw: `${i + 1} cup ingredient ${i + 1}` })),
    instructions: Array.from({ length: 4 }, (_, i) => ({ step: i + 1, text: `Step ${i + 1}: stir.` })),
  },
}));

async function openPrint(page: Page, size: keyof typeof SHEETS) {
  await page.addInitScript((items) => {
    sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify(items));
    sessionStorage.setItem(
      "recipeprinter:print-job:current:v1",
      JSON.stringify({ ids: items.map((item) => item.id) }),
    );
  }, recipes);
  await page.goto(`/print?ids=${recipes.map((r) => r.id).join(",")}&size=${size}`);
  await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible();
  // What `beforeprint` does: draw every page, not just the window around the reader.
  await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
  await page.emulateMedia({ media: "print" });
}

/** Each printed page box, and the card inside it, in CSS px. */
function pageBoxes(page: Page) {
  return page.$$eval("#recipe-page-deck .recipe-card-page", (boxes) =>
    boxes.map((box) => {
      const outer = box.getBoundingClientRect();
      const card = box.querySelector(".recipe-card")!.getBoundingClientRect();
      return {
        width: Math.round(outer.width),
        height: Math.round(outer.height),
        cardTop: Math.round(card.top - outer.top),
        cardBottom: Math.round(card.bottom - outer.top),
      };
    }),
  );
}

for (const size of Object.keys(SHEETS) as (keyof typeof SHEETS)[]) {
  test(`a ${size} card's printed page is sheet-sized whatever the window height`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name === "iphone", "phones print through the share sheet, not this layout");
    const sheet = SHEETS[size];
    // Safari's 6x4 box is 1in wider than the card, not sheet-wide, so it
    // still fits one sheet once a printer's margins shrink it (see
    // `.rp-webkit-print` in print.css).
    const expectedWidth =
      testInfo.project.name === "webkit" && size === "card-6x4" ? 6.75 * DPI : sheet.width;
    const measured = [];
    for (const height of [600, 1400]) {
      await page.setViewportSize({ width: 1280, height });
      await openPrint(page, size);
      measured.push(await pageBoxes(page));
    }
    const [short, tall] = measured;
    expect(short.length).toBe(recipes.length);
    // The window must not move the page box at all.
    expect(tall).toEqual(short);
    for (const box of short) {
      // Exactly sheet-wide (Safari's print scale), no taller than the sheet,
      // and the whole card inside it.
      expect(box.width).toBe(expectedWidth);
      expect(box.height).toBeLessThanOrEqual(sheet.height);
      expect(box.cardTop).toBeGreaterThanOrEqual(0);
      expect(box.cardBottom).toBeLessThanOrEqual(box.height);
      // Room for the cut line too: its 0.75pt outline sits just OUTSIDE the
      // card's edge, and a box that ended at that edge printed the bottom dash
      // half-clipped (Chrome) or not at all (Safari).
      expect(box.cardBottom + 1).toBeLessThanOrEqual(box.height);
    }
  });
}

/**
 * iPhone Safari prints its own URL, date and page number on every sheet and
 * keeps a box of 532 x ~655pt for the page (lib/printAreaRecordings.ts). It
 * fits the document's width to that box, so one sheet holds a page box only
 * as tall as the document's width times 655/532. A Letter card's 8.5in-wide,
 * 10.89in-tall box didn't fit: every recipe printed as "Pages 1-2", the second
 * sheet carrying nothing but Safari's footer (iOS 17.5, 18.0 and 26.5, cold and
 * warm, 2026-12-09). Two 4x6 cards on a Letter sheet (8.5 x 10.5in) did the same.
 *
 * Every Letter page Print makes on a phone: card fronts, card backs, and the
 * two-to-a-sheet pages, each against every recorded iOS version.
 */
test("on iPhone Safari, every Letter page fits the sheet Safari leaves for it", async ({ page }, testInfo) => {
  test.skip(testInfo.project.name !== "iphone", "Safari's printable area is the iPhone's");
  const long = (id: string, title: string) => ({
    id,
    method: "text",
    source: "test",
    status: "ready",
    title,
    recipe: {
      title,
      // Long enough to run onto the back of a Letter card.
      ingredients: Array.from({ length: 60 }, (_, i) => ({ raw: `${i + 1} cups of ingredient number ${i + 1}, finely chopped` })),
      instructions: Array.from({ length: 30 }, (_, i) => ({
        step: i + 1,
        text: `Stir the pot well, scrape the bottom, and keep it at a low simmer for a while longer, step ${i + 1}.`,
      })),
    },
  });
  const decks = {
    letter: { cardSize: "letter", doubleSided: true },
    "two-up": { cardSize: "card-6x4", doubleSided: true, twoPerSheet: true },
  };
  const items = [long("fit-0", "Lemon Chicken"), long("fit-1", "Pea Soup")];
  const tooTall: string[] = [];
  let backs = 0;
  for (const [deck, settings] of Object.entries(decks)) {
    await page.addInitScript(
      ({ items, settings }) => {
        sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify(items));
        sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: items.map((i) => i.id) }));
        localStorage.setItem("recipeprinter:print-settings:v1", JSON.stringify(settings));
      },
      { items, settings },
    );
    await page.goto(`/print?ids=${items.map((i) => i.id).join(",")}`);
    await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
    if (deck === "two-up") await expect(page.locator(".rp-twoup__page").first()).toBeAttached();
    await page.emulateMedia({ media: "print" });
    const selector = deck === "two-up" ? ".rp-twoup__page" : "#recipe-page-deck .recipe-card-page";
    // Safari lays the whole document out at its widest page box.
    const boxes = await page.$$eval(selector, (els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { width: r.width, height: r.height, back: el.classList.contains("recipe-card-page--back") };
      }),
    );
    expect(boxes.length).toBeGreaterThan(0);
    const documentWidthIn = Math.max(...boxes.map((b) => b.width)) / DPI;
    backs += boxes.filter((b) => b.back).length;
    for (const recording of iPhoneSafariLetter) {
      const heldIn = pageHeightHeldIn(recording, documentWidthIn);
      boxes.forEach((box, i) => {
        if (box.height / DPI > heldIn) {
          tooTall.push(
            `${deck} page ${i + 1}${box.back ? " (back)" : ""}: ${(box.height / DPI).toFixed(3)}in tall, ` +
              `${recording.name} holds ${heldIn.toFixed(3)}in at ${documentWidthIn.toFixed(3)}in wide`,
          );
        }
      });
    }
    await page.emulateMedia({ media: "screen" });
  }
  // The backs were really measured, not skipped.
  expect(backs).toBeGreaterThan(0);
  expect(tooTall).toEqual([]);
});
