import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  ENVIRONMENTS,
  PRODUCTION_REVENUECAT_KEY_FINGERPRINTS,
  appEnvironmentFrom,
  assertEnvironment,
  backendOwner,
  checkEnvironment,
  firebaseProjectProblems,
  type AppEnvironment,
  type EnvironmentConfig,
} from "./environmentGuard.mjs";

// Regression tests for the environment guard (Amelia asked for these explicitly, 2026-12-07:
// accidental production access is the one thing the test policy's "features get no tests" rule
// must not cover). Each test sweeps the whole rule rather than one case.

const fingerprint = (v: string) => createHash("sha256").update(v).digest("hex").slice(0, 16);

const PROD = ENVIRONMENTS.production.firebaseProject;
const STAGING = ENVIRONMENTS.staging.firebaseProject;
const ENVS: AppEnvironment[] = ["development", "staging", "production"];

// A production-project key, found by its fingerprint: we don't have the real string, so make one
// whose fingerprint is registered by temporarily trusting the fingerprint function.
const PROD_PROJECT_SANDBOX_KEY = "rcb_sb_production_project_key";
const fingerprintWithProdKey = (v: string) =>
  v === PROD_PROJECT_SANDBOX_KEY ? PRODUCTION_REVENUECAT_KEY_FINGERPRINTS[0] : fingerprint(v);

const prodFn = (name: string) => `https://us-central1-${PROD}.cloudfunctions.net/${name}`;
const stagingFn = (name: string) => `https://us-central1-${STAGING}.cloudfunctions.net/${name}`;

/** A complete, correct configuration for each environment. */
const VALID: Record<AppEnvironment, EnvironmentConfig> = {
  production: {
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROD,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "www.recipeprinter.com",
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${PROD}.firebasestorage.app`,
    NEXT_PUBLIC_REVENUECAT_WEB_API_KEY: "rcb_live_key",
    REVENUECAT_PROJECT_ID: ENVIRONMENTS.production.revenueCatProject,
    COOKPILOT_RECIPE_PARSER_URL: prodFn("recipePrinterParseRecipeFromURL"),
    COOKPILOT_SUPPLIED_HTML_PARSER_URL: prodFn("recipePrinterParseSuppliedHTML"),
    RECIPEPRINTER_PDF_URL: `https://recipeprinterpdf-${ENVIRONMENTS.production.cloudRunHash}-uc.a.run.app`,
  },
  staging: {
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: STAGING,
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "staging.recipeprinter.com",
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${STAGING}.firebasestorage.app`,
    NEXT_PUBLIC_REVENUECAT_WEB_API_KEY: "rcb_sb_staging_key",
    REVENUECAT_PROJECT_ID: ENVIRONMENTS.staging.revenueCatProject || "projstaging",
    COOKPILOT_RECIPE_PARSER_URL: stagingFn("recipePrinterParseRecipeFromURL"),
    COOKPILOT_SUPPLIED_HTML_PARSER_URL: stagingFn("recipePrinterParseSuppliedHTML"),
    RECIPEPRINTER_PDF_URL: stagingFn("recipePrinterCookbookPdf"),
  },
  // What `npm run dev` and Playwright use: emulators and local stand-ins.
  development: {
    NEXT_PUBLIC_FIREBASE_EMULATORS: "1",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: "demo-recipeprinter",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "127.0.0.1",
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: "demo-recipeprinter.appspot.com",
    COOKPILOT_RECIPE_PARSER_URL: "http://127.0.0.1:3211/parse",
    COOKPILOT_SUPPLIED_HTML_PARSER_URL: "http://127.0.0.1:3211/supplied",
    RECIPEPRINTER_PDF_URL: "http://localhost:8899/render",
  },
};

describe("environment guard", () => {
  it("derives the environment from VERCEL_ENV only", () => {
    expect(appEnvironmentFrom("production")).toBe("production");
    expect(appEnvironmentFrom("preview")).toBe("staging");
    for (const v of [undefined, "", "development", "Production", "staging", "prod"]) {
      expect(appEnvironmentFrom(v)).toBe("development");
    }
  });

  it("accepts each environment's own complete configuration", () => {
    for (const env of ENVS) {
      expect(checkEnvironment(env, VALID[env], fingerprint), env).toEqual([]);
    }
    // A CI build has no backend at all, and that is a development build.
    expect(checkEnvironment("development", {}, fingerprint)).toEqual([]);
    // `npm run dev:staging`: development against the staging backend.
    expect(checkEnvironment("development", VALID.staging, fingerprint)).toEqual([]);
  });

  it("lets each Firebase project run only in its own environments", () => {
    const allowed: Record<string, AppEnvironment[]> = {
      [PROD]: ["production"],
      [STAGING]: ["staging", "development"],
      "demo-recipeprinter": ["development"],
      "": ["development"],
      "someone-elses-project": [],
      "pageturner-951b4": [],
    };
    for (const [project, envs] of Object.entries(allowed)) {
      for (const env of ENVS) {
        const ok = firebaseProjectProblems(env, project).length === 0;
        expect(ok, `${project || "(unset)"} in ${env}`).toBe(envs.includes(env));
      }
    }
  });

  it("never lets another environment's configuration through, in whole or in part", () => {
    // Swap every single field of each valid config for the same field of every other environment.
    for (const env of ENVS) {
      for (const other of ENVS) {
        if (other === env) continue;
        for (const [name, value] of Object.entries(VALID[other])) {
          if (value === undefined || name === "NEXT_PUBLIC_FIREBASE_EMULATORS") continue;
          const own = (VALID[env] as Record<string, string | undefined>)[name];
          if (own === value) continue;
          const mixed = { ...VALID[env], [name]: value };
          // Development may borrow anything from staging (dev:staging); nothing else may mix.
          const tolerated = env === "development" && other === "staging";
          const problems = checkEnvironment(env, mixed, fingerprint);
          if (tolerated) continue;
          expect(problems.length, `${env} with ${other}'s ${name}`).toBeGreaterThan(0);
        }
      }
    }
  });

  it("keeps RevenueCat keys to their environment", () => {
    const cases: Array<[string, AppEnvironment[]]> = [
      ["rcb_live_key", ["production"]],
      ["rcb_sb_staging_key", ["staging", "development"]],
      [PROD_PROJECT_SANDBOX_KEY, []],
    ];
    for (const [key, envs] of cases) {
      for (const env of ENVS) {
        const config = { ...VALID[env], NEXT_PUBLIC_REVENUECAT_WEB_API_KEY: key };
        const ok = checkEnvironment(env, config, fingerprintWithProdKey).length === 0;
        expect(ok, `${key} in ${env}`).toBe(envs.includes(env));
      }
    }
    // The registered fingerprint is the production project's sandbox key that sat in .env.local.
    expect(PRODUCTION_REVENUECAT_KEY_FINGERPRINTS.length).toBeGreaterThan(0);
    // Production and staging both require a key; development can go without.
    for (const env of ENVS) {
      const config = { ...VALID[env], NEXT_PUBLIC_REVENUECAT_WEB_API_KEY: "" };
      expect(checkEnvironment(env, config, fingerprint).length === 0, env).toBe(env === "development");
    }
  });

  it("never points a non-production server route at a production backend", () => {
    const productionUrls = [
      prodFn("recipePrinterParseRecipeFromURL"),
      `https://recipeprinterrevenuecatwebhook-${ENVIRONMENTS.production.cloudRunHash}-uc.a.run.app`,
      `https://${PROD}.web.app/x`,
      "https://www.recipeprinter.com/api/x",
    ];
    for (const url of productionUrls) expect(backendOwner(url), url).toBe("production");
    for (const name of [
      "COOKPILOT_RECIPE_PARSER_URL",
      "COOKPILOT_SUPPLIED_HTML_PARSER_URL",
      "RECIPEPRINTER_PDF_URL",
    ] as const) {
      for (const url of productionUrls) {
        for (const env of ["development", "staging"] as const) {
          const problems = checkEnvironment(env, { ...VALID[env], [name]: url }, fingerprint);
          expect(problems.length, `${env} ${name}=${url}`).toBeGreaterThan(0);
        }
      }
      // Hosts the table can't place are refused outside development's local stand-ins too.
      for (const env of ENVS) {
        const problems = checkEnvironment(env, { ...VALID[env], [name]: "https://example.com/x" }, fingerprint);
        expect(problems.length, `${env} ${name} unknown host`).toBeGreaterThan(0);
      }
      // Staging can't run without its backends.
      expect(checkEnvironment("staging", { ...VALID.staging, [name]: "" }, fingerprint).length).toBeGreaterThan(0);
    }
  });

  it("refuses the production RevenueCat project outside production", () => {
    for (const env of ["development", "staging"] as const) {
      const config = { ...VALID[env], REVENUECAT_PROJECT_ID: ENVIRONMENTS.production.revenueCatProject };
      expect(checkEnvironment(env, config, fingerprint).length, env).toBeGreaterThan(0);
    }
    const wrong = { ...VALID.production, REVENUECAT_PROJECT_ID: "projsomethingelse" };
    expect(checkEnvironment("production", wrong, fingerprint).length).toBeGreaterThan(0);
  });

  it("never builds Studio pricing half on: only \"true\" turns it on, and never without its launch date", () => {
    for (const env of ["development", "staging", "production"] as const) {
      const ok = (extra: Record<string, string>) => checkEnvironment(env, { ...VALID[env], ...extra }, fingerprint);
      expect(ok({}), env).toEqual([]);
      expect(ok({ NEXT_PUBLIC_STUDIO_LIVE: "false" }), env).toEqual([]);
      expect(ok({ NEXT_PUBLIC_STUDIO_LIVE: "true", NEXT_PUBLIC_STUDIO_LAUNCHED_AT: "2026-12-21T15:00:00Z" }), env).toEqual([]);
      expect(ok({ NEXT_PUBLIC_STUDIO_LIVE: "true" }).length, env).toBe(1);
      expect(ok({ NEXT_PUBLIC_STUDIO_LIVE: "yes" }).length, env).toBe(1);
      expect(ok({ NEXT_PUBLIC_STUDIO_LAUNCHED_AT: "next monday" }).length, env).toBe(1);
    }
  });

  it("throws with every problem named", () => {
    const config = { ...VALID.staging, NEXT_PUBLIC_FIREBASE_PROJECT_ID: PROD, NEXT_PUBLIC_REVENUECAT_WEB_API_KEY: "rcb_live" };
    expect(() => assertEnvironment("staging", config, fingerprint)).toThrow(/Firebase project[\s\S]*sandbox/);
    expect(() => assertEnvironment("production", VALID.production, fingerprint)).not.toThrow();
  });
});
