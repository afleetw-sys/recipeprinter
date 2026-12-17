import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

/**
 * Browser tests: the app driven the way a person (or the PDF renderer) drives
 * it, in a real Chromium. Run with `npm run test:e2e`.
 *
 * Always against localhost, never a deployed site. Analytics only starts on the
 * production hostnames (lib/appEnvironment.ts), so nothing here can reach
 * PostHog.
 *
 * CI serves a production build, so the test sees what ships; locally it uses
 * the dev server so a run starts in seconds. Its own port and build directory,
 * so it never collides with a dev server already running on :3000.
 */
const PORT = 3210;
const STUB_PORT = 3211;
const ci = Boolean(process.env.CI);
const PARSER_SECRET = "e2e-parser-secret";

/**
 * Local Firebase emulators (firebase.e2e.json), under a `demo-` project id:
 * Firebase guarantees a demo project never reaches a real one. Firestore and
 * Storage run on the JVM, so without Java (a laptop may not have it) only Auth
 * starts; CI installs Java and gets all three.
 */
const EMULATOR_PROJECT = "demo-recipeprinter";
function hasJava(): boolean {
  try {
    execSync("java -version", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}
const emulators = hasJava() ? "auth,firestore,storage" : "auth";

/** The app's Firebase config for tests: fake keys, the demo project, and the
    flag that points every Firebase client at the emulators above. */
const firebaseTestEnv = {
  NEXT_PUBLIC_FIREBASE_EMULATORS: "1",
  NEXT_PUBLIC_FIREBASE_API_KEY: "e2e-fake-api-key",
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "127.0.0.1",
  NEXT_PUBLIC_FIREBASE_PROJECT_ID: EMULATOR_PROJECT,
  NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${EMULATOR_PROJECT}.appspot.com`,
  NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
  NEXT_PUBLIC_FIREBASE_APP_ID: "1:000000000000:web:e2e",
};

/**
 * Every setting in `.env.local` blanked. That file holds the REAL Firebase
 * project, RevenueCat key, CookPilot parser (which bills a scraper) and PDF
 * renderer; Next never overrides a variable that is already defined, so an
 * empty one here keeps each of them out of the test server. Tests add back
 * only the local stand-ins they need, below.
 */
function blankedLocalEnv(): Record<string, string> {
  if (!existsSync(".env.local")) return {};
  const names = readFileSync(".env.local", "utf8").match(/^[A-Z0-9_]+(?==)/gm) ?? [];
  return Object.fromEntries(names.map((name) => [name, ""]));
}

export default defineConfig({
  testDir: "e2e",
  timeout: 60_000,
  expect: { timeout: 30_000 },
  fullyParallel: true,
  forbidOnly: ci,
  // One retry in CI. A test that only passes on its retry is reported as
  // "flaky" rather than failing the run, so a slow runner can't turn it red,
  // and the flake is still named in the output to be fixed. Never locally,
  // where a retry would hide a failure you are looking at.
  retries: ci ? 1 : 0,
  // A CI run ends itself before the job's 20-minute limit (.github/workflows/
  // ci.yml) does. Cancelled by the job, it wrote no report and the "upload on
  // failure" step never ran, so a shard that hung left nothing but a list of
  // timeouts to read. Ended here, it fails, writes its report with every
  // trace, and the upload runs. A shard normally takes under 4 minutes.
  globalTimeout: ci ? 15 * 60_000 : 0,
  reporter: ci ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    trace: "retain-on-failure",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, testIgnore: /(layout-harness|touch-targets)\.spec/ },
    // Safari, desktop and phone: the engine behind most of the bugs that
    // reached customers (print sizing, one print per tab, iOS editing). The
    // export page is left to Chromium, the only browser that ever opens it:
    // the PDF renderer.
    //
    // Nor does desktop Safari repeat what the engine can't change, which was a
    // quarter of the run: saving and reopening (work-survives cuts the network
    // itself, so it behaves the same in every browser), Pro and cookbook
    // unlocks, link import, the organizer, email sign-in, and the raw-HTML tag
    // check, which opens no browser at all. Each still runs in Chromium, and
    // cookbook and sign-in run on the iPhone too, so WebKit still sees them.
    // A spec about how a page looks or prints stays on both.
    {
      name: "webkit",
      use: { ...devices["Desktop Safari"] },
      testIgnore: [
        /export\.spec/,
        /layout-harness\.spec/,
        /touch-targets\.spec/,
        /\/(work-survives|pro|cookbook|import|organize|signin|google-tag-in-html)\.spec\.ts$/,
      ],
    },
    // The phone runs only what a phone changes: its own layout (bottom bar,
    // toolbar, welcome), its sign-in (a redirect), Safari's print sheet, and
    // the flows that had phone-only bugs. Everything else is the same WebKit
    // as desktop Safari above, and re-running it here was a fifth of the run.
    // A new spec about phones goes in this list.
    {
      name: "iphone",
      use: { ...devices["iPhone 15"] },
      testMatch:
        /\/(responsive-contracts|mobile-bar|phone-top-bar|page-toolbar|cookbook-welcome|cookbook|signin|print-button|quiet-print|paste-before-load|try-another-way|print-sizing|touch-targets)\.spec\.ts$/,
    },
    // Firefox, for printing only: it is the one other engine a cook prints
    // from (Edge, Brave, Arc are Chromium; every iPhone browser is WebKit),
    // and it has print bugs of its own (Christmas printed blank).
    { name: "firefox", use: { ...devices["Desktop Firefox"] }, testMatch: /print-sizing\.spec/ },
    // The full layout sweep (e2e/layout-harness.spec.ts): minutes long, so
    // only when asked for (`npm run test:layout`, the Layout workflow), never
    // as part of the every-push run.
    ...(process.env.E2E_LAYOUT ? [{ name: "layout", use: { ...devices["Desktop Chrome"] }, testMatch: /layout-harness\.spec/ }] : []),
  ],
  webServer: [
    {
      command:
        `npx -y firebase-tools@14.27.0 emulators:start --config firebase.e2e.json ` +
        `--only ${emulators} --project ${EMULATOR_PROJECT}`,
      url: "http://127.0.0.1:9199",
      reuseExistingServer: false,
      timeout: 180_000,
      // Ctrl-C, which the emulators answer by shutting down. The default kill
      // stopped npx and left the Java emulators running, so the next local run
      // found port 8180 taken and refused to start.
      gracefulShutdown: { signal: "SIGINT", timeout: 10_000 },
    },
    {
      command: `node e2e/stubs/cookpilot.mjs`,
      url: `http://127.0.0.1:${STUB_PORT}/health`,
      env: { COOKPILOT_STUB_PORT: String(STUB_PORT), RECIPEPRINTER_PARSER_SECRET: PARSER_SECRET },
      // Never reused: only this process may answer as "CookPilot".
      reuseExistingServer: false,
    },
    {
      command: ci
        ? `NEXT_DIST_DIR=.next-e2e npx next build && NEXT_DIST_DIR=.next-e2e npx next start -p ${PORT}`
        : `NEXT_DIST_DIR=.next-e2e npx next dev -p ${PORT}`,
      url: `http://127.0.0.1:${PORT}`,
      env: {
        ...blankedLocalEnv(),
        ...firebaseTestEnv,
        COOKPILOT_RECIPE_PARSER_URL: `http://127.0.0.1:${STUB_PORT}/parse-url`,
        COOKPILOT_SUPPLIED_HTML_PARSER_URL: `http://127.0.0.1:${STUB_PORT}/parse-html`,
        RECIPEPRINTER_PARSER_SECRET: PARSER_SECRET,
        // Lets this build serve /print/harness, which 404s in production.
        LAYOUT_HARNESS: "1",
        // See next.config.mjs: Next's resizer hangs an image for good after
        // one browser drops it, and every page showing it then never loads.
        E2E_UNOPTIMIZED_IMAGES: "1",
      },
      // Never reused: a server started some other way would carry the real
      // settings from .env.local, and an import test would bill the real parser.
      reuseExistingServer: false,
      timeout: 300_000,
    },
  ],
});
