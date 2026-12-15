import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { deckSettled } from "./workspace";

/**
 * Retyping a line on the back of a card and clicking out turned the card to
 * its front (Amelia, 2026-12-15). Most often on a card whose back holds only
 * its notes, which is every card with a full front since notes stopped
 * squeezing onto it.
 *
 * The rule, at both sizes and on two themes, for a back holding only notes
 * and a back holding steps too: retype a line on the back, or add one below
 * it, click out, and the back is still the side showing. Cards opened from
 * session storage: no import, nothing billed.
 */
test.skip(({ isMobile }) => isMobile, "the desktop deck's front/back arrows");

const STEP = "Stir the pot slowly and keep going until everything is combined and hot";
const NOTE = "Keeps for three days in the fridge. Freezes well for a month.\nReheat gently with a splash of water.";

/** Steps that fill the front so the notes go on the back, and steps that run
    on to the back themselves. */
const BACKS: Record<string, { notesOnly: number; steps: number }> = {
  "card-6x4": { notesOnly: 7, steps: 12 },
  letter: { notesOnly: 33, steps: 45 },
};

const showingSide = (page: Page) =>
  page.evaluate(() => {
    const card = Array.from(document.querySelectorAll<HTMLElement>("#recipe-page-deck .recipe-card")).find((c) => c.offsetHeight > 0);
    return card?.classList.contains("recipe-card--back") ? "back" : "front";
  });

async function clickOut(page: Page) {
  const box = (await page.locator("#recipe-page-deck .recipe-card").filter({ visible: true }).first().boundingBox())!;
  await page.mouse.click(box.x + box.width + 40, box.y + box.height / 2);
}

test("a line retyped or added on a card's back leaves the back showing", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const failures: string[] = [];

  for (const size of ["card-6x4", "letter"]) {
    for (const theme of ["classic", "supper"]) {
      for (const [back, steps] of Object.entries(BACKS[size])) {
        const item = {
          id: "r1", method: "manual", source: "test", status: "ready", title: "Pot Stew", addedAt: 0,
          recipe: {
            title: "Pot Stew",
            note: NOTE,
            ingredients: Array.from({ length: 6 }, (_, i) => ({ raw: `${i + 1} cups of thing ${i + 1}` })),
            instructions: Array.from({ length: steps }, (_, i) => ({ step: i + 1, text: `${STEP}, step ${i + 1}.` })),
          },
        };
        await page.goto("/print");
        await page.evaluate((items) => {
          sessionStorage.setItem("recipeprinter:queue:v1", items);
          sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1"] }));
        }, JSON.stringify([item]));
        await page.goto(`/print?ids=r1&size=${size}&template=${theme}`);
        await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible({ timeout: 60_000 });
        await deckSettled(page);

        const backCard = page.locator("#recipe-page-deck .recipe-card--back");
        const lineSelector = back === "notesOnly" ? ".recipe-card__tail-text" : ".recipe-card__method li";
        // The card is the one described: notes alone on the back, or steps there too.
        await expect(backCard.locator(".recipe-card__tail-item").first(), `${size} ${theme} ${back}: notes on the back`).toBeAttached();
        const backSteps = await backCard.locator(".recipe-card__method li").count();
        expect(back === "notesOnly" ? backSteps === 0 : backSteps > 0, `${size} ${theme} ${back}: steps on the back`).toBe(true);

        for (const action of ["retype", "add below"]) {
          const where = `${size} ${theme} ${back}, ${action}`;
          if ((await showingSide(page)) !== "back") await page.getByRole("button", { name: "Show back" }).first().click();
          await expect.poll(() => showingSide(page)).toBe("back");
          await backCard.locator(lineSelector).filter({ visible: true }).last().click();
          if (action === "retype") {
            await page.keyboard.press("ControlOrMeta+a");
            await page.keyboard.type("Rest it before serving.");
          } else {
            await page.getByRole("button", { name: /add below/i }).first().click();
            await page.keyboard.type("Serve warm.");
          }
          await clickOut(page);
          await deckSettled(page);
          await page.waitForTimeout(1000);
          const side = await showingSide(page);
          if (side !== "back") failures.push(`${where}: turned to the ${side}`);
        }
      }
    }
  }

  expect(failures).toEqual([]);
});
