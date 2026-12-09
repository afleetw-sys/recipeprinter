import type { APIRequestContext, Page } from "@playwright/test";
import { expect, test } from "./guarded";
import { firestoreRunning, savedProjectText, signIn } from "./account";
import { deckSettled, openRecipePage, selectedPage, startCookbook } from "./workspace";

/**
 * The reliability half of the December 2026 performance and reliability audit
 * (docs/perf-audit-2026-12/README.md): what happens to a cook's work when the
 * network or the browser misbehaves in ways the every-push suite doesn't
 * stage. Audit probes, not regression tests: opt-in (E2E_AUDIT=1), Chromium,
 * emulators only. Each asserts the one thing that must hold (no edit is lost)
 * and logs what the cook sees on the way, which is what the report records.
 */
test.skip(!process.env.E2E_AUDIT, "audit probe: E2E_AUDIT=1");
test.beforeEach(async ({ request }, testInfo) => {
  test.skip(!(await firestoreRunning(request)), "needs the Firestore emulator");
  test.skip(testInfo.project.name !== "chromium", "Chromium only");
});
test.describe.configure({ timeout: 180_000 });

const FIRESTORE = /127\.0\.0\.1:8180/;
const field = (page: Page, name: string) => selectedPage(page).getByRole("textbox", { name, exact: true });
const servingsIs = (n: string) => new RegExp(`"servings":\\s*\\{\\s*"(stringValue|integerValue)":\\s*"${n}"`);
const cookTimeIs = (v: string) => new RegExp(`"cookTime":\\s*\\{\\s*"stringValue":\\s*"${v}"`);
async function serverHas(request: APIRequestContext, book: { uid: string; projectId: string }, re: RegExp, timeout = 60_000) {
  await expect.poll(async () => re.test(await savedProjectText(request, book.uid, book.projectId)), { timeout }).toBe(true);
}
async function saveStatus(page: Page): Promise<string> {
  return page.evaluate(() => {
    const el = document.querySelector("[data-save-status], .recipe-save-status, [aria-label*='aved' i]");
    return (el?.getAttribute("data-save-status") ?? el?.getAttribute("aria-label") ?? el?.textContent ?? "").trim().slice(0, 80);
  });
}
const note = (label: string, value: unknown) => console.log(`AUDIT ${label}: ${JSON.stringify(value)}`);

test("an edit made while the connection is down is saved once it comes back", async ({ page, request }) => {
  const book = await startCookbook(page, request);
  await deckSettled(page);
  await openRecipePage(page);
  await page.route(FIRESTORE, (route) => route.abort());
  await field(page, "Servings").fill("6");
  await field(page, "Servings").press("Tab");
  await page.waitForTimeout(8_000);
  note("offline: status after 8 s", await saveStatus(page));
  note("offline: toasts", await page.locator("[role=status], [role=alert]").allInnerTexts());
  await page.unroute(FIRESTORE);
  const back = Date.now();
  await serverHas(request, book, servingsIs("6"));
  note("offline: saved this long after reconnecting (ms)", Date.now() - back);
  note("offline: status after", await saveStatus(page));
});

test("typing during a slow save keeps both edits", async ({ page, request }) => {
  const book = await startCookbook(page, request);
  await deckSettled(page);
  await openRecipePage(page);
  // Every Firestore request takes 4 s, like a weak phone signal.
  await page.route(FIRESTORE, async (route) => {
    await new Promise((r) => setTimeout(r, 4_000));
    await route.continue().catch(() => {});
  });
  await field(page, "Servings").fill("6");
  await field(page, "Servings").press("Tab");
  await page.waitForTimeout(2_000); // the autosave has started and is in flight
  await field(page, "Cook time").fill("40 min");
  await field(page, "Cook time").press("Tab");
  await page.waitForTimeout(1_000);
  await field(page, "Servings").fill("7");
  await field(page, "Servings").press("Tab");
  await page.unroute(FIRESTORE);
  await serverHas(request, book, servingsIs("7"));
  await serverHas(request, book, cookTimeIs("40 min"));
  await page.reload();
  await deckSettled(page);
  await openRecipePage(page);
  await expect(field(page, "Servings")).toHaveValue("7");
  note("slow save: status", await saveStatus(page));
});

test("two devices editing the same book at the same time: neither edit vanishes silently", async ({ page, request, browser }) => {
  const book = await startCookbook(page, request);
  await deckSettled(page);
  const laptop = await (await browser.newContext()).newPage();
  await signIn(laptop, book.email);
  await laptop.goto(`/print?project=${book.projectId}`);
  await deckSettled(laptop);

  await openRecipePage(page);
  await field(page, "Servings").fill("6");
  await field(page, "Servings").press("Tab");
  await serverHas(request, book, servingsIs("6"));

  // The laptop opened before that save and edits a different field.
  await openRecipePage(laptop);
  await field(laptop, "Cook time").fill("40 min");
  await field(laptop, "Cook time").press("Tab");
  const started = Date.now();
  let text = "";
  let kept = { servings6: false, cookTime40: false };
  while (Date.now() - started < 45_000) {
    text = await savedProjectText(request, book.uid, book.projectId);
    kept = { servings6: servingsIs("6").test(text), cookTime40: cookTimeIs("40 min").test(text) };
    if (kept.cookTime40) break;
    await laptop.waitForTimeout(1_000);
  }
  note("two devices: saved", { ...kept, afterMs: Date.now() - started });
  // A warning about the other device, not the settings panels (which are
  // dialogs too).
  const warning = laptop.getByText(/another (device|tab|window)|changed somewhere else|newer version|out of date|conflict/i);
  const warned = await warning.first().isVisible().catch(() => false);
  note("two devices: laptop warned", warned ? await warning.first().innerText() : false);
  note("two devices: laptop status", await saveStatus(laptop));
  await laptop.reload();
  await deckSettled(laptop);
  await openRecipePage(laptop);
  note("two devices: laptop after reload", { servings: await field(laptop, "Servings").inputValue(), cookTime: await field(laptop, "Cook time").inputValue() });
  // Either both edits are in, or the laptop was told rather than one edit
  // quietly disappearing.
  expect((kept.servings6 && kept.cookTime40) || warned).toBe(true);
});

test("an import interrupted by a reload doesn't leave a stuck page behind", async ({ page, request }) => {
  const book = await startCookbook(page, request);
  await deckSettled(page);
  // Hold the next parse so the import is mid-flight when the tab reloads.
  let held = false;
  await page.route(/\/api\/parse/, async (route) => {
    held = true;
    await new Promise((r) => setTimeout(r, 20_000));
    await route.continue().catch(() => {});
  });
  await page.getByRole("button", { name: /Add (more )?recipes?/ }).first().click();
  const linkField = page.getByPlaceholder("Paste a recipe link").filter({ visible: true }).first();
  await linkField.fill("https://www.wikipedia.org/recipes/second-recipe");
  await linkField.press("Enter");
  await expect.poll(() => held, { timeout: 15_000 }).toBe(true);
  await page.waitForTimeout(500);
  await page.unroute(/\/api\/parse/);
  await page.reload();
  await deckSettled(page);
  await page.waitForTimeout(25_000);
  const pending = await page.locator(".recipe-page-pending, [data-import-pending], [aria-busy=true]").count();
  const rail = await page.locator("[data-rail-recipe]").count();
  note("interrupted import: pending placeholders after reload", pending);
  note("interrupted import: recipes in rail", rail);
  note("interrupted import: visible text", (await page.locator("body").innerText()).match(/(Importing|Reading|parsing|couldn.t)[^\n]{0,80}/gi));
  expect(pending).toBe(0);
});

test("a book opened with no connection says so and recovers", async ({ page, request }) => {
  const book = await startCookbook(page, request);
  await deckSettled(page);
  await page.goto("/");
  await page.route(FIRESTORE, (route) => route.abort());
  await page.goto(`/print?project=${book.projectId}`);
  await page.waitForTimeout(20_000);
  note("open offline: page says", (await page.locator("body").innerText()).slice(0, 400));
  await page.unroute(FIRESTORE);
  const tryAgain = page.getByRole("button", { name: /try again|retry/i }).first();
  if (await tryAgain.isVisible().catch(() => false)) await tryAgain.click();
  else await page.reload();
  await deckSettled(page);
  await openRecipePage(page);
  note("open offline: recovered", true);
});
