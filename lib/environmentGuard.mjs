// @ts-check
/**
 * Which backend each environment may talk to, and the check that refuses any other pairing.
 *
 * RecipePrinter has three environments (docs/environments.md):
 *
 *   development  local `next dev`, CI and e2e: emulators by default, the staging project on opt-in
 *   staging      every Vercel Preview deployment, including staging.recipeprinter.com
 *   production   Vercel Production, recipeprinter.com
 *
 * The environment is derived from `VERCEL_ENV`, which Vercel sets and nobody types, so it can't be
 * forgotten or mistyped. `checkEnvironment` then compares the configured backend against the table
 * below. `next.config.mjs` runs it on every build and every `next dev` start, so a preview pointed at
 * production data, or production pointed at a sandbox key, fails to build instead of shipping.
 * `lib/firebase/client.ts` runs the Firebase half again in the browser before Firebase starts.
 *
 * There is deliberately no switch to turn this off. Tests: `lib/environmentGuard.test.ts`.
 *
 * Everything here is a public identifier (project ids, hostnames, a key fingerprint), never a secret.
 */

/** @typedef {"development" | "staging" | "production"} AppEnvironment */

export const ENVIRONMENTS = Object.freeze({
  production: Object.freeze({
    firebaseProject: "cookpilot-bbecb",
    /** The `<hash>` in this project's Cloud Run URLs (`<service>-<hash>-uc.a.run.app`). */
    cloudRunHash: "gxip6bzrkq",
    revenueCatProject: "proj77c9d60e",
    hosts: Object.freeze(["recipeprinter.com", "www.recipeprinter.com"]),
  }),
  staging: Object.freeze({
    // Created 2026-12-07. Staging backends are addressed by their cloudfunctions.net URLs (which
    // name the project), so the Cloud Run hash isn't needed.
    firebaseProject: "recipeprinter-staging",
    cloudRunHash: "",
    revenueCatProject: "projb7df5ddb",
    hosts: Object.freeze(["staging.recipeprinter.com"]),
  }),
});

/**
 * Public web keys that belong to the production RevenueCat project, stored as the first 16 hex
 * characters of their SHA-256. The production project's own sandbox key is here because sandbox
 * purchases made with it land in the production project and its webhook. Staging and development
 * use the staging RevenueCat project's sandbox key instead.
 */
export const PRODUCTION_REVENUECAT_KEY_FINGERPRINTS = Object.freeze(["3e7766fbd5ac1708"]);

/**
 * @param {string | undefined} vercelEnv
 * @returns {AppEnvironment}
 */
export function appEnvironmentFrom(vercelEnv) {
  if (vercelEnv === "production") return "production";
  if (vercelEnv === "preview") return "staging";
  return "development";
}

/**
 * The values the guard reads, by env var name. Server-only values are absent in the browser,
 * which is fine: the build already checked them.
 * @typedef {{
 *   NEXT_PUBLIC_FIREBASE_PROJECT_ID?: string,
 *   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?: string,
 *   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?: string,
 *   NEXT_PUBLIC_FIREBASE_EMULATORS?: string,
 *   NEXT_PUBLIC_REVENUECAT_WEB_API_KEY?: string,
 *   REVENUECAT_PROJECT_ID?: string,
 *   COOKPILOT_RECIPE_PARSER_URL?: string,
 *   COOKPILOT_SUPPLIED_HTML_PARSER_URL?: string,
 *   RECIPEPRINTER_PDF_URL?: string,
 *   NEXT_PUBLIC_STUDIO_LIVE?: string,
 *   NEXT_PUBLIC_STUDIO_LAUNCHED_AT?: string,
 * }} EnvironmentConfig
 */

const BACKEND_URL_VARS = /** @type {const} */ ([
  "COOKPILOT_RECIPE_PARSER_URL",
  "COOKPILOT_SUPPLIED_HTML_PARSER_URL",
  "RECIPEPRINTER_PDF_URL",
]);

/** @param {string | undefined} v */
const clean = (v) => (typeof v === "string" ? v.trim() : "");

/**
 * Which environment's backend a URL belongs to, by its host. "local" for this machine,
 * "unknown" for anything the table can't place.
 * @param {string} url
 * @returns {"production" | "staging" | "local" | "unknown"}
 */
export function backendOwner(url) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase();
  } catch {
    return "unknown";
  }
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") {
    return "local";
  }
  for (const env of /** @type {const} */ (["production", "staging"])) {
    const { firebaseProject, cloudRunHash, hosts } = ENVIRONMENTS[env];
    if (firebaseProject && host.endsWith(`-${firebaseProject}.cloudfunctions.net`)) return env;
    if (firebaseProject && host === `${firebaseProject}.firebaseapp.com`) return env;
    if (firebaseProject && host === `${firebaseProject}.web.app`) return env;
    if (cloudRunHash && host.endsWith(".a.run.app") && host.includes(`-${cloudRunHash}-`)) return env;
    if (hosts.includes(host)) return env;
  }
  return "unknown";
}

/**
 * Which environment's Firebase project an id is. Emulator-only `demo-` projects are "demo".
 * @param {string} projectId
 * @returns {"production" | "staging" | "demo" | "unknown"}
 */
export function firebaseProjectOwner(projectId) {
  if (projectId === ENVIRONMENTS.production.firebaseProject) return "production";
  if (ENVIRONMENTS.staging.firebaseProject && projectId === ENVIRONMENTS.staging.firebaseProject) {
    return "staging";
  }
  if (projectId.startsWith("demo-")) return "demo";
  return "unknown";
}

/**
 * Problems with the Firebase project alone. Shared by the build check and the browser check.
 * @param {AppEnvironment} env
 * @param {string | undefined} rawProjectId
 * @returns {string[]}
 */
export function firebaseProjectProblems(env, rawProjectId) {
  const projectId = clean(rawProjectId);
  const owner = projectId ? firebaseProjectOwner(projectId) : null;
  if (env === "production") {
    if (owner !== "production") {
      return [
        `production must use Firebase project ${ENVIRONMENTS.production.firebaseProject}, not ${projectId || "(unset)"}`,
      ];
    }
    return [];
  }
  if (env === "staging") {
    if (owner !== "staging") {
      return [
        `staging must use Firebase project ${ENVIRONMENTS.staging.firebaseProject || "(staging project not set up yet)"}, not ${projectId || "(unset)"}`,
      ];
    }
    return [];
  }
  // development: unset (CI builds), emulator demo projects, or staging. Never production.
  if (owner === "production") {
    return [
      `development must never use the production Firebase project ${projectId}; use the emulators (npm run dev) or staging (npm run dev:staging)`,
    ];
  }
  if (owner === "unknown") {
    return [`development can't use unknown Firebase project ${projectId}; use a demo- project or staging`];
  }
  return [];
}

/**
 * Every problem with the configured backend for this environment. Empty means allowed.
 *
 * @param {AppEnvironment} env
 * @param {EnvironmentConfig} config
 * @param {(value: string) => string} fingerprint  first 16 hex of SHA-256 (injected so this file
 *   stays importable in the browser, where node:crypto doesn't exist)
 * @returns {string[]}
 */
export function checkEnvironment(env, config, fingerprint) {
  const problems = [...firebaseProjectProblems(env, config.NEXT_PUBLIC_FIREBASE_PROJECT_ID)];

  // Auth domain and storage bucket must belong to the same project (or, for production's auth
  // domain, the production site that proxies /__/auth).
  const projectId = clean(config.NEXT_PUBLIC_FIREBASE_PROJECT_ID);
  const authDomain = clean(config.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN).toLowerCase();
  if (authDomain && projectId) {
    // The site that proxies /__/auth for this project's environment, or this machine in development.
    const projectEnv = firebaseProjectOwner(projectId);
    const ownSite =
      ((projectEnv === "production" || projectEnv === "staging") &&
        ENVIRONMENTS[projectEnv].hosts.includes(authDomain)) ||
      (env === "development" && backendOwner(`http://${authDomain}`) === "local");
    const ownFirebase = authDomain === `${projectId}.firebaseapp.com` || authDomain === `${projectId}.web.app`;
    if (!ownSite && !ownFirebase) {
      problems.push(`auth domain ${authDomain} doesn't belong to Firebase project ${projectId}`);
    }
  }
  const bucket = clean(config.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET).toLowerCase();
  if (bucket && projectId && !bucket.startsWith(`${projectId}.`) && bucket !== projectId) {
    problems.push(`storage bucket ${bucket} doesn't belong to Firebase project ${projectId}`);
  }

  // RevenueCat: production takes the live key, everything else a sandbox key, and nothing outside
  // production may hold a key of the production RevenueCat project.
  const rcKey = clean(config.NEXT_PUBLIC_REVENUECAT_WEB_API_KEY);
  const rcSandbox = rcKey.startsWith("rcb_sb_");
  const rcProductionKey = rcKey !== "" && PRODUCTION_REVENUECAT_KEY_FINGERPRINTS.includes(fingerprint(rcKey));
  if (env === "production") {
    if (!rcKey) problems.push("production needs NEXT_PUBLIC_REVENUECAT_WEB_API_KEY");
    else if (rcSandbox) problems.push("production can't use a RevenueCat sandbox key (rcb_sb_)");
  } else {
    if (env === "staging" && !rcKey) problems.push("staging needs the staging RevenueCat sandbox key");
    if (rcKey && !rcSandbox) problems.push(`${env} must use a RevenueCat sandbox key (rcb_sb_), never a live key`);
    if (rcProductionKey) {
      problems.push(`${env} can't use a key of the production RevenueCat project; use the staging project's sandbox key`);
    }
  }
  const rcProject = clean(config.REVENUECAT_PROJECT_ID);
  if (rcProject) {
    const prodRc = ENVIRONMENTS.production.revenueCatProject;
    if (env === "production" && rcProject !== prodRc) {
      problems.push("production REVENUECAT_PROJECT_ID isn't the production RevenueCat project");
    }
    if (env !== "production" && rcProject === prodRc) {
      problems.push(`${env} can't use the production RevenueCat project (REVENUECAT_PROJECT_ID)`);
    }
    if (env === "staging" && ENVIRONMENTS.staging.revenueCatProject && rcProject !== ENVIRONMENTS.staging.revenueCatProject) {
      problems.push("staging REVENUECAT_PROJECT_ID isn't the staging RevenueCat project");
    }
  }

  // Studio pricing (lib/studioProduct.ts): on only as "true", and never without the launch date that
  // decides which books are grandfathered. A typo must not leave pricing half on.
  const studioLive = clean(config.NEXT_PUBLIC_STUDIO_LIVE);
  if (studioLive && studioLive !== "true" && studioLive !== "false") {
    problems.push(`NEXT_PUBLIC_STUDIO_LIVE must be "true" or "false", not "${studioLive}"`);
  }
  const launchedAt = clean(config.NEXT_PUBLIC_STUDIO_LAUNCHED_AT);
  if (launchedAt && !Number.isFinite(Date.parse(launchedAt))) {
    problems.push(`NEXT_PUBLIC_STUDIO_LAUNCHED_AT isn't a date: "${launchedAt}"`);
  }
  if (studioLive === "true" && !launchedAt) {
    problems.push("NEXT_PUBLIC_STUDIO_LIVE is on without NEXT_PUBLIC_STUDIO_LAUNCHED_AT (which books are grandfathered)");
  }

  // Server-side backends: parser and PDF renderer.
  for (const name of BACKEND_URL_VARS) {
    const url = clean(config[name]);
    if (!url) {
      if (env === "staging") problems.push(`staging needs ${name} pointing at the staging backend`);
      continue;
    }
    const owner = backendOwner(url);
    if (env === "production") {
      if (owner !== "production") problems.push(`production ${name} must be a production backend, not ${owner}`);
    } else if (env === "staging") {
      if (owner !== "staging") problems.push(`staging ${name} must be a staging backend, not ${owner}`);
    } else if (owner === "production") {
      problems.push(`development ${name} must never point at production; use the local stub or staging`);
    } else if (owner === "unknown") {
      problems.push(`development ${name} points at a host the environment table doesn't know`);
    }
  }

  return problems;
}

/**
 * Throws with every problem listed, or returns quietly.
 * @param {AppEnvironment} env
 * @param {EnvironmentConfig} config
 * @param {(value: string) => string} fingerprint
 */
export function assertEnvironment(env, config, fingerprint) {
  const problems = checkEnvironment(env, config, fingerprint);
  if (problems.length > 0) {
    throw new Error(
      `RecipePrinter environment check failed for ${env} (lib/environmentGuard.mjs):\n` +
        problems.map((p) => `  - ${p}`).join("\n") +
        "\nSee docs/environments.md.",
    );
  }
}
