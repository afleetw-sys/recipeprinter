import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import base from "../../playwright.config";

/**
 * Before/after measurements of the app's responsive sizing, on real device
 * profiles (touch, device size, WebKit for Apple devices). Tooling, not part of
 * the test suite: it records, it doesn't assert.
 *
 *   CI=1 RESPONSIVE_LABEL=before npx playwright test --config tools/responsive/playwright.config.ts
 *   node tools/responsive/compare.mjs before after
 *
 * It reuses the e2e servers (Firebase emulators under a demo project, the
 * CookPilot stub, a dev server on its own port), so it never reaches a real
 * account, a real parser or analytics. Decks arrive by hand-off link, never by
 * importing. CI=1 serves a production build, which is what ships and doesn't
 * reload mid-run the way the dev server can. Output goes to tools/responsive/out/<label>/, which git ignores.
 */
const ipad13 = {
  viewport: { width: 1024, height: 1366 },
  screen: { width: 1024, height: 1366 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  defaultBrowserType: "webkit" as const,
  userAgent: devices["iPad Pro 11"].userAgent,
};

export default defineConfig({
  ...base,
  testDir: ".",
  testMatch: /(baseline|plans|print)\.spec\.ts$/,
  outputDir: "out/.playwright",
  timeout: 480_000,
  fullyParallel: false,
  workers: 2,
  retries: 0,
  globalTimeout: 0,
  forbidOnly: false,
  reporter: "list",
  // The e2e servers' commands are written for the repository root, and
  // Playwright runs a web server from the config's own folder by default.
  webServer: (Array.isArray(base.webServer) ? base.webServer : [base.webServer!]).map((server) => ({
    ...server,
    cwd: join(__dirname, "..", ".."),
    // A production build, twice per print check: on a busy machine it ran
    // past the e2e config's 5 minutes (one compile step alone took 13), and
    // the run failed before measuring anything.
    timeout: Math.max(server.timeout ?? 0, 1_800_000),
    // The app server gets Studio as production has it (live since
    // 2026-12-12T05:00Z), so upgrade and buy steps show what customers see.
    // RESPONSIVE_STUDIO=0 for the pre-Studio paths.
    ...(server.env?.NEXT_PUBLIC_FIREBASE_EMULATORS && process.env.RESPONSIVE_STUDIO !== "0"
      ? { env: { ...server.env, NEXT_PUBLIC_STUDIO_LIVE: "true", NEXT_PUBLIC_STUDIO_LAUNCHED_AT: "2026-12-12T05:00:00Z" } }
      : {}),
  })),
  projects: [
    { name: "iphone-se", use: { ...devices["iPhone SE (3rd gen)"] } },
    { name: "iphone-15", use: { ...devices["iPhone 15"] } },
    { name: "iphone-max", use: { ...devices["iPhone 15 Pro Max"] } },
    { name: "pixel-7", use: { ...devices["Pixel 7"] } },
    { name: "ipad-11", use: { ...devices["iPad Pro 11"] } },
    { name: "ipad-13", use: ipad13 },
    { name: "desktop-1024", use: { ...devices["Desktop Chrome"], viewport: { width: 1024, height: 768 } } },
    { name: "desktop-1440", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } },
  ],
});
