import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import {
  firestoreRunning,
  grantCookbookUnlock,
  savedProjectIds,
} from "./account";
import { closeCookbookWalkthrough, startCookbook } from "./workspace";

/**
 * The paid cookbook, for a signed-in cook: it is kept without asking, it can't
 * be exported until it's paid for, and once the webhook's unlock is on the
 * account it exports. Checkout itself is RevenueCat's page and can't run here
 * (see e2e/account.ts); these cover everything either side of it.
 */

test.beforeEach(async ({ request }) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator, which needs Java");
});

// Download, on a desktop and a phone alike. Until the book is paid for it
// carries Studio's badge, whose tooltip is part of its name.
const printButton = (page: Page) =>
  page.getByRole("button", { name: /^Download\b/ }).filter({ visible: true });
const studioOffer = (page: Page) => page.getByRole("dialog").filter({ has: page.locator("#pro-upgrade-title") });
const printDialog = (page: Page) => page.getByRole("heading", { name: "Print your cookbook" });

test("a signed-in cook's new cookbook is saved to their account without pressing Save", async ({ page, request }) => {
  const { uid } = await startCookbook(page, request);

  expect(await savedProjectIds(request, uid)).toHaveLength(1);
});

test("a cookbook that hasn't been paid for can't be exported for free", async ({ page, request }) => {
  await startCookbook(page, request);

  await printButton(page).click();

  // A book started since Studio launched is downloaded with Studio: pressing
  // it offers Studio and stops there instead of exporting.
  await expect(studioOffer(page)).toBeVisible();
  await expect(printDialog(page)).toHaveCount(0);
});

test("a cookbook the account has paid for exports", async ({ page, request }) => {
  const { uid, projectId } = await startCookbook(page, request);
  await grantCookbookUnlock(request, uid, projectId);

  await page.reload();

  await expect(printButton(page)).toHaveText("Download");
  await printButton(page).click();
  await expect(printDialog(page)).toBeVisible();
});

/* A brand-new book has no recipes yet, and Buy & download span forever on it
   (2026-11-08): it waited for every recipe to be measured, and with none
   there was nothing to wait for, so it never got as far as sign-in or
   checkout. Buying comes first; recipes can be added after. Since Studio,
   what Download sells on a new book is Studio, signed out or in. */
test("an empty cookbook's Download offers Studio before it has any recipes", async ({ page }) => {
  await page.goto("/");
  const tab = page.getByRole("tab", { name: /cookbook/i });
  await expect(async () => {
    await tab.click();
    await expect(tab).toHaveAttribute("aria-selected", "true", { timeout: 1_000 });
  }).toPass();
  await page.getByRole("button", { name: /Start a cookbook/ }).first().click();
  await expect(page).toHaveURL(/\/print$/);
  // Every new book opens with its welcome, the Cookbook tab's included.
  await closeCookbookWalkthrough(page);

  await printButton(page).click();
  await expect(studioOffer(page)).toBeVisible({ timeout: 10_000 });
  await expect(printDialog(page)).toHaveCount(0);
});
