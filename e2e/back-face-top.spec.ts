import { expect, test } from "./guarded";
import { deckSettled } from "./workspace";
import { PRINT_CARD_SIZE_OPTIONS, RECIPE_PRINT_TEMPLATE_OPTIONS } from "../lib/printTemplates";

/**
 * Turning a two-sided card over, the back's first line should start as far
 * from the top edge as the title does on the front. Amelia reported it twice
 * (2026-12-10, then "still" on 2026-12-11): giving the back the front's
 * padding wasn't enough, because the title and the back's first line don't
 * sit at the top of their boxes the same way.
 *
 * Measured where it prints (print media, as print-sizing.spec does), on every
 * theme at both sizes, by where each first line's capitals start, not the
 * top of its line box. A deck from session storage: no import, nothing billed.
 */
test.skip(({ isMobile }) => isMobile, "one engine is enough for a layout rule");

const DPI = 96;
const TOLERANCE_IN = 0.02;
/** Poster's title sits in a colour tab hung above the card's frame; a back has
    no tab, and its text has to stay inside the frame. */
const TITLE_ABOVE_THE_FRAME = new Set(["poster"]);

const recipe = (id: string, title: string, ingredients: number, steps: number) => ({
  id,
  method: "text",
  source: "test",
  status: "ready",
  title,
  recipe: {
    title,
    ingredients: Array.from({ length: ingredients }, (_, i) => ({
      raw: `${i + 1} cups of ingredient number ${i + 1}, finely chopped`,
    })),
    instructions: Array.from({ length: steps }, (_, i) => ({
      step: i + 1,
      text: `Stir the pot well, scrape the bottom, and keep it at a low simmer for a while longer, step ${i + 1}.`,
    })),
  },
});

/** One back that carries on the steps, one that carries on the ingredients. */
const items = [recipe("back-steps", "Lemon Chicken", 6, 40), recipe("back-ingredients", "Pea Soup", 120, 3)];

/** Each titled front's cap line, and its back's first line's, in px from the card's top. */
const capLines = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const canvas = document.createElement("canvas").getContext("2d")!;
    const visible = (el: Element) =>
      (el as HTMLElement).checkVisibility?.({ checkOpacity: true, checkVisibilityCSS: true }) ?? true;
    /** The cap line of the first line of text in `root`. */
    const firstCapLine = (root: Element) => {
      let best: { top: number; text: string } | null = null;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const raw = node.textContent ?? "";
        if (!raw.trim()) continue;
        const el = node.parentElement!;
        if (!visible(el) || el.closest("[aria-hidden='true'], .recipe-card__footer")) continue;
        const style = getComputedStyle(el);
        const range = document.createRange();
        range.selectNodeContents(node);
        const rects = [...range.getClientRects()].filter((r) => r.height > 0 && r.width > 0);
        if (rects.length === 0) continue;
        const first = rects.reduce((a, b) => (b.top < a.top ? b : a));
        const letters = raw.replace(/[^\p{L}\p{N}]/gu, "");
        if (!letters) continue;
        canvas.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
        // A text range's box is the font's ascent to descent. Lines are lined
        // up by their capitals (an "h" or "k" climbs above them, and which
        // letters a title has shouldn't decide where it starts), so the top
        // is the cap line: the font's ascent less the height of an "H".
        const m = canvas.measureText("H");
        const top = first.top + (m.fontBoundingBoxAscent - m.actualBoundingBoxAscent);
        if (!best || top < best.top) best = { top, text: letters.slice(0, 30) };
      }
      return best;
    };
    // Each titled front, paired with the back printed behind it.
    const pairs: { title: string; front: { top: number; text: string }; back: { top: number; text: string } }[] = [];
    let front: { top: number; text: string } | null = null;
    for (const pageEl of document.querySelectorAll("#recipe-page-deck .recipe-card-page")) {
      const card = pageEl.querySelector(".recipe-card:not(.recipe-card--blank)");
      if (!card) continue;
      const pageTop = card.getBoundingClientRect().top;
      const at = (ink: { top: number; text: string } | null) => ink && { top: ink.top - pageTop, text: ink.text };
      const title = card.querySelector(".recipe-card__title");
      if (card.classList.contains("recipe-card--back")) {
        const back = at(firstCapLine(card.querySelector(".recipe-card__cols") ?? card));
        if (front && back) pairs.push({ title: front.text, front, back });
        front = null;
      } else {
        front = title ? at(firstCapLine(title)) : null;
      }
    }
    return pairs;
  });

for (const { id: size } of PRINT_CARD_SIZE_OPTIONS) {
  test(`a card's back starts where its front's title does, on every theme at ${size}`, async ({ page }) => {
    test.setTimeout(300_000);
    await page.addInitScript((items) => {
      sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify(items));
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: items.map((i) => i.id) }));
      localStorage.setItem(
        "recipeprinter:print-settings:v1",
        JSON.stringify({ doubleSided: true, showPhoto: false, showSourceUrl: false }),
      );
    }, items);

    await page.setViewportSize({ width: 1600, height: 900 });
    await page.goto(`/print?ids=${items.map((i) => i.id).join(",")}&size=${size}`);
    const off: string[] = [];
    for (const { id: theme } of RECIPE_PRINT_TEMPLATE_OPTIONS) {
      await page.emulateMedia({ media: "screen" });
      const option = page.locator(`.recipe-template-option--${theme}`).filter({ visible: true });
      if ((await option.count()) === 0) await page.getByRole("button", { name: /seasonal themes/i }).click();
      await option.first().click();
      await expect(page.locator(`#recipe-page-deck .recipe-template--${theme} .recipe-card`).first()).toBeAttached();
      await deckSettled(page);
      await page.evaluate(() => document.fonts.ready);
      await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
      await page.emulateMedia({ media: "print" });
      const pairs = await capLines(page);
      expect(pairs.map((p) => p.title.toLowerCase()), `${theme}: both recipes have a back`).toEqual([
        "lemonchicken",
        "peasoup",
      ]);
      for (const { title, front, back } of pairs) {
        const diff = (back.top - front.top) / DPI;
        if (Math.abs(diff) > TOLERANCE_IN && !TITLE_ABOVE_THE_FRAME.has(theme))
          off.push(
            `${theme}, ${title}: the back's "${back.text}" starts ${Math.abs(diff).toFixed(3)}in ` +
              `${diff > 0 ? "below" : "above"} the front's title`,
          );
      }
    }
    expect(off, "backs that don't start where their front's title does").toEqual([]);
  });
}
