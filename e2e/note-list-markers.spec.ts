import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { deckSettled } from "./workspace";
import { RECIPE_PRINT_TEMPLATE_OPTIONS } from "../lib/printTemplates";

/**
 * A bulleted or numbered note drew its own plain "•" and "1." while the
 * ingredients and steps above it wore the theme's bullets and number badges,
 * so one card had two list designs (Amelia, 2026-12-05).
 *
 * The rule, on every theme: a note's number looks like that card's step
 * numbers, and a note's bullet like its ingredient bullets. Cards opened from
 * session storage: no import, nothing billed.
 */
test.skip(({ isMobile }) => isMobile, "the theme picker is the desktop panel");

const recipe = (id: string, title: string, noteList: "bullet" | "number") => ({
  id,
  method: "manual",
  source: "test",
  status: "ready",
  title,
  addedAt: 0,
  recipe: {
    title,
    note: "Keeps for three days.\nFreezes well.",
    noteList,
    ingredients: [{ raw: "1 cup flour" }, { raw: "2 eggs" }],
    instructions: [
      { step: 1, text: "Mix." },
      { step: 2, text: "Bake." },
    ],
  },
});

/** The look of an element (or its ::before), as the list design is drawn. */
const LOOK = ["content", "width", "height", "background-color", "border-radius", "color", "font-weight", "font-size"];
/** A typed marker (Typewriter's "1." and "-", Document's "1.") is text with
 *  no badge behind it: its box is the line it sits on, and a note's lines are
 *  spaced as the note's, so only the glyph is compared. */
const LINE_BOX = new Set(["width", "height"]);
const typed = (marker: Record<string, string>) => marker["background-color"] === "rgba(0, 0, 0, 0)";

async function look(page: Page, selector: string, pseudo: string | null) {
  return page.locator(selector).first().evaluate(
    (el, [props, pseudo]) => {
      const style = getComputedStyle(el, pseudo as string | null);
      return Object.fromEntries((props as string[]).map((prop) => [prop, style.getPropertyValue(prop)]));
    },
    [LOOK, pseudo] as const,
  );
}

test("a note's bullets and numbers match the theme's ingredients and steps", async ({ page }) => {
  test.setTimeout(240_000);
  await page.setViewportSize({ width: 1600, height: 900 });
  await page.addInitScript((items) => {
    if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
    const queue = JSON.parse(items) as Array<{ id: string }>;
    sessionStorage.setItem("recipeprinter:queue:v1", items);
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: queue.map((item) => item.id) }));
  }, JSON.stringify([recipe("r1", "Numbered Notes", "number"), recipe("r2", "Bulleted Notes", "bullet")]));
  await page.goto("/print");
  await deckSettled(page);

  const failures: string[] = [];
  for (const { id: theme } of RECIPE_PRINT_TEMPLATE_OPTIONS) {
    const option = page.locator(`.recipe-template-option--${theme}`).filter({ visible: true });
    if ((await option.count()) === 0) await page.getByRole("button", { name: /seasonal themes/i }).click();
    await option.first().click();
    await deckSettled(page);

    const card = (title: string) => `.recipe-page-canvas .recipe-template--${theme}:has(.recipe-card__title:text-is("${title}"))`;
    const numbered = card("Numbered Notes");
    const bulleted = card("Bulleted Notes");
    await expect(page.locator(`${numbered} .recipe-card__tail-text`).first()).toBeVisible();
    await expect(page.locator(`${bulleted} .recipe-card__tail-text`).first()).toBeVisible();

    const step = await look(page, `${numbered} .recipe-card__method .recipe-card__step-number`, null);
    const noteNumber = await look(page, `${numbered} .recipe-card__tail .recipe-card__tail-marker`, null);
    const ingredientBullet = await look(page, `${bulleted} .recipe-card__ingredients li`, "::before");
    const noteBullet = await look(page, `${bulleted} .recipe-card__tail .recipe-card__tail-marker`, "::before");

    const pairs = [
      ["number", step, noteNumber],
      ["bullet", ingredientBullet, noteBullet],
    ] as const;
    for (const [kind, list, note] of pairs) {
      for (const prop of LOOK) {
        if (LINE_BOX.has(prop) && typed(list) && typed(note)) continue;
        if (list[prop] !== note[prop]) failures.push(`${theme} ${kind} ${prop}: list ${list[prop]}, note ${note[prop]}`);
      }
    }
  }
  expect(failures, "note markers that don't match the theme's list design").toEqual([]);
});
