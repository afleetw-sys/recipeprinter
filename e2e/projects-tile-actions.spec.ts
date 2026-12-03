import type { APIRequestContext } from "@playwright/test";
import { expect, test } from "./guarded";
import { PASSWORD, firestoreRunning, returningUser, signedIn } from "./account";
import { untilHydrated } from "./hydrated";

/**
 * The rename and delete buttons on a /projects tile are the page's smallest
 * controls, never bigger than its own "New cookbook" button. They stood 40px
 * square under 15px tile text (2026-12-03), a third taller than every button
 * around them. Real rendered size, so a browser test: both tile kinds, at a
 * computer's width and a phone's.
 */

test.beforeEach(async ({ request }) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator, which needs Java");
});

const FIRESTORE = "http://127.0.0.1:8180/v1/projects/demo-recipeprinter/databases/(default)/documents";

/** A saved project's listed document, as the workspace's save writes it (contentVersion 2). */
async function seedProject(request: APIRequestContext, uid: string, id: string, kind: "cookbook" | "printProject", title: string) {
  const now = Date.now();
  const response = await request.patch(`${FIRESTORE}/products/recipePrinter/users/${uid}/printProjects/${id}`, {
    headers: { Authorization: "Bearer owner" },
    data: {
      fields: {
        id: { stringValue: id },
        kind: { stringValue: kind },
        ownerUid: { stringValue: uid },
        title: { stringValue: title },
        createdAt: { integerValue: String(now) },
        updatedAt: { integerValue: String(now) },
        recipeCount: { integerValue: "3" },
        coverThumbs: { arrayValue: { values: [] } },
        sections: { arrayValue: { values: [] } },
        contentVersion: { integerValue: "2" },
      },
    },
  });
  expect(response.ok()).toBe(true);
}

test("a tile's rename and delete are no bigger than the page's own buttons", async ({ page, request }) => {
  const { email, uid } = await returningUser(request);
  await seedProject(request, uid, "tile-book", "cookbook", "Grandma's Sunday dinners");
  await seedProject(request, uid, "tile-cards", "printProject", "Weeknight soups");
  // Signed in on /projects itself: signing in on the homepage and then
  // leaving it raced the homepage's own refresh in WebKit.
  await page.goto("/projects");
  const account = page.getByRole("button", { name: "Open account or sign in" });
  await untilHydrated(account);
  await account.click();
  await page.getByRole("button", { name: "Continue with email" }).click();
  const field = page.locator('input[type="email"]').first();
  await field.fill(email);
  await field.press("Enter");
  // The signed-out page has a Sign in button of its own, so the form's is
  // found inside the dialog.
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Use my password instead" }).click();
  await dialog.locator('input[type="password"]').fill(PASSWORD);
  await dialog.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(signedIn(page)).toBeVisible();

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [title, newButton] of [
      ["Grandma's Sunday dinners", "New cookbook"],
      ["Weeknight soups", "New recipe cards"],
    ] as const) {
      const rename = page.getByRole("button", { name: `Rename ${title}` });
      const remove = page.getByRole("button", { name: `Delete ${title}` });
      await expect(rename).toBeVisible();
      const reference = (await page.getByRole("button", { name: newButton }).boundingBox())!.height;
      for (const [name, button] of [["rename", rename], ["delete", remove]] as const) {
        const box = (await button.boundingBox())!;
        expect(box.height, `${title} ${name} at ${width}px, against ${newButton} (${reference}px)`).toBeLessThanOrEqual(reference);
        expect(box.width, `${title} ${name} at ${width}px is square`).toBeLessThanOrEqual(reference);
      }
    }
  }
});
