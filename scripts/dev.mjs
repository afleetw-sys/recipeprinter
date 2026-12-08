/**
 * `npm run dev`: the app, the local cookbook PDF renderer, and a private local backend, together.
 *
 * Backend (docs/environments.md):
 *   npm run dev          Firebase emulators (firebase.dev.json, project demo-recipeprinter, data kept
 *                        in .firebase-dev-data/) and the CookPilot stand-in (e2e/stubs/cookpilot.mjs).
 *                        Nothing leaves this machine: no production data, no billed parser, no emails.
 *   npm run dev:staging  The real staging project, from .env.staging.local. For sign-in providers,
 *                        sandbox purchases and real imports against isolated staging data.
 *
 * Production is never an option: next.config.mjs refuses to start against the production project
 * (lib/environmentGuard.mjs), even through `npm run dev:app` with production values in .env.local.
 *
 * Exporting a cookbook needs the renderer on :8899 (scripts/pdf-renderer-dev.mjs). Anything already
 * listening on a port this starts (another checkout's dev server, a renderer started by hand, the
 * emulators) is reused, not fought over. A helper that fails to start never takes the app down.
 *
 * `npm run dev:app` is plain `next dev`, for when none of this is wanted.
 */
import { execSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createConnection } from "node:net";

const RENDERER_PORT = Number(process.env.PDF_DEV_PORT ?? 8899);
const args = process.argv.slice(2);
const staging = args.includes("--staging");
const nextArgs = args.filter((a) => a !== "--staging");
const portFlag = nextArgs.findIndex((a) => a === "-p" || a === "--port");
const appPort = portFlag >= 0 ? nextArgs[portFlag + 1] : (process.env.PORT ?? "3000");

/** Must match firebase.dev.json. Different from the e2e ports so tests can run beside `npm run dev`. */
const DEV_EMULATOR = { auth: 9197, firestore: 8181, storage: 9297 };
const DEV_STUB_PORT = 3213;
const DEV_PARSER_SECRET = "dev-parser-secret";
const EMULATOR_PROJECT = "demo-recipeprinter";

/**
 * Settings in .env.local that choose a backend. In the default mode each is replaced, so whatever
 * .env.local still holds (an old production config included) can't reach the app.
 */
const BACKEND_VARS = [
  "NEXT_PUBLIC_FIREBASE_API_KEY",
  "NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN",
  "NEXT_PUBLIC_FIREBASE_PROJECT_ID",
  "NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET",
  "NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID",
  "NEXT_PUBLIC_FIREBASE_APP_ID",
  "NEXT_PUBLIC_FIREBASE_APPCHECK_DEBUG_TOKEN",
  "NEXT_PUBLIC_FIREBASE_LOCAL_FUNCTIONS",
  "NEXT_PUBLIC_RECAPTCHA_SITE_KEY",
  "NEXT_PUBLIC_REVENUECAT_WEB_API_KEY",
  "REVENUECAT_SECRET_KEY",
  "REVENUECAT_PROJECT_ID",
  "COOKPILOT_RECIPE_PARSER_URL",
  "COOKPILOT_SUPPLIED_HTML_PARSER_URL",
  "RECIPEPRINTER_PARSER_SECRET",
];

function portInUse(port) {
  return new Promise((resolve) => {
    const socket = createConnection({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

function hasJava() {
  try {
    execSync("java -version", { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

/** KEY=value lines, quotes stripped. Enough for our env files; no expansion. */
function readEnvFile(path) {
  const out = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) out[m[1]] = m[2].replace(/^(["'])(.*)\1$/, "$2");
  }
  return out;
}

const children = [];
let shuttingDown = false;

function startHelper(name, command, commandArgs, env) {
  const child = spawn(command, commandArgs, { stdio: "inherit", env: { ...process.env, ...env } });
  child.on("exit", (code, signal) => {
    if (!shuttingDown) console.warn(`[dev] ${name} stopped (${signal ?? `exit ${code}`}).`);
  });
  children.push(child);
  return child;
}

/** @type {Record<string, string>} */
let appEnv;
if (staging) {
  if (!existsSync(".env.staging.local")) {
    console.error(
      "[dev] npm run dev:staging needs .env.staging.local (the staging project's values).\n" +
        "      Copy .env.local.example and fill it in from docs/environments.md.",
    );
    process.exit(1);
  }
  // Process env beats .env.local in Next, so these win over anything left there.
  appEnv = Object.fromEntries(BACKEND_VARS.map((name) => [name, ""]));
  Object.assign(appEnv, readEnvFile(".env.staging.local"));
  console.log("[dev] Backend: STAGING project (.env.staging.local). Production is never reachable from here.");
} else {
  const java = hasJava();
  const emulators = java ? "auth,firestore,storage" : "auth";
  if (await portInUse(DEV_EMULATOR.auth)) {
    console.log(`[dev] Firebase emulators already running on :${DEV_EMULATOR.auth}, reusing them.`);
  } else {
    if (!java) {
      console.warn("[dev] No Java: only the Auth emulator starts, so saving books won't work. Install a JDK for Firestore and Storage.");
    }
    // Ctrl-C (SIGINT) is what the emulators answer by exporting their data and shutting down.
    const emu = startHelper("Firebase emulators", "npx", [
      "-y",
      "firebase-tools@14.27.0",
      "emulators:start",
      "--config",
      "firebase.dev.json",
      "--only",
      emulators,
      "--project",
      EMULATOR_PROJECT,
      ...(existsSync(".firebase-dev-data") ? ["--import", ".firebase-dev-data"] : []),
      "--export-on-exit",
      ".firebase-dev-data",
    ]);
    emu.killSignal = "SIGINT";
  }
  if (await portInUse(DEV_STUB_PORT)) {
    console.log(`[dev] CookPilot stand-in already running on :${DEV_STUB_PORT}, reusing it.`);
  } else {
    startHelper("CookPilot stand-in", process.execPath, ["e2e/stubs/cookpilot.mjs"], {
      COOKPILOT_STUB_PORT: String(DEV_STUB_PORT),
      COOKPILOT_STUB_AUTH_HOST: `127.0.0.1:${DEV_EMULATOR.auth}`,
      RECIPEPRINTER_PARSER_SECRET: DEV_PARSER_SECRET,
    });
  }
  appEnv = Object.fromEntries(BACKEND_VARS.map((name) => [name, ""]));
  Object.assign(appEnv, {
    NEXT_PUBLIC_FIREBASE_EMULATORS: "1",
    NEXT_PUBLIC_FIREBASE_API_KEY: "dev-fake-api-key",
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "127.0.0.1",
    NEXT_PUBLIC_FIREBASE_PROJECT_ID: EMULATOR_PROJECT,
    NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET: `${EMULATOR_PROJECT}.appspot.com`,
    NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID: "000000000000",
    NEXT_PUBLIC_FIREBASE_APP_ID: "1:000000000000:web:dev",
    NEXT_PUBLIC_FIREBASE_AUTH_PORT: String(DEV_EMULATOR.auth),
    NEXT_PUBLIC_FIREBASE_FIRESTORE_PORT: String(DEV_EMULATOR.firestore),
    NEXT_PUBLIC_FIREBASE_STORAGE_PORT: String(DEV_EMULATOR.storage),
    NEXT_PUBLIC_FIREBASE_FUNCTIONS_PORT: String(DEV_STUB_PORT),
    COOKPILOT_RECIPE_PARSER_URL: `http://127.0.0.1:${DEV_STUB_PORT}/parse-url`,
    COOKPILOT_SUPPLIED_HTML_PARSER_URL: `http://127.0.0.1:${DEV_STUB_PORT}/parse-html`,
    RECIPEPRINTER_PARSER_SECRET: DEV_PARSER_SECRET,
  });
  // A staging sandbox key, if one is kept for local purchase tests. Never the production project's
  // (the guard refuses it).
  if (existsSync(".env.staging.local")) {
    const key = readEnvFile(".env.staging.local").NEXT_PUBLIC_REVENUECAT_WEB_API_KEY;
    if (key) appEnv.NEXT_PUBLIC_REVENUECAT_WEB_API_KEY = key;
  }
  console.log(
    `[dev] Backend: local emulators (demo-recipeprinter) + CookPilot stand-in. Emulator UI: http://127.0.0.1:4001\n` +
      "[dev]   Imports return the stand-in's fixture recipe. For real imports and sign-in providers: npm run dev:staging",
  );
}

if (await portInUse(RENDERER_PORT)) {
  console.log(`[dev] PDF renderer already running on :${RENDERER_PORT}, reusing it.`);
  if (appPort !== "3000") {
    console.log(`[dev]   note: it may be rendering from a different app port than :${appPort}.`);
  }
} else {
  startHelper("PDF renderer", process.execPath, ["scripts/pdf-renderer-dev.mjs"], {
    RECIPEPRINTER_ORIGIN: process.env.RECIPEPRINTER_ORIGIN ?? `http://localhost:${appPort}`,
  });
}

// Next's own bin, not `npx next`: npx doesn't forward SIGTERM, so stopping
// this script left `next dev` running on its port.
const next = spawn(process.execPath, ["node_modules/next/dist/bin/next", "dev", ...nextArgs], {
  stdio: "inherit",
  env: { ...process.env, ...appEnv },
});
children.push(next);

function shutdown(code) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    if (child.exitCode === null) child.kill(child.killSignal ?? "SIGTERM");
  }
  process.exit(code);
}

next.on("exit", (code) => shutdown(code ?? 0));
process.on("SIGINT", () => shutdown(130));
process.on("SIGTERM", () => shutdown(143));
