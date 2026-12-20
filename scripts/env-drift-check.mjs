#!/usr/bin/env node
/**
 * Are staging and production configured alike? Read-only.
 *
 *   node scripts/env-drift-check.mjs            all checks
 *   VERCEL_TOKEN=… node scripts/env-drift-check.mjs   also compares Vercel env var NAMES
 *
 * Compares, for each environment, what is actually deployed:
 *   - Firestore rules and Storage rules against this checkout's files
 *   - Firestore indexes and TTL policies against firestore.indexes.json
 *   - the RecipePrinter Cloud Functions: which exist, their runtime, and the NAMES of their
 *     environment variables and secrets (never values)
 *   - App Check: which Firebase services refuse requests without an attestation token
 *   - Vercel: the names of variables set for Production versus Preview (staging)
 *
 * Uses your own logins (`gcloud auth print-access-token`, the Firebase CLI), one project at a
 * time; nothing is copied between environments and no data is read. Exit code 1 if anything
 * differs, so it can gate a release. See docs/environments.md.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { ENVIRONMENTS } from "../lib/environmentGuard.mjs";

const PROJECTS = {
  production: ENVIRONMENTS.production.firebaseProject,
  staging: ENVIRONMENTS.staging.firebaseProject,
};
const BUCKETS = {
  production: `${PROJECTS.production}.firebasestorage.app`,
  staging: `${PROJECTS.staging}.firebasestorage.app`,
};
/**
 * Functions RecipePrinter depends on, by Cloud Functions v2 id (lower case). Keep in step with
 * FUNCTIONS in CookPilot's scripts/deploy-staging.sh. Every `recipePrinter…` function counts, so a
 * new one deployed to production but not staging shows up here.
 */
const SHARED_FUNCTIONS = new Set([
  "parserecipefromurl",
  "parserecipefromimages",
  "getimageimportquota",
  "parsesocialrecipe",
  "extractrecipe",
]);
const isRecipePrinterFunction = (id) => {
  const lower = id.toLowerCase();
  return lower.startsWith("recipeprinter") || SHARED_FUNCTIONS.has(lower);
};

/** Set by Google or the Firebase CLI, not by us. */
const PLATFORM_ENV = new Set([
  "FIREBASE_CONFIG",
  "GCLOUD_PROJECT",
  "EVENTARC_CLOUD_EVENT_SOURCE",
  "LOG_EXECUTION_ID",
  "FUNCTION_SIGNATURE_TYPE",
]);
/**
 * Staging-only by design (CookPilot functions/.env.recipeprinter-staging): the email allowlist, the
 * staging site address (production uses the code's own default) and the Vercel protection bypass.
 */
const STAGING_ONLY_ENV = new Set(["RECIPEPRINTER_EMAIL_ALLOWLIST", "RECIPEPRINTER_ORIGIN", "VERCEL_PROTECTION_BYPASS"]);

let differences = 0;
const report = (ok, label, detail = "") => {
  if (!ok) differences += 1;
  console.log(`${ok ? "  same " : "  DIFF "} ${label}${detail ? `\n         ${detail}` : ""}`);
};

let token;
function accessToken() {
  token ??= execFileSync("gcloud", ["auth", "print-access-token"], { encoding: "utf8" }).trim();
  return token;
}
/** `project` is billed for the call (the Rules API refuses user credentials without one). */
async function google(url, project) {
  const res = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken()}`, "x-goog-user-project": project },
  });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json();
}

async function liveRules(project, release) {
  const { rulesetName } = await google(
    `https://firebaserules.googleapis.com/v1/projects/${project}/releases/${release}`,
    project,
  );
  const { source } = await google(`https://firebaserules.googleapis.com/v1/${rulesetName}`, project);
  return source.files.map((f) => f.content).join("\n").trim();
}

const sortDeep = (v) =>
  Array.isArray(v)
    ? v.map(sortDeep).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
    : v && typeof v === "object"
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortDeep(v[k])]))
      : v;

function liveIndexes(project) {
  const out = execFileSync(
    "npx",
    ["-y", "firebase-tools@14.27.0", "firestore:indexes", "--project", project],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
  );
  return JSON.stringify(sortDeep(JSON.parse(out)));
}

async function liveFunctions(project) {
  const { functions = [] } = await google(
    `https://cloudfunctions.googleapis.com/v2/projects/${project}/locations/-/functions?pageSize=500`,
    project,
  );
  const map = new Map();
  for (const f of functions) {
    const id = f.name.split("/").pop();
    if (!isRecipePrinterFunction(id)) continue;
    const sc = f.serviceConfig ?? {};
    map.set(id, {
      updated: f.updateTime?.slice(0, 10),
      runtime: f.buildConfig?.runtime,
      env: Object.keys(sc.environmentVariables ?? {})
        .filter((k) => !PLATFORM_ENV.has(k) && !STAGING_ONLY_ENV.has(k))
        .sort(),
      secrets: (sc.secretEnvironmentVariables ?? []).map((s) => s.key).sort(),
    });
  }
  return map;
}

async function vercelEnvNames() {
  const vercelToken = process.env.VERCEL_TOKEN;
  if (!vercelToken) return null;
  const { projectId, orgId } = JSON.parse(readFileSync(".vercel/project.json", "utf8"));
  const res = await fetch(`https://api.vercel.com/v9/projects/${projectId}/env?teamId=${orgId}`, {
    headers: { authorization: `Bearer ${vercelToken}` },
  });
  if (!res.ok) throw new Error(`Vercel ${res.status}`);
  const { envs } = await res.json();
  const names = (target) => new Set(envs.filter((e) => e.target?.includes(target)).map((e) => e.key));
  return { production: names("production"), preview: names("preview") };
}

const localFirestoreRules = readFileSync("firestore.rules", "utf8").trim();
const localStorageRules = readFileSync("storage.rules", "utf8").trim();
const localIndexes = JSON.stringify(sortDeep(JSON.parse(readFileSync("firestore.indexes.json", "utf8"))));

console.log("Rules and indexes (deployed vs this checkout)");
for (const env of ["production", "staging"]) {
  const project = PROJECTS[env];
  try {
    report((await liveRules(project, "cloud.firestore")) === localFirestoreRules, `${env} Firestore rules`);
    report(
      (await liveRules(project, `firebase.storage/${BUCKETS[env]}`)) === localStorageRules,
      `${env} Storage rules`,
    );
    report(liveIndexes(project) === localIndexes, `${env} Firestore indexes + TTL`);
  } catch (error) {
    report(false, `${env}: couldn't read (${error.message.split("\n")[0]})`);
  }
}

console.log("\nFiles CookPilot keeps a copy of (this checkout vs CookPilot main)");
/** CookPilot enforces part of the plan model with copies of these (Release E);
    each repo's own test holds its code to its copy, and this holds the copies
    to each other. Read through the GitHub CLI with your own login. */
const SHARED_WITH_COOKPILOT = [
  ["lib/access/mirroredEntitlements.json", "functions/src/recipePrinterMirroredEntitlements.json"],
  ["lib/access/entitlementCapabilities.json", "functions/src/recipePrinterEntitlementCapabilities.json"],
];
for (const [ours, theirs] of SHARED_WITH_COOKPILOT) {
  try {
    const remote = execFileSync(
      "gh",
      ["api", "-H", "Accept: application/vnd.github.raw", `repos/afleetw-sys/cookpilot/contents/${theirs}?ref=main`],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] },
    );
    const same = JSON.stringify(sortDeep(JSON.parse(remote))) === JSON.stringify(sortDeep(JSON.parse(readFileSync(ours, "utf8"))));
    report(same, `${ours} = CookPilot ${theirs}`);
  } catch (error) {
    report(false, `${ours}: couldn't read CookPilot's ${theirs} (${error.message.split("\n")[0]})`);
  }
}

console.log("\nRecipePrinter functions (production vs staging)");
try {
  const [prod, staging] = await Promise.all([liveFunctions(PROJECTS.production), liveFunctions(PROJECTS.staging)]);
  // An empty comparison would print "No drift" while checking nothing.
  if (prod.size === 0) report(false, "no RecipePrinter functions found in production; the filter is wrong");
  if (staging.size === 0) report(false, "no RecipePrinter functions found in staging");
  for (const id of [...new Set([...prod.keys(), ...staging.keys()])].sort()) {
    const p = prod.get(id);
    const s = staging.get(id);
    if (!p || !s) {
      report(false, id, p ? "missing in staging" : "only in staging");
      continue;
    }
    const diffs = [];
    if (p.runtime !== s.runtime) diffs.push(`runtime ${p.runtime} vs ${s.runtime}`);
    for (const kind of ["env", "secrets"]) {
      const onlyP = p[kind].filter((k) => !s[kind].includes(k));
      const onlyS = s[kind].filter((k) => !p[kind].includes(k));
      if (onlyP.length) diffs.push(`${kind} only in production: ${onlyP.join(", ")}`);
      if (onlyS.length) diffs.push(`${kind} only in staging: ${onlyS.join(", ")}`);
    }
    // Firebase writes every declared setting into each function it deploys, so a function deployed
    // before a setting existed lacks it until it is next deployed. Say when, so that reads as age.
    if (diffs.length && p.updated !== s.updated) diffs.push(`last deployed ${p.updated} in production, ${s.updated} in staging`);
    report(diffs.length === 0, id, diffs.join("; "));
  }
} catch (error) {
  report(false, `couldn't list functions (${error.message})`);
}

console.log("\nFunction identity (sign-in tokens)");
// Email-code sign-in mints custom tokens, which needs the functions' runtime account (the default
// compute account) to hold Token Creator on itself. New projects don't grant it; staging was
// missing it on 2026-12-08 and every code sign-in failed with iam.serviceAccounts.signBlob denied.
for (const env of ["production", "staging"]) {
  const project = PROJECTS[env];
  try {
    const { projectNumber } = await google(`https://cloudresourcemanager.googleapis.com/v1/projects/${project}`, project);
    const account = `${projectNumber}-compute@developer.gserviceaccount.com`;
    const res = await fetch(`https://iam.googleapis.com/v1/projects/-/serviceAccounts/${account}:getIamPolicy`, {
      method: "POST",
      headers: { authorization: `Bearer ${accessToken()}`, "x-goog-user-project": project },
    });
    if (!res.ok) throw new Error(`${res.status}`);
    const { bindings = [] } = await res.json();
    const ok = bindings.some(
      (b) => b.role === "roles/iam.serviceAccountTokenCreator" && b.members?.includes(`serviceAccount:${account}`),
    );
    report(ok, `${env} functions can sign sign-in tokens`, ok ? "" : `grant ${account} Token Creator on itself`);
  } catch (error) {
    report(false, `${env}: couldn't read the functions' account (${error.message})`);
  }
}

console.log("\nApp Check enforcement (production vs staging)");
// Production refuses unattested Storage and Auth requests; a staging that doesn't can't catch a
// request that only works without a token. On 2026-12-09 every photo preview URL failed in
// production (no token, so App Check refused it) while working on staging.
/** Services RecipePrinter's web app calls. Others in production (Maps, ML) are CookPilot's alone. */
const APP_CHECK_SERVICES = ["firebasestorage.googleapis.com", "identitytoolkit.googleapis.com", "firestore.googleapis.com"];
try {
  const modes = {};
  for (const env of ["production", "staging"]) {
    const project = PROJECTS[env];
    const { services = [] } = await google(`https://firebaseappcheck.googleapis.com/v1/projects/${project}/services`, project);
    modes[env] = Object.fromEntries(services.map((s) => [s.name.split("/services/")[1], s.enforcementMode]));
  }
  for (const service of APP_CHECK_SERVICES) {
    const p = modes.production[service] ?? "UNENFORCED";
    const s = modes.staging[service] ?? "UNENFORCED";
    report(p === s, service.split(".")[0], p === s ? "" : `${p} in production, ${s} in staging`);
  }
} catch (error) {
  report(false, `couldn't read App Check (${error.message})`);
}

console.log("\nVercel variables (names only)");
try {
  const names = await vercelEnvNames();
  if (!names) {
    console.log("  skip  set VERCEL_TOKEN to compare Production and Preview variable names");
  } else {
    // Production-only by design (docs/environments.md, "Differences on purpose"): analytics and
    // search-submission keys that mean nothing on a site nobody can find.
    const productionOnly = new Set(["INDEXNOW_KEY", "INDEXNOW_SUBMIT_SECRET", "NEXT_PUBLIC_POSTHOG_KEY"]);
    // One App Check site key each: production's is reCAPTCHA v3, staging's Enterprise (Firebase no
    // longer registers v3 keys). Either name alone is the expected pair; both or neither is drift.
    const recaptchaPair =
      names.production.has("NEXT_PUBLIC_RECAPTCHA_SITE_KEY") && names.preview.has("NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY");
    const pairKeys = recaptchaPair ? new Set(["NEXT_PUBLIC_RECAPTCHA_SITE_KEY", "NEXT_PUBLIC_RECAPTCHA_ENTERPRISE_SITE_KEY"]) : new Set();
    const onlyProd = [...names.production].filter((k) => !names.preview.has(k) && !productionOnly.has(k) && !pairKeys.has(k));
    const onlyPreview = [...names.preview].filter((k) => !names.production.has(k) && !pairKeys.has(k));
    report(onlyProd.length === 0, "set for Production but not Preview", onlyProd.join(", "));
    report(onlyPreview.length === 0, "set for Preview but not Production", onlyPreview.join(", "));
  }
} catch (error) {
  report(false, `couldn't read Vercel (${error.message})`);
}

console.log(differences === 0 ? "\nNo drift." : `\n${differences} difference(s).`);
process.exit(differences === 0 ? 0 : 1);
