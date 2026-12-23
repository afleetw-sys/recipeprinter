import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { bookStartedBeforeStudio, deckSettled } from "./workspace";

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

/** A recipe of `steps` steps, with a note already on it or none. */
const dish = (n: number, steps: number, note?: string) => ({
  id: `r${n}`, method: "manual", source: "test", status: "ready", title: `Dish ${n}`, addedAt: 0,
  recipe: {
    title: `Dish ${n}`,
    ...(note ? { note } : {}),
    ingredients: Array.from({ length: 6 }, (_, i) => ({ raw: `${i + 1} cups of thing ${i + 1}` })),
    instructions: Array.from({ length: steps }, (_, i) => ({ step: i + 1, text: `${STEP}, step ${i + 1}.` })),
  },
});

/** Opens these recipes as a cookbook, or as recipe cards. */
async function openDeck(page: Page, items: ReturnType<typeof dish>[], book: boolean) {
  // Written from a page with no app on it: an open /print saves its own deck
  // as it is left, over this one.
  await page.goto("/robots.txt");
  await page.evaluate(
    ({ items, book }) => {
      sessionStorage.clear();
      localStorage.clear();
      const ids = items.map((item) => item.id);
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify(items));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids }));
      if (!book) return;
      sessionStorage.setItem(
        "recipeprinter:project-meta:v1",
        JSON.stringify({
          cookbookMode: true, cookbookWelcomeCompleted: true, optionalLinesExplicit: true, tableOfContents: true,
          fieldSwitches: { description: true, note: true },
          cover: { title: "Our Recipes", author: "The Smiths", template: "classic" },
          sections: [{ id: "s1", title: "Dinners", itemIds: ids }],
        }),
      );
    },
    { items, book },
  );
  await page.goto(book ? "/print" : `/print?ids=${items.map((item) => item.id).join(",")}&size=card-6x4&template=classic`);
  await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible({ timeout: 60_000 });
  await deckSettled(page);
}

/** Goes to the recipe's first page: from the rail, or on a phone by scrolling
    down to it from the top, where the page on screen is the one the toolbar acts on. */
async function openDish(page: Page, title: string, screen: string) {
  if (screen === "desktop") {
    await page.getByRole("navigation", { name: "Pages" }).getByRole("button", { name: new RegExp(title) }).first().click();
    await deckSettled(page);
    return;
  }
  const heading = page.locator("#recipe-page-deck .recipe-card--front .recipe-card__title").filter({ hasText: title }).first();
  const inView = async () =>
    (await heading.count()) > 0 &&
    (await heading.evaluate((el) => {
      const { top } = el.getBoundingClientRect();
      return top > 0 && top < window.innerHeight / 2;
    }));
  const deck = page.locator("#recipe-page-deck");
  await deck.evaluate((el) => el.scrollTo({ top: 0, behavior: "instant" }));
  await deckSettled(page);
  for (let i = 0; i < 40 && !(await inView()); i++) {
    await deck.evaluate((el) => el.scrollBy({ top: el.clientHeight / 2, behavior: "instant" }));
    await deckSettled(page);
  }
  // The toolbar follows the page on screen a beat after it stops.
  await page.waitForTimeout(500);
}

const storedNotes = (page: Page) =>
  page.evaluate(() =>
    (JSON.parse(sessionStorage.getItem("recipeprinter:queue:v1") ?? "[]") as { recipe: { note?: string } }[]).map((item) => item.recipe.note ?? null),
  );

/**
 * In a cookbook, picking Notes from the "+" menu scrolled to the next spread
 * and closed the note before a word could be typed (Amelia, 2026-12-23). The
 * deck was sent to the note's page number, but a book's deck counts spreads.
 * One-sided cards lost the note the same way when it went on the next card,
 * and a note already written on a later page opened out of sight.
 *
 * The rule: wherever the note's page is (this one, the one facing it, the next
 * spread, the next card), picking Notes leaves it open with the cursor in it,
 * on screen, and what is typed is that recipe's note, still there after a
 * reload.
 */
// 60 steps run onto a second page, and the note goes there; 37 fill one page
// exactly, so the note makes a new one. Each starts once on a left page (the
// note faces it) and once on a right (the note is over on the next spread).
const BOOK = [2, 60, 2, 60, 37, 2, 37, 2];
const DECKS = [
  { name: "cookbook", book: true, steps: BOOK },
  { name: "cookbook, notes already written", book: true, steps: BOOK, note: "Old." },
  // 7 steps fill a card, 12 run onto a second.
  { name: "one-sided cards", book: false, oneSided: true, steps: [12, 7, 2] },
];

for (const { width, height, screen } of [
  { width: 1600, height: 1000, screen: "desktop" },
  { width: 390, height: 844, screen: "phone" },
]) {
  test(`picking Notes keeps the note open and on screen, on any page (${screen})`, async ({ page }) => {
    test.setTimeout(400_000);
    page.setDefaultTimeout(15_000);
    await bookStartedBeforeStudio(page);
    const failures: string[] = [];

    for (const { name, book, steps, note, oneSided } of DECKS) {
      // The Two-sided switch is in the desktop's settings panel.
      if (oneSided && screen === "phone") continue;
      await page.setViewportSize({ width, height });
      await openDeck(page, steps.map((count, i) => dish(i + 1, count, note)), book);
      if (oneSided) {
        const twoSided = page.getByRole("checkbox", { name: /Two-sided/ });
        await twoSided.uncheck({ force: true });
        await deckSettled(page);
      }
      // The one-time "Sign in to save" tip sits over a phone's page toolbar.
      if (screen === "phone") await page.locator(".rp-signin-hint__close").click();
      for (let n = 1; n <= steps.length; n++) {
        const where = `${name}, Dish ${n}`;
        await openDish(page, `Dish ${n}`, screen);
        await page.getByRole("button", { name: "Add a line" }).filter({ visible: true }).first().click();
        await page.getByRole("menuitem", { name: /notes/i }).first().click();
        const editor = page.locator('#recipe-page-deck .recipe-card__tail [aria-label="Note"]');
        // Long enough for the page to be measured again and the deck to move.
        await page.waitForTimeout(1000);
        await deckSettled(page);
        if ((await editor.count()) !== 1) {
          failures.push(`${where}: no open note`);
          continue;
        }
        const open = await editor.evaluate((el) => {
          const box = el.getBoundingClientRect();
          return {
            focused: el.contains(document.activeElement),
            onScreen: box.height > 0 && box.top >= 0 && box.bottom <= window.innerHeight && box.left >= 0 && box.right <= window.innerWidth,
          };
        });
        if (!open.focused) failures.push(`${where}: the note doesn't have the cursor`);
        if (!open.onScreen) failures.push(`${where}: the note is off screen`);
        await page.keyboard.type(` Mine ${n}.`);
        // Leaving the field saves it (Escape would cancel).
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
        await deckSettled(page);
      }
      const expected = steps.map((_, i) => `${note ? `${note} ` : ""}Mine ${i + 1}.`);
      // The working copy is written a moment after the edit.
      await expect.poll(() => storedNotes(page), { timeout: 3_000 }).toEqual(expected).catch(() => {});
      const written = await storedNotes(page);
      if (JSON.stringify(written) !== JSON.stringify(expected)) failures.push(`${name}: notes were ${JSON.stringify(written)}`);
      await page.reload();
      await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible({ timeout: 60_000 });
      const reloaded = await storedNotes(page);
      if (JSON.stringify(reloaded) !== JSON.stringify(expected)) failures.push(`${name}: after a reload, notes were ${JSON.stringify(reloaded)}`);
    }
    expect(failures).toEqual([]);
  });
}
