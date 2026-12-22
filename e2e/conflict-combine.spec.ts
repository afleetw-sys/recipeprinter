import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { firestoreRunning, savedProjectText, signIn } from "./account";
import { deckSettled, openRecipePage, selectedPage, showBookSettings, startCookbook } from "./workspace";

/**
 * "Newer version found" keeps both tabs' work when they changed different
 * things (lib/book/conflictMerge.ts has the rule; this is the answer's path
 * through the page: read the account's version, write the combined book over
 * it, open it). Production 2026-12-20: a cook importing into a refused tab
 * could only keep one tab's recipes. Two signed-in browsers and a reload, so a
 * browser test; emulators only.
 */
test.beforeEach(async ({ request }, testInfo) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator, which needs Java");
  test.skip(testInfo.project.name !== "chromium", "desktop flow, two browsers");
});
test.describe.configure({ timeout: 180_000 });

const field = (page: Page, name: string) => selectedPage(page).getByRole("textbox", { name, exact: true });
const servingsSix = /"servings":\s*\{\s*"(stringValue|integerValue)":\s*"6"/;

test("answering keeps the other tab's recipe edit and this tab's theme", async ({ page, request, browser }) => {
  const book = await startCookbook(page, request);
  await deckSettled(page);
  const laptop = await (await browser.newContext()).newPage();
  await signIn(laptop, book.email);
  await laptop.goto(`/print?project=${book.projectId}`);
  await deckSettled(laptop);

  // The phone saves first.
  await openRecipePage(page);
  await field(page, "Servings").fill("6");
  await field(page, "Servings").press("Tab");
  await expect.poll(async () => servingsSix.test(await savedProjectText(request, book.uid, book.projectId)), { timeout: 60_000 }).toBe(true);

  // The laptop, opened before that save, changes the theme and is refused.
  await showBookSettings(laptop);
  await laptop.getByRole("button", { name: "Pantry", exact: true }).click();
  const conflict = laptop.getByRole("button", { name: /newer version/i }).first();
  await expect(conflict).toBeVisible({ timeout: 45_000 });

  // Nothing clashes, so answering asks nothing.
  const asked: string[] = [];
  laptop.on("dialog", (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  await conflict.click();
  await laptop.waitForURL(/project=/);
  await deckSettled(laptop);

  await expect.poll(async () => {
    const text = await savedProjectText(request, book.uid, book.projectId);
    return servingsSix.test(text) && text.includes('"pantry"');
  }, { timeout: 60_000 }).toBe(true);
  expect(asked).toEqual([]);
  await openRecipePage(laptop);
  await expect(field(laptop, "Servings")).toHaveValue("6");
  await showBookSettings(laptop);
  await expect(laptop.getByRole("button", { name: "Pantry", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(laptop.getByRole("button", { name: /newer version/i })).toHaveCount(0);
});
