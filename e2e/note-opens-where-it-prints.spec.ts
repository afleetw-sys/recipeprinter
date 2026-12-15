import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { deckSettled } from "./workspace";

/**
 * "+ Notes" on a card whose front was already full opened the new note at
 * the foot of the front anyway, squeezed under the footer and off the card,
 * and only once it was written did the note move to the back (Amelia,
 * 2026-12-15). She also wants the view to follow it: whatever side the cook is
 * on when they add notes, it stays there if the notes go on that side and
 * flips if they go on the other.
 *
 * The rule, at both sizes, on a few themes, for a front with room and a front
 * without: the note opens on the face it prints on, inside that face, and
 * that face is the one showing. Cards opened from session storage: no import,
 * nothing billed.
 */
test.skip(({ isMobile }) => isMobile, "the + menu is the desktop toolbar");

const STEP = "Stir the pot slowly and keep going until everything is combined and hot";

/** Steps that leave a stacked front a few px short of a line, per size; and
    two, which leave it plenty of room. */
const FULL_FRONT_STEPS: Record<string, number> = { "card-6x4": 6, letter: 33 };

/** Where the open note line is, which side is showing, and whether the line
    stays inside its face: above the footer (or the padded bottom edge). */
function openNote(page: Page) {
  return page.evaluate(() => {
    const editor = document.querySelector<HTMLElement>('#recipe-page-deck .recipe-card__tail [aria-label="Note"]');
    const card = editor?.closest<HTMLElement>(".recipe-card");
    if (!editor || !card) return null;
    const footer = card.querySelector<HTMLElement>(".recipe-card__footer");
    const limit =
      footer && footer.offsetHeight > 0
        ? footer.getBoundingClientRect().top
        : card.getBoundingClientRect().bottom - parseFloat(getComputedStyle(card).paddingBottom) * (card.getBoundingClientRect().height / card.offsetHeight);
    return {
      side: card.classList.contains("recipe-card--back") ? "back" : "front",
      showing: card.offsetHeight > 0 && !card.closest('[data-preview-hidden="true"]'),
      overrunPx: Math.round(editor.getBoundingClientRect().bottom - limit),
    };
  });
}

/** The side the written note's first piece settled on. */
function notePrintsOn(page: Page) {
  return page.evaluate(() => {
    const piece = document.querySelector<HTMLElement>("#recipe-page-deck .recipe-card__tail .recipe-card__tail-item");
    return piece?.closest(".recipe-card")?.classList.contains("recipe-card--back") ? "back" : piece ? "front" : null;
  });
}

test("a new note opens on the side it prints on, and that side shows", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const failures: string[] = [];
  let flipped = 0;

  for (const size of ["card-6x4", "letter"]) {
    for (const theme of ["classic", "supper", "garden"]) {
      for (const steps of [2, FULL_FRONT_STEPS[size]]) {
        const where = `${size} ${theme} ${steps} steps`;
        const title = "Pot Stew";
        const item = {
          id: "r1", method: "manual", source: "test", status: "ready", title, addedAt: 0,
          recipe: {
            title,
            ingredients: Array.from({ length: 6 }, (_, i) => ({ raw: `${i + 1} cups of thing ${i + 1}` })),
            instructions: Array.from({ length: steps }, (_, i) => ({ step: i + 1, text: `${STEP}, step ${i + 1}.` })),
          },
        };
        await page.evaluate(() => sessionStorage.clear()).catch(() => {});
        await page.goto("/print");
        await page.evaluate((items) => {
          sessionStorage.setItem("recipeprinter:queue:v1", items);
          sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1"] }));
        }, JSON.stringify([item]));
        await page.goto(`/print?ids=r1&size=${size}&template=${theme}`);
        await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible({ timeout: 60_000 });
        await deckSettled(page);

        await page.getByRole("button", { name: "Add a line" }).first().click();
        await page.getByRole("menuitem", { name: /notes/i }).first().click();
        // Opening the note re-measures the card; give it the time it takes.
        await expect(page.locator('#recipe-page-deck .recipe-card__tail [aria-label="Note"]')).toBeAttached();
        await page.waitForTimeout(1500);
        const opened = await openNote(page);

        await page.keyboard.type("Keeps.");
        await page.mouse.click(5, 500);
        await deckSettled(page);
        await expect.poll(() => notePrintsOn(page)).not.toBeNull();
        const printsOn = await notePrintsOn(page);
        if (printsOn === "back") flipped += 1;

        if (!opened) {
          failures.push(`${where}: no open note line`);
          continue;
        }
        if (opened.side !== printsOn) failures.push(`${where}: opened on the ${opened.side}, prints on the ${printsOn}`);
        if (!opened.showing) failures.push(`${where}: opened on the ${opened.side}, which isn't showing`);
        if (opened.overrunPx > 1) failures.push(`${where}: open note runs ${opened.overrunPx}px past its face`);
      }
    }
  }

  // The full fronts really were full: some notes had to go on the back.
  expect(flipped, "notes that settled on the back").toBeGreaterThan(0);
  expect(failures).toEqual([]);
});
