import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { test } from "@playwright/test";
import { returningUser, signIn } from "../../e2e/account";
import { handoff } from "./fixture";

/**
 * Screenshots of the signed-in cookbook buy step (the plan cards), for
 * before/after review: `RESPONSIVE_LABEL=before|after`, iphone-se and
 * desktop-1024 projects (the second at 670px, a narrow window).
 */
const OUT = join(__dirname, "out", process.env.RESPONSIVE_LABEL ?? "current", "plans");

test("plan cards", async ({ page, request }, info) => {
  test.setTimeout(180_000);
  if (info.project.name === "desktop-1024") await page.setViewportSize({ width: 670, height: 900 });
  const { email } = await returningUser(request);
  await signIn(page, email);
  await page.goto("/", { waitUntil: "domcontentloaded" });
  await page.goto(handoff(true), { waitUntil: "domcontentloaded" });
  await page.locator(".recipe-card").filter({ visible: true }).first().waitFor({ timeout: 60_000 });
  await page.getByRole("button", { name: /^(Buy & download|Download)/ }).filter({ visible: true }).first().click({ timeout: 60_000 });
  const cards = page.locator(".plan-choice__card").first();
  await cards.waitFor({ timeout: 20_000 });
  await page.waitForTimeout(600);
  mkdirSync(OUT, { recursive: true });
  await page.screenshot({ path: join(OUT, `${info.project.name}.png`) });
});
