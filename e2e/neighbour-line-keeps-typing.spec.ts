import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { closeCookbookWalkthrough } from "./workspace";

/**
 * Typing into a line of a big cookbook, the line closed under the typing and
 * the deck ran on to the back cover (found 2026-12-07). Pressing End to get to
 * the end of the line did it: on a Mac, End (and Home, Page Up, Page Down)
 * isn't a caret key in a browser, it scrolls the page. Here the page is the
 * deck, so it scrolled away, landed on another spread, the deck took that as
 * the cook moving on and closed the line, and the rest of the typing reached
 * the deck instead: every Space paged forward. Not only lines: the title and
 * the details (servings, cook time) did the same (recorded 2026-12-08).
 *
 * The rule: inside any open field on the deck, those keys move the caret and
 * the deck stays where it is, so what you type next goes into the field. A
 * line is opened the way a cook reaches one on the next page: a click takes
 * you there, the next click opens it. Needs real scrolling, so a browser; a
 * book from session storage, nothing imported or billed. The keys only scroll
 * on a Mac, so on Linux this passes with or without the fix.
 */
test.skip(({ isMobile }) => isMobile, "clicking into a line is the desktop deck");
test.describe.configure({ timeout: 180_000 });

const RECIPES = 40;
const CHAPTERS = 4;

function book() {
  const items = Array.from({ length: RECIPES }, (_, i) => {
    const title = `Recipe ${String(i + 1).padStart(3, "0")}`;
    const recipe = {
      title,
      servings: "4",
      ingredients: Array.from({ length: 6 }, (_, k) => ({ raw: `${k + 1} cup ingredient ${k + 1} of r${i + 1}` })),
      instructions: Array.from({ length: 4 }, (_, k) => ({ step: k + 1, text: `Step ${k + 1}: stir until smooth.` })),
    };
    return { id: `r${i + 1}`, method: "manual", source: "test", status: "ready", title, addedAt: i, recipe };
  });
  const per = Math.ceil(RECIPES / CHAPTERS);
  const sections = Array.from({ length: CHAPTERS }, (_, c) => ({
    id: `s${c + 1}`,
    title: `Chapter ${c + 1}`,
    itemIds: items.slice(c * per, (c + 1) * per).map((item) => item.id),
  }));
  return { items, sections };
}

/** Until the page has been idle for a few frames: any scroll has landed. */
async function settle(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        // Safari has no requestIdleCallback; a frame stands in for it there.
        const whenIdle = (fn: () => void) =>
          "requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 4000 }) : requestAnimationFrame(fn);
        const idle = (n: number) => (n === 0 ? resolve() : whenIdle(() => setTimeout(() => idle(n - 1), 50)));
        idle(3);
      }),
  );
}

test("keys that scroll a page leave an open field open, and typing goes into it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const { items, sections } = book();
  await page.addInitScript(
    ([queue, chapters]) => {
      if (sessionStorage.getItem("recipeprinter:queue:v1")) return;
      const parsed = JSON.parse(queue) as Array<{ id: string }>;
      sessionStorage.setItem("recipeprinter:queue:v1", queue);
      sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: parsed.map((item) => item.id) }));
      sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true, sections: JSON.parse(chapters) }));
    },
    [JSON.stringify(items), JSON.stringify(sections)] as const,
  );
  await page.goto("/print");
  await closeCookbookWalkthrough(page);
  await expect(page.locator("[data-rail-recipe]")).toHaveCount(RECIPES, { timeout: 120_000 });

  // Every kind of field the deck edits in: a line (contenteditable), the
  // title (a textarea while it's open) and a detail (an input). WebKit scrolled
  // the deck from all three; Chromium from most.
  const field = page.locator("#recipe-page-deck :is(input, textarea, [contenteditable='true']):focus");
  const activeSpread = page.locator("#recipe-page-deck .recipe-page-slide.is-active");
  const kinds: Array<{ kind: string; open: () => Promise<{ keeps: string }> }> = [
    {
      kind: "a line on the next page",
      open: async () => {
        // A line on a page next to the one the rail went to, pinned by its
        // words: once the deck moves, "a page you're not on" is a different page.
        const neighbour = page.locator("#recipe-page-deck .recipe-page-slide:not(.is-active) .recipe-card__ingredients li [data-edit-text]").first();
        const owner = ((await neighbour.textContent()) ?? "").match(/of (r\d+)$/)?.[1];
        expect(owner).toBeTruthy();
        const line = page.locator("#recipe-page-deck [data-edit-text]").filter({ hasText: new RegExp(`^1 cup ingredient 1 of ${owner}$`) });
        // The first click takes the deck to that page, the second opens the
        // line, as a cook does. A second click sent while the deck was still
        // scrolling there landed on a moving page and went nowhere (CI,
        // 2026-12-22), so let it land first, and ask again if it didn't open.
        await expect(async () => {
          if ((await field.count()) === 0) await line.click();
          await settle(page);
          if ((await field.count()) === 0) await line.click();
          await expect(field).toBeVisible({ timeout: 2_000 });
        }).toPass({ timeout: 30_000 });
        return { keeps: `of ${owner}` };
      },
    },
    {
      kind: "the title",
      open: async () => {
        // Each pass types a 7 into it, so match the words, not the whole title.
        await activeSpread.locator(".recipe-card__title", { hasText: "Recipe 020" }).first().click();
        return { keeps: "Recipe 020" };
      },
    },
    {
      kind: "servings",
      open: async () => {
        await activeSpread.getByRole("textbox", { name: "Servings", exact: true }).first().click();
        return { keeps: "" };
      },
    },
  ];
  for (const { kind, open } of kinds) {
    for (const key of ["End", "Home", "PageDown", "PageUp"]) {
      const at = `${kind}, ${key}`;
      await page.locator('[data-rail-recipe="r20"]').first().click();
      await settle(page);
      const { keeps } = await open();
      await expect(field, at).toBeVisible();
      await settle(page);
      const spread = await activeSpread.getAttribute("aria-label");

      await page.keyboard.press(key);
      await page.waitForTimeout(800);
      await settle(page);
      await expect(field, `${at} closed the field`).toHaveCount(1);
      await expect(activeSpread, `${at} moved the deck`).toHaveAttribute("aria-label", spread!);

      await page.keyboard.type("7");
      const typed = await field.evaluate((el) => (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value : el.textContent ?? ""));
      expect(typed, at).toContain("7");
      if (keeps) expect(typed, at).toContain(keeps);
      await page.keyboard.press("Escape");
    }
  }
});
