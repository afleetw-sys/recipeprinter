import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { firestoreRunning, grantCookbookUnlock, grantPro, grantStudio, returningUser, signIn } from "./account";
import { LINK, startCookbook } from "./workspace";

/**
 * Release E part 3 (roadmap row 68): the print page's wiring of access, pinned
 * before the page's order changes. The rules themselves are unit-tested
 * (lib/access/accessContract.test.ts, features/upgrade/studioGate.test.ts);
 * this checks the page hands the gate and the branding the account's real
 * access, read from the webhook's mirror as a subscriber's page does whenever
 * RevenueCat is unreachable (see e2e/account.ts).
 */

test.beforeEach(async ({ request }) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator, which needs Java");
});

const studioOffer = (page: Page) => page.getByRole("dialog").filter({ has: page.locator("#pro-upgrade-title") });
const newChapterTitle = (page: Page) => page.locator(".recipe-page-canvas textarea.recipe-card__divider-title");

/** The book's chapters tool, from the desktop rail's add menu. */
async function addChapter(page: Page) {
  await page.getByRole("button", { name: "More add options" }).click();
  await page.getByRole("menuitem", { name: "Add chapter" }).click();
}

test.describe("the Studio gate follows the page's access", () => {
  test.skip(({ isMobile }) => Boolean(isMobile), "the rail's add menu is the desktop way in");

  test("a free account's new book offers Studio for a chapter, and makes none", async ({ page, request }) => {
    await startCookbook(page, request);

    await addChapter(page);

    await expect(studioOffer(page)).toBeVisible();
    await expect(newChapterTitle(page)).toHaveCount(0);
  });

  test("a Studio member's new book makes the chapter", async ({ page, request }) => {
    const account = await returningUser(request);
    await grantStudio(request, account.uid);
    await signIn(page, account.email);
    await startCookbook(page, request, account);

    await addChapter(page);

    await expect(newChapterTitle(page)).toBeFocused();
    await expect(studioOffer(page)).toHaveCount(0);
  });

  test("a bought book makes the chapter for a free account", async ({ page, request }) => {
    const { uid, projectId } = await startCookbook(page, request);
    await grantCookbookUnlock(request, uid, projectId);
    await page.reload();

    await addChapter(page);

    await expect(newChapterTitle(page)).toBeFocused();
    await expect(studioOffer(page)).toHaveCount(0);
  });
});

test.describe("the branding follows the page's access", () => {
  // The page's root carries this class when the account's plan prints without
  // the RecipePrinter footer (`no_branding`).
  const brandless = (page: Page) => page.locator(".recipe-print-page--pro");

  async function printOneRecipe(page: Page) {
    const field = page.getByPlaceholder("Paste a recipe link");
    await field.fill(LINK);
    await field.press("Enter");
    await expect(page).toHaveURL(/\/print$/);
  }

  test("a free account's cards carry the branding", async ({ page, request }) => {
    const { email } = await returningUser(request);
    await signIn(page, email);
    await printOneRecipe(page);

    await expect(page.locator(".rp-print-frame").first()).toBeVisible();
    await expect(brandless(page)).toHaveCount(0);
  });

  test("a Pro account's cards don't", async ({ page, request }) => {
    const { email, uid } = await returningUser(request);
    await grantPro(request, uid);
    await signIn(page, email);
    await printOneRecipe(page);

    await expect(brandless(page)).toHaveCount(1);
  });
});
