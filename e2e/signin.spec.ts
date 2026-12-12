import { expect, test } from "./guarded";
import { PASSWORD, enterEmail, enterPassword, returningUser, signedIn } from "./account";
import { untilHydrated } from "./hydrated";

/**
 * Email sign-in, end to end in the browser: the real sign-in dialog, the real
 * Firebase Auth SDK, against the Auth emulator. CookPilot's emailed-code
 * callables are the local stand-in (stubs/emailCode.mjs), which reads the
 * account from the emulator, so a password account is offered "Use my
 * password instead". Google and Apple redirect sign-in need real providers and
 * are not covered here.
 */

test("a returning user signs in with their password", async ({ page, request }) => {
  const { email } = await returningUser(request);
  await enterEmail(page, email);
  await expect(page.getByText(`Enter the 6-digit code we sent to ${email}`)).toBeVisible();

  await enterPassword(page, PASSWORD);

  await expect(signedIn(page)).toBeVisible();
  await expect(page.getByText("Create an account or sign in")).toHaveCount(0);
});

test("the sign-in survives a reload", async ({ page, request }) => {
  const { email } = await returningUser(request);
  await enterEmail(page, email);
  await enterPassword(page, PASSWORD);
  await expect(signedIn(page)).toBeVisible();

  await page.reload();

  await expect(signedIn(page)).toBeVisible();
});

test("a wrong password is refused with a message that doesn't blame anyone", async ({ page, request }) => {
  const { email } = await returningUser(request);
  await enterEmail(page, email);
  await enterPassword(page, "not-the-password");

  // Not the only role="alert" on the page (Next's route announcer is one too).
  await expect(
    page.getByRole("alert").filter({ hasText: /That email or password didn.t match an account\./ }),
  ).toBeVisible();
  // Still signed out. (The page behind the open dialog is hidden from queries,
  // so "no account menu" is the check, not "a sign-in button".)
  await expect(signedIn(page)).toHaveCount(0);
});

/**
 * A sign-in for Pro comes back on its code step after the cook leaves to fetch
 * the code, even when they come back to a new tab.
 *
 * Recording 01a261b4 (2026-12-10, Android Chrome): she chose Pro on a landing
 * page, entered her email, left for her mail app, and came back four minutes
 * later to the page loaded afresh. No code step and no plan: both lived in
 * session storage, which a new tab does not have, and the upgrade dialog only
 * mounted when asked for. She chose the plan, typed her email and waited for
 * a code all over again.
 */
test("a Pro sign-in comes back on its code step in a new tab", async ({ page, context }) => {
  const email = `new-${crypto.randomUUID()}@example.test`;
  await page.goto("/print-recipe-from-website");
  const upgrade = page.getByRole("button", { name: /Upgrade to Pro|Claim offer/ }).first();
  await untilHydrated(upgrade);
  await upgrade.click();
  await page.getByRole("dialog").filter({ has: page.locator("#pro-upgrade-title") }).getByRole("button", { name: "Get Pro" }).click();
  const field = page.locator('input[type="email"]').first();
  await field.fill(email);
  await field.press("Enter");
  await expect(page.locator(".code-field__input").first()).toBeVisible();

  // Back from the mail app to a fresh tab.
  const back = await context.newPage();
  await back.goto("/print-recipe-from-website");

  await expect(back.locator(".code-field__input").first()).toBeVisible({ timeout: 15_000 });
  await expect(back.getByText(email)).toBeVisible();
  // The Pro dialog's sign-in, so checkout follows it, not the header's plain one.
  await expect(back.getByRole("button", { name: "Back to plans" })).toBeVisible();
});
