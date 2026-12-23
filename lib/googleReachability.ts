import { errorParts } from "@/lib/friendlyErrors";
import { track } from "@/lib/analytics";

/**
 * Whether this browser's connection lets our site through but blocks Google.
 *
 * Our pages come from Vercel. Everything else, signing in, imports, the import
 * meter, saving and photos, runs on Google (Firebase Auth, CookPilot's
 * functions, Firebase Storage). A VPN, firewall or network filter that blocks
 * Google leaves the site looking fine while every one of those fails. On
 * 2026-12-21 a visitor on such a connection tried two photo imports, a text
 * import, a Pro checkout and Google sign-in over eight hours; not one request
 * reached Google, and each failure said "Something went wrong on our end".
 *
 * One rule tells that apart from an outage of ours: our own site answers and a
 * Google host that isn't CookPilot (Firebase's sign-in API) doesn't. When only
 * CookPilot's functions fail (Google turned them away on 2026-10-22), the
 * sign-in API still answers and the fault stays ours.
 *
 * Checked only after a Google call failed at the network level, never on page
 * load. Once found it holds until the page is reloaded, which is what the
 * notice asks for.
 */

const OWN_SITE_PROBE_MS = 3000;
const GOOGLE_PROBE_MS = 6000;
/** Firebase Auth's API host. Any answer at all, even a 404, means it's reachable. */
const GOOGLE_PROBE_URL = "https://identitytoolkit.googleapis.com/";

let blocked = false;
let checking: Promise<boolean> | null = null;
const listeners = new Set<() => void>();

/** True once a check found our site reachable and Google not. */
export function connectionBlocksGoogle(): boolean {
  return blocked;
}

export function subscribeConnectionBlock(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Whether this site's own static favicon still loads, uncached. Never throws. */
export async function ownSiteAnswers(): Promise<boolean> {
  return answers("/favicon.ico", { method: "HEAD", cache: "no-store" }, OWN_SITE_PROBE_MS, (response) => response.ok);
}

/** Whether Google's sign-in API answers this browser at all. Never throws. */
async function googleAnswers(): Promise<boolean> {
  // no-cors: the answer is opaque, but it arriving at all is the whole question.
  return answers(GOOGLE_PROBE_URL, { mode: "no-cors", cache: "no-store" }, GOOGLE_PROBE_MS, () => true);
}

async function answers(
  url: string,
  init: RequestInit,
  ms: number,
  ok: (response: Response) => boolean,
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return ok(await fetch(url, { ...init, signal: controller.signal }));
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Runs the check (once at a time) and returns whether Google is blocked. A
 * check that finds it blocked tells the notice and records it, once per page.
 */
export function checkConnectionBlocksGoogle(): Promise<boolean> {
  if (blocked) return Promise.resolve(true);
  checking ??= (async () => {
    try {
      const [own, google] = await Promise.all([ownSiteAnswers(), googleAnswers()]);
      if (own && !google && !blocked) {
        blocked = true;
        track("connection_blocks_google", {});
        for (const listener of listeners) listener();
      }
      return blocked;
    } finally {
      checking = null;
    }
  })();
  return checking;
}

/**
 * A Google call failed: check the connection when it failed for want of an
 * answer, not because Google refused it. Never throws, never waits.
 */
export function noteGoogleFailure(err: unknown): void {
  if (!failedForNoAnswer(err)) return;
  void checkConnectionBlocksGoogle();
}

/**
 * What the Firebase SDKs throw when a request got no answer: a callable's
 * status 0 ("internal [0]", or the bare word before the SDK added the status),
 * Auth's `network-request-failed`, Storage's retry limit, and a plain fetch's
 * TypeError. A function that crashed answers "INTERNAL", uppercase, and is not
 * this.
 */
export function failedForNoAnswer(err: unknown): boolean {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const { code } = errorParts(err);
  if (code.includes("internal")) return /^internal(?: \[0\])?$/.test(raw);
  if (code.includes("network-request-failed") || code.includes("retry-limit-exceeded")) return true;
  return !code && err instanceof TypeError && /fetch|network|load failed/i.test(raw);
}

/** For tests: forget what an earlier check found. */
export function resetConnectionBlockForTests(): void {
  blocked = false;
  checking = null;
  listeners.clear();
}
