import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { firestoreRunning, savedProjectText, signIn } from "./account";
import { deckSettled, openRecipePage, selectedPage, startCookbook } from "./workspace";

/**
 * An edit the account refused because another device saved first survives a
 * reload, still waiting on the cook's answer.
 *
 * The laptop's save meets "Newer version found" and holds its edit until the
 * cook picks a version. Reloading before answering opened the account's copy
 * and the laptop's edit was gone (docs/perf-audit-2026-12/RELIABILITY.md).
 * Answering it still works afterwards. Reloads and two signed-in browsers, so a browser test; emulators only.
 */
test.beforeEach(async ({ request }, testInfo) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator, which needs Java");
  test.skip(testInfo.project.name !== "chromium", "desktop flow, two browsers");
});
test.describe.configure({ timeout: 180_000 });

const field = (page: Page, name: string) => selectedPage(page).getByRole("textbox", { name, exact: true });
const conflictShown = (page: Page) => page.getByText(/newer version/i).first();

test("a refused edit is still there, and still asked about, after a reload", async ({ page, request, browser }) => {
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
  await expect.poll(async () => /"servings":\s*\{\s*"(stringValue|integerValue)":\s*"6"/.test(await savedProjectText(request, book.uid, book.projectId)), { timeout: 60_000 }).toBe(true);

  // The laptop, opened before that save, edits another field and is refused.
  await openRecipePage(laptop);
  await field(laptop, "Cook time").fill("40 min");
  await field(laptop, "Cook time").press("Tab");
  await expect(conflictShown(laptop)).toBeVisible({ timeout: 45_000 });

  await laptop.reload();
  await deckSettled(laptop);
  await openRecipePage(laptop);
  await expect(field(laptop, "Cook time")).toHaveValue("40 min");
  await expect(conflictShown(laptop)).toBeVisible({ timeout: 45_000 });
  // And nothing was written over the phone's save meanwhile.
  expect(await savedProjectText(request, book.uid, book.projectId)).not.toMatch(/40 min/);

  // Answering "load that version" opens the phone's, not the refused edit again.
  laptop.once("dialog", (dialog) => void dialog.accept());
  await laptop.getByRole("button", { name: /newer version/i }).first().click();
  await laptop.waitForURL(/project=/);
  await deckSettled(laptop);
  await openRecipePage(laptop);
  await expect(field(laptop, "Servings")).toHaveValue("6");
  await expect(field(laptop, "Cook time")).not.toHaveValue("40 min");
});
