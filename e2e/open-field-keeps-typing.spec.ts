import { expect, test } from "./guarded";

/**
 * Typing in a line, then changing its text size from the bar, put the line
 * back to what it said before the typing, and leaving it saved that: the new
 * words were gone (found 2026-12-04). The open field is the browser's own
 * editable text, seeded once; anything that redrew the card around it seeded
 * it again from where the edit began.
 *
 * The rule, for every kind of open rich field on a recipe (an ingredient, a
 * step, the notes): what's typed stays when the card redraws. Only a real
 * browser shows it: the app's React resets the field where the unit tests'
 * React doesn't. A recipe opened from session storage: nothing imported or
 * billed.
 */
test.skip(({ isMobile }) => isMobile, "clicking into a line is the desktop deck");

const lines: Array<[string, string]> = [
  ["ingredient", ".recipe-card__ingredients li [data-edit-text]"],
  ["step", ".recipe-card__method li [data-edit-text]"],
  ["note", ".recipe-card__tail-text"],
];

test("an open line keeps what was typed when the card redraws", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.addInitScript(() => {
    if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
    const recipe = {
      title: "Lemon Pasta",
      note: "Save a cup of the pasta water.",
      ingredients: [{ raw: "12 oz spaghetti" }, { raw: "2 lemons" }],
      instructions: [{ step: 1, text: "Boil the spaghetti." }, { step: 2, text: "Toss with lemon." }],
    };
    const item = { id: "r1", method: "manual", source: "test", status: "ready", title: recipe.title, addedAt: 0, recipe };
    sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1"] }));
  });

  for (const [name, selector] of lines) {
    await page.goto("/print");
    const line = page.locator(`#recipe-page-deck ${selector}`).first();
    await expect(line, name).toBeVisible();
    const field = page.locator("#recipe-page-deck [contenteditable='true']:focus");
    // The first press can only select the recipe; the next opens the line.
    await line.click();
    if ((await field.count()) === 0) await line.click();
    await expect(field, name).toBeVisible();
    await page.keyboard.press("End");
    await page.keyboard.type(" TYPED");
    await expect(field, name).toContainText("TYPED");

    // Redraw the card around the open field: a new size for its text.
    await page.locator(".recipe-text-toolbar").getByRole("button", { name: /text size/i }).click();
    await page.getByRole("menuitemradio", { checked: false }).first().click();

    await expect(field, name).toContainText("TYPED");
  }
});
