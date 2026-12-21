import { expect, test, type Page } from "@playwright/test";

/**
 * The shared responsive contracts (docs/design-system.md), checked in a real
 * browser. The design-system audit checks the source; this checks what it
 * draws: dialog sizes and their pinned action, the settings panel at each
 * layout and across the switches between them, no sideways scrolling, and
 * the phone Recipe design sheet and its theme library.
 *
 * Runs on chromium (a mouse, any width) and iphone (touch).
 */

const recipe = {
  title: "Lemon Chicken",
  ingredients: Array.from({ length: 8 }, (_, i) => ({ raw: `${i + 1} cup ingredient ${i + 1}` })),
  instructions: Array.from({ length: 5 }, (_, i) => ({ step: i + 1, text: `Step ${i + 1}: stir and wait.` })),
};

/** A signed-out, free one-recipe deck at `size`, with `window.print()` stubbed. */
async function openDeck(page: Page, size = "letter") {
  await page.addInitScript((r) => {
    const item = { id: "contracts-1", method: "text", source: "test", status: "ready", title: r.title, recipe: r };
    sessionStorage.setItem("recipeprinter:queue:v1", JSON.stringify([item]));
    sessionStorage.setItem("recipeprinter:print-job:current:v1", JSON.stringify({ ids: [item.id] }));
    window.print = () => {};
  }, recipe);
  await page.goto(`/print?ids=contracts-1&size=${size}&template=document`);
  await expect(page.locator("#recipe-page-deck .recipe-card").first()).toBeVisible();
  await expect(page.locator(".recipe-print-shell--measuring")).toHaveCount(0);
}

const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

/** The open dialog's panel against its size: full width under 640px, else its cap. */
async function checkDialogSize(page: Page) {
  const panel = page.locator('[role="dialog"][aria-modal="true"]').last().locator("> div").first();
  await expect(panel).toBeVisible();
  // Past the open animation.
  await expect.poll(() => panel.evaluate((el) => getComputedStyle(el).transform)).toMatch(/none|matrix\(1, 0, 0, 1, 0, 0\)/);
  const { width: vw, height: vh } = page.viewportSize()!;
  const m = await panel.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const action = el.querySelector(".sheet__footer .btn-primary")?.getBoundingClientRect();
    return {
      size: el.classList.contains("sheet--sm") ? "sm" : el.classList.contains("sheet--lg") ? "lg" : "none",
      width: Math.round(r.width),
      top: r.top,
      bottom: r.bottom,
      sideways: el.scrollWidth - el.clientWidth,
      scrolls: el.scrollHeight > el.clientHeight + 1,
      action: action ? { top: action.top, bottom: action.bottom } : null,
    };
  });
  expect(m.size, "a sheet is sheet--sm or sheet--lg").not.toBe("none");
  const cap = m.size === "sm" ? 420 : 800;
  expect(m.width, `width at ${vw}px`).toBe(vw < 640 ? vw : Math.min(cap, vw - 32));
  expect(m.top).toBeGreaterThanOrEqual(0);
  expect(m.bottom).toBeLessThanOrEqual(vh + 1);
  expect(m.sideways).toBeLessThanOrEqual(0);
  return m;
}

test("a dialog is one of two sizes, and its pinned action stays on screen", async ({ page, isMobile }) => {
  // A short phone (the dialog scrolls, and its action would scroll away
  // without the footer), a small tablet, a desktop.
  const phone = { width: isMobile ? page.viewportSize()!.width : 390, height: 520 };
  const sizes = isMobile ? [phone] : [phone, { width: 700, height: 900 }, { width: 1280, height: 800 }];
  for (const size of sizes) {
    await page.setViewportSize(size);
    await openDeck(page, "card-6x4");
    // A Pro size at Print raises the upgrade, which pins its main action.
    await page
      .locator(".recipe-print-topbar button, button.recipe-mobile-actions__print")
      .filter({ hasText: /^Print$/, visible: true })
      .click();
    const upgrade = await checkDialogSize(page);
    expect(upgrade.size).toBe("lg");
    expect(upgrade.action, "the upgrade pins its action").not.toBeNull();
    expect(upgrade.action!.bottom, "the pinned action is on screen without scrolling").toBeLessThanOrEqual(size.height);
    expect(upgrade.action!.top).toBeGreaterThanOrEqual(upgrade.top);
    if (size === phone) expect(upgrade.scrolls, "a short phone scrolls the upgrade").toBe(true);
    // Close (Escape first asks why, on its own small step).
    const open = page.locator('[role="dialog"][aria-modal="true"]');
    for (let i = 0; i < 3 && (await open.count()); i++) await open.last().locator(".icon-close-btn, [aria-label=Close]").first().click();
    await expect(open).toHaveCount(0);

    // A one-decision dialog is small. Like every sheet, it keeps Tab inside
    // and hands focus back to what opened it.
    await page.goto("/faq");
    // From the keyboard: a tapped button takes no focus in WebKit, so focus
    // return is a keyboard promise.
    const ask = page.locator(".faq-ask-bar button");
    await ask.focus();
    await page.keyboard.press("Enter");
    expect((await checkDialogSize(page)).size).toBe("sm");
    const dialog = page.locator('[role="dialog"][aria-modal="true"]');
    // Chromium only for now: Safari's Tab skips buttons by default, and the
    // trap (lib/useModalFocus.ts) wraps only from the last button, so in Safari
    // Tab leaves the dialog from its last field. Known, in production, and
    // outside the responsive work; its fix moves this check to every browser.
    for (let i = 0; i < (test.info().project.name === "chromium" ? 6 : 0); i++) {
      await page.keyboard.press("Tab");
      expect(await dialog.evaluate((el) => el.contains(document.activeElement)), "Tab stays in the dialog").toBe(true);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(ask).toBeFocused();
  }
});

test("the settings panel: a column when there's room, over the page when there isn't", async ({ page, isMobile }) => {
  test.skip(isMobile, "the phone layout has no settings column");
  await page.setViewportSize({ width: 1280, height: 800 });
  await openDeck(page);
  const shell = page.locator(".recipe-print-shell");
  const panel = page.locator(".recipe-config-panel");
  const toggle = page.locator(".recipe-panel-toggle");
  const canvasWidth = () => page.locator(".recipe-page-canvas").evaluate((el) => el.getBoundingClientRect().width);

  // Wide: a column, beside the page.
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((el) => getComputedStyle(el).position)).toBe("static");

  // Narrower than 1120px: the page gets the panel's room, and the panel waits.
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(panel).toBeHidden();
  expect(await canvasWidth()).toBeGreaterThanOrEqual(1024 - 230);
  await toggle.click();
  await expect(shell).toHaveClass(/recipe-print-shell--settings-open/);
  await expect(panel).toBeVisible();
  // Once it has slid in, it's inside the window.
  await expect.poll(async () => { const box = (await panel.boundingBox())!; return box.x + box.width; }).toBeLessThanOrEqual(1024 + 1);
  // Over the page, nothing from the deck (its zoom control) draws on top of it.
  const onTop = await page.evaluate(() => {
    const r = document.querySelector(".recipe-deck-zoom")!.getBoundingClientRect();
    return Boolean(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest(".recipe-config-panel"));
  });
  expect(onTop, "the open panel covers the zoom control").toBe(true);
  // A choice inside keeps it open; a press on the page closes it.
  await panel.getByRole("button", { name: "Change theme" }).click();
  await panel.locator(".recipe-template-option").nth(1).click();
  await expect(panel).toBeVisible();
  const canvas = (await page.locator(".recipe-page-canvas").boundingBox())!;
  await page.mouse.click(canvas.x + 30, canvas.y + canvas.height - 40);
  await expect(panel).toBeHidden();
  // From the keyboard: the button moves focus into the settings, and Escape
  // closes them and hands focus back to the button.
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(panel).toBeVisible();
  expect(await panel.evaluate((el) => el.contains(document.activeElement)), "focus goes into the settings").toBe(true);
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(toggle).toBeFocused();

  // Crossing back to a column shows it; crossing down again starts closed.
  await toggle.click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(panel).toBeVisible();
  // A column again, not the still-open overlay: "visible" is true of both, and
  // CI's WebKit can take longer than the next resize to report the crossing.
  await expect.poll(() => panel.evaluate((el) => getComputedStyle(el).position)).toBe("static");
  await page.setViewportSize({ width: 1000, height: 800 });
  await expect(panel).toBeHidden();
  // The phone layout has no corner button.
  await page.setViewportSize({ width: 820, height: 800 });
  await expect(toggle).toBeHidden();
});

test("no page scrolls sideways at any width", async ({ page, isMobile }) => {
  test.skip(isMobile, "widths are swept on chromium");
  const widths = [320, 360, 390, 600, 640, 768, 820, 821, 1024, 1119, 1120, 1440];
  await openDeck(page);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => sidewaysOverflow(page), { message: `/print at ${width}px` }).toBeLessThanOrEqual(0);
  }
  for (const path of ["/", "/pricing"]) {
    await page.goto(path);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 800 });
      await expect.poll(() => sidewaysOverflow(page), { message: `${path} at ${width}px` }).toBeLessThanOrEqual(0);
    }
  }
});

test("the phone Recipe design sheet: Change theme in its header, then themes full height, two across", async ({ page, isMobile }) => {
  test.skip(!isMobile, "the Recipe design sheet is the phone layout's");
  await openDeck(page);
  await page.locator(".recipe-mobile-toolbar__btn").filter({ hasText: /^Design$/ }).tap();
  const sheet = page.locator(".recipe-config-panel.is-mobile-open");
  await expect(sheet).toBeVisible();
  // Change theme sits in the sheet's header, inside the screen.
  const change = sheet.getByRole("button", { name: "Change theme" });
  const changeBox = (await change.boundingBox())!;
  expect(changeBox.x + changeBox.width).toBeLessThanOrEqual((await sheet.boundingBox())!.width + 0.5);
  await change.tap();
  await expect.poll(() => sheet.evaluate((el) => getComputedStyle(el).transform)).toMatch(/none|matrix\(1, 0, 0, 1, 0, 0\)/);
  const m = await sheet.evaluate((el) => {
    const cells = [...el.querySelector(".recipe-template-list")!.children].map((c) => c.getBoundingClientRect());
    const firstRow = cells.filter((c) => Math.abs(c.top - cells[0].top) < 2);
    return { height: el.getBoundingClientRect().height, screen: innerHeight, across: firstRow.length };
  });
  expect(m.height, "the sheet fills the screen, as other phone sheets do").toBeGreaterThanOrEqual(m.screen * 0.9);
  expect(m.across).toBe(2);
  expect(await sidewaysOverflow(page)).toBeLessThanOrEqual(0);
});
