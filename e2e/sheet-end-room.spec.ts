import type { Locator, Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { bookStartedBeforeStudio, closeCookbookWalkthrough } from "./workspace";

/**
 * Every phone sheet on /print, scrolled to its end, leaves room under its last
 * item, and on a phone with a home bar the item clears that too. Each sheet
 * set its own: 18px here, 4px there, and exactly the home bar's height with
 * nothing over it (Amelia, 2026-12-24). The room is `--cp-sheet-end`.
 *
 * Real layout, so a real browser; Chromium only, which can pretend to have a
 * home bar. Recipes come from session storage: no import, nothing billed.
 */

test.skip(({ browserName }) => browserName !== "chromium", "only Chromium can pretend to have a home bar");

const HOME_BAR = 34;

/** From the bottom of the last thing drawn in the sheet to the screen's. */
async function roomAtEnd(sheet: Locator) {
  await expect(sheet).toBeVisible();
  // Slid all the way up.
  await expect.poll(() => sheet.evaluate((el) => el.getAnimations().some((run) => run.playState === "running"))).toBe(false);
  return sheet.evaluate((el) => {
    for (const box of [el, ...el.querySelectorAll("*")]) if (box.scrollHeight > box.clientHeight) box.scrollTop = box.scrollHeight;
    let end = 0;
    for (const node of el.querySelectorAll<HTMLElement>("button, input, select, textarea, a, img, label, p, span, svg")) {
      const box = node.getBoundingClientRect();
      if (box.width > 1 && box.height > 1 && getComputedStyle(node).visibility !== "hidden" && !node.closest(".sr-only")) end = Math.max(end, box.bottom - (node.matches("p") ? parseFloat(getComputedStyle(node).paddingBottom) : 0));
    }
    return Math.round(window.innerHeight - end);
  });
}

async function open(page: Page, cookbook: boolean) {
  await page.addInitScript((cookbook) => {
    const recipe = (title: string) => ({ title, image: "/icon.png", sourceUrl: "https://example.com/soup", ingredients: [{ raw: "1 cup peas" }], instructions: [{ step: 1, text: "Simmer." }] });
    const item = (id: string, title: string) => ({ id, method: "manual", source: "test", status: "ready", title, addedAt: 0, recipe: recipe(title) });
    sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item("r1", "Pea Soup"), item("r2", "Lemon Chicken")]));
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: ["r1", "r2"] }));
    if (cookbook) sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true, sections: [{ id: "s1", title: "Dinners", itemIds: ["r1", "r2"] }] }));
  }, cookbook);
  await page.goto("/print");
  if (cookbook) await closeCookbookWalkthrough(page);
}

for (const homeBar of [0, HOME_BAR]) {
  for (const cookbook of [false, true]) {
    test(`${cookbook ? "cookbook" : "card"} sheets leave room at the end, home bar ${homeBar}px`, async ({ page }) => {
      test.setTimeout(120_000);
      // A tall screen and a short one, so sheets are measured scrolled and not.
      const client = await page.context().newCDPSession(page);
      await client.send("Emulation.setSafeAreaInsetsOverride", { insets: { bottom: homeBar, bottomMax: homeBar } });
      if (cookbook) await bookStartedBeforeStudio(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await open(page, cookbook);

      const rooms: Record<string, number> = {};
      const design = page.locator(".recipe-design-panel.is-mobile-open");
      const tool = (name: string) => page.locator(".recipe-mobile-toolbar__btn").filter({ hasText: name, visible: true }).click();
      const shut = async () => {
        await page.keyboard.press("Escape");
        await expect(design).toHaveCount(0);
      };
      let height = 844;
      const note = async (name: string, sheet: Locator) => {
        rooms[`${name}, ${height}px tall`] = await roomAtEnd(sheet);
      };
      const resize = async (to: number) => {
        height = to;
        await page.setViewportSize({ width: 390, height });
      };

      await page.locator(".recipe-page-toolbar__photo").filter({ visible: true }).first().click();
      for (const to of [480, 844]) {
        await resize(to);
        await note("Photo", page.locator(".image-picker-sheet.is-open"));
      }
      await page.keyboard.press("Escape");

      for (const to of [844, 480]) {
        await resize(to);
        for (const name of cookbook ? ["Basics"] : ["Size", "Theme"]) {
          await tool(name);
          await note(name, design);
          if (name !== "Size") {
            await design.locator(".recipe-template-customize").first().click();
            await note("Customize this theme", design);
            await design.getByRole("radio").nth(2).click({ force: true });
            await note("Customize this theme, changed", design);
            await design.getByRole("button", { name: "Back to themes" }).click();
          }
          await shut();
        }
        await tool("Layout");
        await note("Layout", design);
        await design.getByRole("button", { name: "Each size on its own" }).click();
        await note("Sizes", page.locator(".recipe-sizes-popover"));
        await page.locator(".recipe-sizes-popover__close").click();
        await design.getByRole("button", { name: "Recipe headings & fields" }).click();
        await note("Headings and fields", design);
        await design.getByRole("button", { name: "Back to Layout" }).click();
        await shut();
        await tool("Add");
        // Free recipe cards hold one recipe, so there Add opens the upgrade.
        if (cookbook) await note("Add recipe", page.locator(".recipe-add-dialog__panel"));
        else await note("Upgrade", page.locator('.sheet[role="dialog"], [role="dialog"] .sheet').first());
        await page.keyboard.press("Escape");
      }
      const least = homeBar ? homeBar + 12 : 24;
      expect(Object.entries(rooms).filter(([, room]) => room < least)).toEqual([]);
    });
  }
}
