import type { Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { firestoreRunning, savedProjectText, signIn } from "./account";
import { deckSettled, openRecipePage, openThemes, selectedPage, startCookbook } from "./workspace";

/**
 * "Newer version found" keeps both tabs' work when they changed different
 * things, without being asked (lib/book/conflictMerge.ts has the rule; this is
 * its path through the page: read the account's version, write the combined
 * book over it, show it in place). Production 2026-12-20: a cook importing into a refused tab
 * could only keep one tab's recipes. Two signed-in browsers, and the second test
 * a real reload with the device's own storage, so a browser test; emulators only.
 */
test.beforeEach(async ({ request }, testInfo) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator, which needs Java");
  test.skip(testInfo.project.name !== "chromium", "desktop flow, two browsers");
});
test.describe.configure({ timeout: 180_000 });

const field = (page: Page, name: string) => selectedPage(page).getByRole("textbox", { name, exact: true });
const servingsSix = /"servings":\s*\{\s*"(stringValue|integerValue)":\s*"6"/;

test("the refused tab keeps the other tab's recipe edit and this tab's theme", async ({ page, request, browser }) => {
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
  // Nothing clashes, so it combines the two with no press, prompt or reload.
  const asked: string[] = [];
  laptop.on("dialog", (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  await laptop.evaluate(() => Object.assign(window, { sameLoad: true }));
  await openThemes(laptop);
  await laptop.getByRole("button", { name: "Pantry", exact: true }).click();

  await expect.poll(async () => {
    const text = await savedProjectText(request, book.uid, book.projectId);
    return servingsSix.test(text) && text.includes('"pantry"');
  }, { timeout: 60_000 }).toBe(true);
  expect(asked).toEqual([]);
  expect(await laptop.evaluate(() => "sameLoad" in window)).toBe(true);
  await openRecipePage(laptop);
  await expect(field(laptop, "Servings")).toHaveValue("6");
  await openThemes(laptop);
  await expect(laptop.getByRole("button", { name: "Pantry", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(laptop.getByRole("button", { name: /newer version/i })).toHaveCount(0);
});

test("a conflict still waiting when the page reloads keeps both sides too", async ({ page, request, browser }) => {
  const book = await startCookbook(page, request);
  await deckSettled(page);
  const laptop = await (await browser.newContext()).newPage();
  await signIn(laptop, book.email);
  await laptop.goto(`/print?project=${book.projectId}`);
  await deckSettled(laptop);

  await openRecipePage(page);
  await field(page, "Servings").fill("6");
  await field(page, "Servings").press("Tab");
  await expect.poll(async () => servingsSix.test(await savedProjectText(request, book.uid, book.projectId)), { timeout: 60_000 }).toBe(true);

  // A field in use holds the combine back, so the refusal outlives this page.
  const asked: string[] = [];
  laptop.on("dialog", (dialog) => {
    asked.push(dialog.message());
    void dialog.dismiss();
  });
  await openThemes(laptop);
  await laptop.evaluate(() => {
    const input = document.body.appendChild(document.createElement("input"));
    const hold = () => input.focus();
    hold();
    input.addEventListener("blur", () => setTimeout(hold, 0));
  });
  await laptop.getByRole("button", { name: "Pantry", exact: true }).click();
  await expect(laptop.getByText(/newer version/i).first()).toBeVisible({ timeout: 45_000 });
  expect(await savedProjectText(request, book.uid, book.projectId)).not.toContain('"pantry"');

  await laptop.reload();
  await expect.poll(async () => {
    const text = await savedProjectText(request, book.uid, book.projectId);
    return servingsSix.test(text) && text.includes('"pantry"');
  }, { timeout: 60_000 }).toBe(true);
  expect(asked).toEqual([]);
  await expect(laptop.getByRole("button", { name: /newer version/i })).toHaveCount(0);
});
