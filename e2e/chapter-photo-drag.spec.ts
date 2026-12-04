import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { closeCookbookWalkthrough, deckSettled } from "./workspace";

/**
 * A chapter opener's photo drags to a new crop in every theme, Background and
 * In page alike (Amelia, 2026-12-03: "still not able to drag to reposition on
 * chapter pages"). The photo picker saves a chapter's photos as a collage,
 * one photo or several, so every collage photo drags as well as one stored
 * the older single way; and whatever a theme draws over the photo (its art,
 * frame or the words' block) lets a press through to it, except the words.
 *
 * Real hit-testing and pointer drags, so a browser test. Desktop Chromium: the
 * drag is a mouse gesture, and the book opens from session storage, so nothing
 * is imported or billed.
 */
test.skip(({ isMobile }) => isMobile, "photo drag is a desktop (mouse) gesture");

const photo = (fill: string) =>
  "data:image/svg+xml;utf8," +
  encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><rect width="1200" height="400" fill="${fill}"/></svg>`);
const PHOTO = photo("#c86b3c");
const SECOND = photo("#3c6bc8");

/** How a chapter's photo can be stored: the picker's collage of one or two,
    and the single photo older books kept. */
const STORED = {
  single: { cardPhotoMode: "photo", cardPhotoUrl: PHOTO },
  "collage of one": { cardPhotoMode: "grid", cardGridImages: [PHOTO] },
  "collage of two": { cardPhotoMode: "grid", cardGridImages: [PHOTO, SECOND] },
} as const;
type Stored = keyof typeof STORED;

const recipe = (id: string, title: string) => ({
  id,
  method: "manual",
  source: "test",
  status: "ready",
  title,
  addedAt: 0,
  recipe: { title, ingredients: [{ raw: "1 cup flour" }], instructions: [{ step: 1, text: "Mix and bake." }] },
});

/** Words a press may land on instead of the photo: clicking them edits them. */
const WORDS =
  ".recipe-card__divider-title, .recipe-card__chapter-subtitle, .recipe-card__chapter-intro, .recipe-card__chapter-eyebrow, .recipe-card__chapter-ornament";

async function openBook(page: Page, placement: "background" | "card", stored: Stored) {
  await page.goto("/robots.txt");
  await page.evaluate(
    ({ items, slot, placement }) => {
      sessionStorage.clear();
      const queue = JSON.parse(items) as Array<{ id: string }>;
      sessionStorage.setItem("recipeprinter:queue:v1", items);
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: queue.map((item) => item.id) }));
      sessionStorage.setItem(
        "recipeprinter:project-meta:v1",
        JSON.stringify({
          cookbookIntent: true,
          sections: [
            {
              id: "s1",
              title: "Dinners",
              itemIds: queue.map((item) => item.id),
              ...slot,
              cardPhotoPlacement: placement,
            },
          ],
        }),
      );
    },
    { items: JSON.stringify([recipe("r1", "Lemon Chicken"), recipe("r2", "Banana Bread")]), slot: STORED[stored], placement },
  );
  await page.goto("/print");
  await closeCookbookWalkthrough(page);
}

test("a chapter photo drags to a new crop in every theme, both placements, however it's stored", async ({ page }) => {
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const misses: string[] = [];
  for (const stored of Object.keys(STORED) as Stored[])
  for (const placement of ["background", "card"] as const) {
    const where = `${placement}, ${stored}`;
    await openBook(page, placement, stored);
    const themes = await page.locator(".recipe-template-option").evaluateAll((options) => {
      const ids = options.map((el) =>
        Array.from(el.classList).find((name) => name.startsWith("recipe-template-option--"))?.slice("recipe-template-option--".length),
      );
      return ids.filter((id, index): id is string => Boolean(id) && ids.indexOf(id) === index);
    });
    expect(themes.length).toBeGreaterThan(5);
    for (const theme of themes) {
      await page.locator(".recipe-template-option").filter({ has: page.locator(`.recipe-template--${theme}`) }).first().click();
      await page.locator(".recipe-page-rail__item-main").filter({ hasText: "Dinners" }).filter({ hasNotText: "Contents" }).first().click();
      await deckSettled(page);
      const photo = page
        .locator(`:is(.recipe-page-slide.is-active, .recipe-spread__page.is-focused) .recipe-template--${theme} :is(.recipe-card__chapter-image, .recipe-card__cover-grid-img)`)
        .first();
      await photo.scrollIntoViewIfNeeded();
      const box = await photo.boundingBox();
      if (!box) {
        misses.push(`${theme} (${where}): no photo`);
        continue;
      }
      // A grid of points over the photo: each reaches the photo or the words.
      const probe = await photo.evaluate(
        (photo, { box, words }) => {
          const blocked: string[] = [];
          let free: { x: number; y: number } | null = null;
          for (const fy of [0.15, 0.35, 0.5, 0.65, 0.85]) {
            for (const fx of [0.15, 0.5, 0.85]) {
              const x = box.x + box.width * fx;
              const y = box.y + box.height * fy;
              const hit = document.elementFromPoint(x, y);
              if (hit === photo) free ??= { x, y };
              else if (!hit?.closest(words)) blocked.push(hit ? `${hit.tagName.toLowerCase()}.${hit.className}` : "nothing");
            }
          }
          return { blocked: Array.from(new Set(blocked)), free };
        },
        { box, words: WORDS },
      );
      if (probe.blocked.length > 0) misses.push(`${theme} (${where}): covered by ${probe.blocked.join(", ")}`);
      if (!probe.free) {
        misses.push(`${theme} (${where}): no point reaches the photo`);
        continue;
      }
      const before = await photo.evaluate((el) => getComputedStyle(el).objectPosition);
      // Toward the middle: the crop is the page's, kept across themes, so each
      // theme's drag starts where the last one left it, and a photo already
      // at its left edge can't go further left.
      const toward = parseFloat(before) > 50 ? 30 : -30;
      await page.mouse.move(probe.free.x, probe.free.y);
      await page.mouse.down();
      await page.mouse.move(probe.free.x + toward, probe.free.y, { steps: 4 });
      await page.mouse.up();
      await expect
        .poll(() => photo.evaluate((el) => getComputedStyle(el).objectPosition), { timeout: 2000 })
        .not.toBe(before)
        .catch(() => misses.push(`${theme} (${where}): the drag didn't move the crop`));
      await page.keyboard.press("Escape");
    }
  }
  expect(misses, "chapter photos that can't be dragged").toEqual([]);
});
