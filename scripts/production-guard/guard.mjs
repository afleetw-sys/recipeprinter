#!/usr/bin/env node
/**
 * Keeps Claude sessions on this Mac out of production imports, production
 * secrets and the production site, unless Amelia says yes each time.
 *
 * Why: on 2026-12-13/14 a parser evaluation session read cookpilot-bbecb's
 * parser secret and OpenAI key with gcloud and replayed ~320 social links and
 * an AI evaluation against production. It billed ScraperAPI and OpenAI and ran
 * the OpenAI credits out, so customers' photo and link imports failed for an
 * hour. Nothing in a repo script could have stopped it: the commands were
 * written on the spot. This runs before every Bash and browser-navigation call
 * in every session (a Claude Code PreToolUse hook in ~/.claude/settings.json),
 * so it can.
 *
 * Three answers:
 *   deny  production imports, AI calls and secrets, however they're reached
 *         (gcloud, a production URL handed to a script, the site's own API,
 *         the production secret lifted from .env.local). Use staging.
 *   ask   the few sanctioned production commands (a parser deploy, its
 *         post-deploy smoke, a rollback, the monitor's own checks) and opening
 *         the production site in a browser: Amelia approves each one.
 *   allow everything else, including staging, read-only production logs
 *         (gcloud logging read) and the PostHog report scripts.
 *
 * Install or update: `node scripts/production-guard/install.mjs` (copies this
 * file to ~/.claude/hooks and registers it). Test: guard.test.mjs.
 * It only reads the command text, so it is a seatbelt, not a vault: a session
 * that hides the project id on purpose gets past it. The vault is keeping
 * production keys off this Mac (docs/production-guard.md).
 */

const PROD_PROJECT = "cookpilot-bbecb";
const STAGING_HINT =
  "Use staging instead: project recipeprinter-staging, https://us-central1-recipeprinter-staging.cloudfunctions.net, " +
  "https://staging.recipeprinter.com, and the OpenAI development key (ask Amelia for it; never a production secret). " +
  "If production is genuinely needed, stop and ask Amelia to run it herself.";

/** Production backends a command may not call, by URL. */
const PROD_URL = [
  /cookpilot-bbecb\.cloudfunctions\.net/i,
  /-gxip6bzrkq-[a-z]+\.a\.run\.app/i, // production Cloud Run (lib/environmentGuard.mjs)
  /(?:^|[\s"'=/])(?:www\.)?recipeprinter\.com\/api\//i,
];

/** A program that can make a network request. A URL in a grep, sed or git command is only text. */
const NETWORK_CAPABLE = /\b(?:curl|wget|https?ie|xh|node|npx|tsx|ts-node|deno|bun|python3?|ruby|perl|playwright)\b|\bgcloud\s+functions\s+call\b/;

/** A production backend reached through a variable: `us-central1-$env.cloudfunctions.net` with the project named elsewhere. */
const TEMPLATED_FUNCTION_URL = /\$\{?\w+\}?\.cloudfunctions\.net|cloudfunctions\.net\/\$/i;

/** Reading a production secret. */
const SECRET_READ = /secrets\s+versions\s+access|functions:secrets:access|functions:config:get|secretmanager\.googleapis\.com/i;

/** Lifting a production key out of a local env file. */
const ENV_FILE = /(?:\.env\.local|\.env\.production|functions\/\.env)\b/;
const PROD_KEY_NAME = /\b(?:RECIPEPRINTER_PARSER_SECRET|OPENAI_API_KEY|OPENAI_KEY|SCRAPER_?API_?KEY|SCRAPERAPI_KEY|REVENUECAT_V2_SECRET_KEY|REVENUECAT_SECRET)\b/;

/** The sanctioned production commands (CookPilot release process; the monitor's checks). */
const SANCTIONED = [
  /(?:^|[\s/])deploy-parser\.sh\s+--deploy\b/,
  /(?:^|[\s/])parser-release-check\.sh\s+--production\b/,
  /(?:^|[\s/])rollback-parser\.sh\b/,
  /(?:^|[\s/])deploy-functions\.sh\s+\S+\s+--deploy\b/,
  /(?:^|[\s/])checks\/(?:import|export|signin|purchase)\.mjs\b/,
];

const NAVIGATION_TOOLS = new Set([
  "mcp__claude-in-chrome__navigate",
  "mcp__claude-in-chrome__tabs_create_mcp",
  "mcp__Claude_Browser__navigate",
  "mcp__Claude_Browser__preview_start",
  "mcp__Claude_Browser__tabs_create",
]);

/** @param {string} command */
function bashDecision(command) {
  const mentionsProd = command.includes(PROD_PROJECT);
  if (SECRET_READ.test(command) && mentionsProd) {
    return deny(`reads a production secret (${PROD_PROJECT}).`);
  }
  if (NETWORK_CAPABLE.test(command) && PROD_URL.some((pattern) => pattern.test(command))) {
    return deny("calls a production import, parsing or API endpoint.");
  }
  if (mentionsProd && TEMPLATED_FUNCTION_URL.test(command)) {
    return deny(`builds a production function URL from a variable (${PROD_PROJECT}).`);
  }
  if (ENV_FILE.test(command) && PROD_KEY_NAME.test(command)) {
    return deny("reads a secret key out of a local env file, which on this Mac may hold production values.");
  }
  if (SANCTIONED.some((pattern) => pattern.test(command))) {
    return {
      decision: "ask",
      reason:
        "This is a sanctioned production command (deploy, post-deploy smoke, rollback or monitor check). " +
        "It runs against production only with Amelia's yes for this run.",
    };
  }
  return { decision: "allow" };
}

/** @param {unknown} url */
function navigationDecision(url) {
  if (typeof url !== "string" || !url.trim()) return { decision: "allow" };
  let host;
  try {
    host = new URL(/^[a-z]+:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
  } catch {
    return { decision: "allow" };
  }
  if (host === "recipeprinter.com" || host === "www.recipeprinter.com") {
    return {
      decision: "ask",
      reason:
        "Opening production recipeprinter.com stores a PostHog person and can write customer-visible data and bill imports. " +
        "Use https://staging.recipeprinter.com or localhost unless Amelia approves this visit.",
    };
  }
  return { decision: "allow" };
}

/** @param {string} what */
function deny(what) {
  return { decision: "deny", reason: `Production guard: this command ${what} ${STAGING_HINT}` };
}

/**
 * @param {{ tool_name?: string, tool_input?: Record<string, unknown> }} input the hook's stdin
 * @returns {{ decision: "allow" | "ask" | "deny", reason?: string }}
 */
export function decide(input) {
  const tool = input?.tool_name ?? "";
  if (tool === "Bash") return bashDecision(String(input.tool_input?.command ?? ""));
  if (NAVIGATION_TOOLS.has(tool)) return navigationDecision(input.tool_input?.url);
  return { decision: "allow" };
}

// Run as the hook: read the call from stdin, answer in PreToolUse's JSON.
if (import.meta.url === `file://${process.argv[1]}`) {
  let raw = "";
  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk) => (raw += chunk));
  process.stdin.on("end", () => {
    let result = { decision: "allow" };
    try {
      result = decide(JSON.parse(raw));
    } catch {
      // Unreadable input: stay out of the way rather than block every command.
    }
    if (result.decision === "allow") process.exit(0);
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: {
          hookEventName: "PreToolUse",
          permissionDecision: result.decision,
          permissionDecisionReason: result.reason,
        },
      }),
    );
    process.exit(0);
  });
}
