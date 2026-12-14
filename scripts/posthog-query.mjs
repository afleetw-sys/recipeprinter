/**
 * Read-only PostHog HogQL for the report scripts (reliability-report,
 * pricing-report). Reads POSTHOG_PERSONAL_API_KEY from the environment, else
 * from the macOS Keychain (service `posthog-personal-api-key`), else from
 * .env.local for an older checkout. Local `.env.local` files hold no production
 * values (docs/environments.md), so the Keychain is where this read-only key
 * lives. Only SELECTs: it never writes, never loads the site, and creates no
 * person, so it can't touch production analytics.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

export const KEYCHAIN_SERVICE = "posthog-personal-api-key";

function fromKeychain() {
  if (process.platform !== "darwin") return null;
  try {
    const key = execFileSync("security", ["find-generic-password", "-s", KEYCHAIN_SERVICE, "-w"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    return key || null;
  } catch {
    return null;
  }
}

function apiKey() {
  // Set, even to nothing, is the answer: an empty value means "no key", so a
  // test (or anyone) can turn the Keychain and .env.local off.
  if (process.env.POSTHOG_PERSONAL_API_KEY !== undefined) return process.env.POSTHOG_PERSONAL_API_KEY.trim() || null;
  const stored = fromKeychain();
  if (stored) return stored;
  if (!existsSync(".env.local")) return null;
  const line = readFileSync(".env.local", "utf8")
    .split("\n")
    .find((entry) => entry.startsWith("POSTHOG_PERSONAL_API_KEY="));
  return line ? line.slice(line.indexOf("=") + 1).trim().replace(/^"|"$/g, "") : null;
}

/**
 * Rows for a HogQL query. Throws, never returns an empty result, when the key
 * is missing or PostHog doesn't answer with rows, so a report can't print an
 * empty table that reads as "nothing went wrong".
 */
export async function hogql(query) {
  const key = apiKey();
  if (!key) throw new Error(`POSTHOG_PERSONAL_API_KEY isn't set (environment, Keychain service "${KEYCHAIN_SERVICE}", or .env.local).`);
  const response = await fetch("https://us.posthog.com/api/projects/@current/query/", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ query: { kind: "HogQLQuery", query } }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(body?.results)) throw new Error(`PostHog said ${response.status}: ${JSON.stringify(body).slice(0, 300)}`);
  return body.results;
}

/** Days from the command line (1 to 90, default 7). */
export function daysArg(arg = process.argv[2]) {
  return Math.max(1, Math.min(90, Math.floor(Number(arg)) || 7));
}

/** "4.2% of 120 saves", or null when there was nothing to fail. */
export function failureRate(failed, succeeded, noun) {
  const total = Number(failed ?? 0) + Number(succeeded ?? 0);
  if (!(total > 0)) return null;
  return `${((100 * Number(failed ?? 0)) / total).toFixed(1)}% of ${total} ${noun}`;
}

/** A markdown table, `|` in values made safe. */
export function table(headers, rows) {
  const cell = (value) => String(value ?? "-").replace(/\|/g, "/");
  console.log(`| ${headers.join(" | ")} |\n|${headers.map(() => "---").join("|")}|`);
  for (const row of rows) console.log(`| ${row.map(cell).join(" | ")} |`);
}
