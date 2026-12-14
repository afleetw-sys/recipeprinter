import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { returningUser, signIn } from "./account";

/**
 * "You're on Pro" stays on screen however short the window is: a phone on its
 * side, or a page zoomed in to read it. It was the one sheet dialog with no
 * height limit, so when it was taller than the window its title and close
 * button sat above the top edge, out of reach (the backdrop is fixed, so the
 * page can't scroll to them). Now it scrolls inside, like every other sheet.
 *
 * Opened the way a customer gets it after redeeming a gift: the gift callable
 * is answered here, since redeeming for real needs a bought gift in CookPilot.
 */

const CODE = "ABCD2345";

async function answerGiftCalls(page: Page, entitlement: "pro" | "studio") {
  await page.route("**/recipePrinterGift", async (route) => {
    const cors = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "POST, OPTIONS" };
    if (route.request().method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
    const { op } = route.request().postDataJSON().data as { op: string };
    const result =
      op === "peek"
        ? { ok: true, gift: { kind: "pro_year", fromName: "Sam", message: null, redeemable: true } }
        : op === "redeem"
          ? { ok: true, kind: "pro_year", fulfillment: "promo", endsAtMs: null, entitlement }
          : { ok: true, credits: 0, gifts: [] };
    return route.fulfill({ status: 200, headers: cors, contentType: "application/json", body: JSON.stringify({ result }) });
  });
}

for (const entitlement of ["pro", "studio"] as const) {
  test(`the ${entitlement} welcome fits a short window, as a phone sheet and as a centred card`, async ({ page, request }) => {
    test.setTimeout(90_000);
    await answerGiftCalls(page, entitlement);
    const { email } = await returningUser(request);
    await signIn(page, email);
    await page.goto(`/redeem/${CODE}`);
    await page.getByRole("button", { name: "Redeem gift" }).click();
    const dialog = page.getByRole("dialog", { name: entitlement === "pro" ? "You're on Pro" : "You're on Studio" });
    await expect(dialog).toBeVisible();

    // Below 640px it's a sheet on the bottom edge; from 640px a centred card.
    // 160px tall is shorter than the dialog at either width.
    for (const size of [{ width: 375, height: 160 }, { width: 800, height: 160 }]) {
      await page.setViewportSize(size);
      await page.waitForTimeout(300);
      // The role is on the full-window backdrop; the panel is its child.
      const box = (await dialog.locator("> div").first().boundingBox())!;
      const where = `at ${size.width}x${size.height}`;
      expect(box.y, `top of the dialog ${where}`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `bottom of the dialog ${where}`).toBeLessThanOrEqual(size.height + 0.5);
      // Everything in it can be reached: the close button now, the main
      // button by scrolling the dialog itself.
      await expect(dialog.getByRole("button", { name: "Close" })).toBeInViewport();
      const start = dialog.getByRole("button", { name: "Start adding recipes" });
      await start.scrollIntoViewIfNeeded();
      await expect(start).toBeInViewport();
    }
  });
}
