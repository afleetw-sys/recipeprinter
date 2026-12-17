import { NextResponse } from "next/server";
import {
  bearerToken,
  cookbookAccessConfigured,
  hasCookbookUnlock,
  mayDownloadCookbook,
  projectIdFromPayload,
  checkIdToken,
} from "@/lib/server/cookbookAccess";
import { activeEntitlements } from "@/lib/server/printPass";
import { callerKey, rateLimit } from "@/lib/server/rateLimit";
import { randomUUID } from "node:crypto";

export const runtime = "nodejs";
// A cookbook is dozens of pages and the renderer cold-starts Chromium, so the
// default function timeout is not enough. Vercel caps this by plan; if a very
// large book ever exceeds it the client surfaces the failure rather than
// silently handing back a truncated file.
export const maxDuration = 300;

/**
 * Renders a cookbook to PDF, for the person who bought it.
 *
 * This route used to check nothing at all. It kept `RECIPEPRINTER_PDF_AUTH` off
 * the client, which is necessary but was mistaken for sufficient: keeping the
 * secret private is not the same as keeping the endpoint private. Anyone able
 * to form a POST got the paid renderer, which made it simultaneously the
 * cheapest way around the $19.99 paywall and an uncapped way to spend 300
 * seconds of Chromium per request on someone else's bill.
 *
 * Three gates now, cheapest first:
 *
 *   1. rate limit — before any work, and before any network call
 *   2. identity — a real Firebase ID token, verified against Google
 *   3. entitlement — an unlock document for THIS book, owned by THAT account
 *
 * Step 3 is trustworthy because of work already done: `firestore.rules` denies
 * every client write to `cookbookUnlocks`, so the document can only have come
 * from the RevenueCat webhook. Nobody can mint themselves one.
 */

// Generous enough that nobody legitimate meets it: a hardcover export is two
// renders (interior + cover wrap), and trying both formats is four. Ten leaves
// room to retry a failure and still not be the reason a book didn't arrive.
const EXPORT_LIMIT = 10;
const EXPORT_WINDOW_MS = 10 * 60 * 1000;

/**
 * How long the renderer gets, start to finish.
 *
 * Without one, `fetch` here has no deadline at all: a renderer that accepts the
 * connection and then hangs held this function open until Vercel killed it at
 * `maxDuration`, which is 300 seconds of a function doing nothing but waiting,
 * billed, and ending in an opaque FUNCTION_INVOCATION_TIMEOUT rather than
 * anything a cook could read.
 *
 * Deliberately generous rather than tuned. The renderer's own gates cap a real
 * render well below this — 45s to reach `/export`, 45s for the export-ready
 * signal, then the PDF itself — so nothing that was going to succeed is inside
 * this window. The budget covers streaming the finished file back too, since
 * the clock starts at the request rather than at the response headers.
 *
 * Cut it when the logs say where real renders actually land, not before.
 */
const RENDERER_TIMEOUT_MS = 240_000;

function jsonError(error: string, status: number, extra?: Record<string, unknown>) {
  return NextResponse.json({ error, ...extra }, { status });
}

/**
 * The book id inside a raw request body.
 *
 * Parsed inside this function rather than in the handler so the decoded object
 * is unreachable the moment it returns. The payload is the whole cookbook, and
 * keeping its parse alive next to the raw string for the length of a render
 * doubles this function's peak memory to hold one id.
 *
 * Three answers, not two: `undefined` for a body that is not JSON at all, and
 * `null` for JSON that names no cookbook. The caller reports them differently —
 * one is a malformed request, the other is a well-formed request for nothing.
 */
function projectIdFromBody(rawBody: string): string | null | undefined {
  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return undefined;
  }
  return projectIdFromPayload(payload);
}

const EXPORT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** What a cook reads when the renderer failed, by the renderer's status. */
function renderFailureCopy(rendererStatus: number | undefined): string {
  return rendererStatus === 422
    ? "Some cookbook photos couldn't be loaded, so we stopped instead of downloading an incomplete book. Check your connection and try again."
    : "The cookbook couldn't be rendered.";
}

export async function POST(request: Request) {
  // The page's own id for this render, when it sent one, so a page whose wait
  // was cut short can read the result back (GET below).
  const suppliedExportId = request.headers.get("x-export-id") ?? "";
  const requestId = EXPORT_ID.test(suppliedExportId) ? suppliedExportId.toLowerCase() : randomUUID();
  const limit = rateLimit(`cookbook-pdf:${callerKey(request)}`, EXPORT_LIMIT, EXPORT_WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "That's a lot of exports at once. Wait a moment and try again." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  const endpoint = process.env.RECIPEPRINTER_PDF_URL?.trim();
  const secret = process.env.RECIPEPRINTER_PDF_AUTH?.trim();
  if (!endpoint || !secret) {
    // Not configured is a deployment state, not a user mistake — say so plainly
    // so it can't be mistaken for a broken cookbook.
    return jsonError("PDF export isn't configured on this deployment.", 503);
  }

  // Refusing to render is the only safe answer when entitlement can't be
  // checked. Rendering anyway would restore exactly the hole this closes.
  if (!cookbookAccessConfigured()) {
    return jsonError("PDF export isn't configured on this deployment.", 503);
  }

  // Read once, as text, and forward that same text below.
  //
  // This used to be `request.json()` and then `JSON.stringify(payload)` on the
  // way out, which is three full passes over a body that runs to several
  // megabytes on a real cookbook — decode, parse, re-serialize — and holds the
  // decoded object and a second copy of the string alive at the same time. The
  // only fact this route needs from the payload is one id; the renderer wants
  // the bytes exactly as they arrived.
  let rawBody: string;
  try {
    rawBody = await request.text();
  } catch {
    return jsonError("Malformed request.", 400);
  }

  const bookProjectId = projectIdFromBody(rawBody);
  if (bookProjectId === undefined) {
    return jsonError("Malformed request.", 400);
  }
  if (!bookProjectId) {
    return jsonError("That request didn't name a cookbook.", 400);
  }

  const idToken = bearerToken(request);
  if (!idToken) {
    // `needsAuth` lets the client offer an account button instead of an error;
    // `needsAccount` picks between "create one" and "sign back in".
    //
    // Copy note: this deliberately does not explain where the purchase is kept
    // or why an account is what proves it. That is our storage model, not
    // something a customer should have to understand to download the book they
    // paid for. The sign-in dialog itself says why ("Save your recipes and purchases").
    return jsonError("Create a free account to download your cookbook.", 401, {
      needsAuth: true,
      needsAccount: true,
    });
  }

  const check = await checkIdToken(idToken);
  if (!check.ok && check.kind === "unavailable") {
    // We couldn't ask Google, which says nothing about whether this person is
    // signed in. Telling them they were signed out sent a signed-in customer to
    // a sign-in button that had nothing to do.
    // Local development also gets Google's reason on the screen, so a failure
    // can be read off the dialog instead of dug out of a terminal. Never sent
    // from a production build.
    const detail = process.env.NODE_ENV === "development" ? ` (dev: ${check.reason})` : "";
    return jsonError(
      `We couldn't confirm your sign-in just now. Try again in a moment.${detail}`,
      503,
    );
  }
  if (!check.ok) {
    return jsonError("You've been signed out. Sign in again to download your cookbook.", 401, {
      needsAuth: true,
      needsAccount: false,
    });
  }
  const uid = check.uid;

  let unlocked: boolean;
  try {
    unlocked = await mayDownloadCookbook({
      bookUnlocked: () => hasCookbookUnlock(uid, bookProjectId, idToken),
      entitlementIds: async () => (await activeEntitlements(uid, idToken)).ent,
    });
  } catch (error) {
    // Couldn't ask. That is not the same as "no", and a paying customer must
    // never be told their purchase doesn't exist because a lookup failed.
    console.warn("cookbook-pdf: could not check entitlement", error);
    return jsonError("We couldn't confirm your purchase just now. Try again in a moment.", 503);
  }

  if (!unlocked) {
    // Names the likeliest cause and what to do about it. The common way to see
    // this is buying with one email and signing in with another.
    return jsonError(
      "We couldn't find this cookbook on your account. If you bought it with a different email, sign in with that one.",
      403,
      { needsAuth: true, needsAccount: false },
    );
  }

  let response: Response;
  const startedAt = Date.now();
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: secret,
        "x-recipeprinter-request-id": requestId,
      },
      // The bytes as they arrived, not a re-serialization of them.
      body: rawBody,
      signal: AbortSignal.timeout(RENDERER_TIMEOUT_MS),
    });
  } catch (error) {
    // A timeout is the renderer taking too long, which is a different thing to
    // say than "it didn't respond" — and the only one of the two where trying
    // again has any reason to go differently.
    if (error instanceof Error && error.name === "TimeoutError") {
      console.warn(`cookbook-pdf: renderer timed out requestId=${requestId} ms=${Date.now() - startedAt}`);
      return jsonError("The cookbook took too long to render. Try again in a moment.", 504);
    }
    console.warn(`cookbook-pdf: renderer unreachable requestId=${requestId}`, error);
    // Locally this almost always means the second server was never started:
    // the app is up on :3000 but nothing is listening at RECIPEPRINTER_PDF_URL.
    const devDetail =
      process.env.NODE_ENV === "development"
        ? ` (dev: nothing answered at ${endpoint}. Run \`npm run pdf:dev\` in a second terminal.)`
        : "";
    return jsonError(`The cookbook renderer didn't respond.${devDetail}`, 502);
  }

  if (!response.ok) {
    // The renderer's own body says what actually went wrong (a Puppeteer
    // error, a validation message) — this used to be thrown away, logging
    // only the status, so every failure here read as "renderer failed 502"
    // and finding out more meant going to look at the renderer's own logs by
    // hand. Never shown to the cook as-is: it's Chromium/Puppeteer text, not
    // copy anyone wrote for a reader.
    const detail = await response.text().catch(() => "");
    console.warn(`cookbook-pdf: renderer failed requestId=${requestId} status=${response.status} body=${detail.slice(0, 2000)}`);
    if (response.status === 422) return jsonError(renderFailureCopy(422), 502);
    const devDetail = process.env.NODE_ENV === "development" && detail ? ` (dev: ${detail})` : "";
    return jsonError(`${renderFailureCopy(response.status)}${devDetail}`, 502);
  }

  // The renderer no longer streams the PDF back in this response — Cloud Run
  // caps a single HTTP response well below what a large hardcover interior
  // can run to (a real 288-page book came out at 490MB, and that ceiling
  // isn't something either side can configure away), so it uploads the
  // finished file to Storage and hands back a URL instead. The browser
  // fetches that URL directly (lib/cookbookPdfExport.ts) — Storage has no
  // such response-size limit, and critically, this route is never in that
  // path either, so it cannot reintroduce the same ceiling one hop later.
  let body: {downloadUrl?: unknown; pageCount?: unknown};
  try {
    body = await response.json();
  } catch {
    console.warn(`cookbook-pdf: renderer returned unparseable JSON requestId=${requestId}`);
    return jsonError("We couldn't finish your cookbook PDF. Try again in a moment.", 502);
  }
  const downloadUrl = body.downloadUrl;
  const pageCount = body.pageCount;
  if (
    typeof downloadUrl !== "string" ||
    !downloadUrl ||
    typeof pageCount !== "number" ||
    !Number.isSafeInteger(pageCount) ||
    pageCount < 1
  ) {
    console.warn(
      `cookbook-pdf: renderer returned an invalid success requestId=${requestId} body=${JSON.stringify(body).slice(0, 500)}`,
    );
    return jsonError("We couldn't finish your cookbook PDF. Try again in a moment.", 502);
  }

  // A successful render used to log nothing at all — every failure was
  // traceable but a SLOW success (a cold container, a large book) left no
  // record anywhere to tell the two apart after the fact.
  console.log(
    `cookbook-pdf: rendered requestId=${requestId} ms=${Date.now() - startedAt} pageCount=${pageCount}`,
  );

  return NextResponse.json(
    {downloadUrl, pageCount},
    {status: 200, headers: {"cache-control": "no-store"}},
  );
}

const STATUS_LIMIT = 300;
const STATUS_TIMEOUT_MS = 20_000;

/**
 * How a render is going, by the id the page gave it.
 *
 * A large book renders for minutes, and a phone drops the page's connection
 * seconds after the cook switches apps (2026-12-16: the renderer finished
 * Maggie's book two minutes after her page said it had failed). The renderer
 * carries on and records the outcome under the export id; the page asks here
 * once it is back. Signed in only, like the render itself. The id is a random
 * UUID only that page ever held, so knowing it is what proves the export is
 * yours, the same way the download URL's token does.
 */
export async function GET(request: Request) {
  const limit = rateLimit(`cookbook-pdf-status:${callerKey(request)}`, STATUS_LIMIT, EXPORT_WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }
  const exportId = new URL(request.url).searchParams.get("exportId") ?? "";
  if (!EXPORT_ID.test(exportId)) return jsonError("Malformed request.", 400);

  const endpoint = process.env.RECIPEPRINTER_PDF_URL?.trim();
  const secret = process.env.RECIPEPRINTER_PDF_AUTH?.trim();
  if (!endpoint || !secret) return jsonError("PDF export isn't configured on this deployment.", 503);

  const idToken = bearerToken(request);
  if (!idToken) return jsonError("Sign in to download your cookbook.", 401);
  const check = await checkIdToken(idToken);
  if (!check.ok) return jsonError("We couldn't confirm your sign-in just now.", check.kind === "unavailable" ? 503 : 401);

  let response: Response;
  try {
    const url = new URL(endpoint);
    url.searchParams.set("status", exportId.toLowerCase());
    response = await fetch(url, {
      headers: { authorization: secret },
      signal: AbortSignal.timeout(STATUS_TIMEOUT_MS),
    });
  } catch (error) {
    console.warn(`cookbook-pdf: status unreachable requestId=${exportId}`, error);
    return jsonError("The cookbook renderer didn't respond.", 502);
  }
  const noStore = { headers: { "cache-control": "no-store" } };
  if (response.status === 404) return NextResponse.json({ state: "missing" }, noStore);
  if (!response.ok) {
    console.warn(`cookbook-pdf: status read failed requestId=${exportId} status=${response.status}`);
    return jsonError("The cookbook renderer didn't respond.", 502);
  }
  const status = (await response.json().catch(() => null)) as
    | { state?: unknown; downloadUrl?: unknown; pageCount?: unknown; status?: unknown }
    | null;
  if (status?.state === "rendering") return NextResponse.json({ state: "rendering" }, noStore);
  if (status?.state === "failed") {
    const rendererStatus = typeof status.status === "number" ? status.status : undefined;
    return NextResponse.json({ state: "failed", error: renderFailureCopy(rendererStatus) }, noStore);
  }
  if (
    status?.state === "done" &&
    typeof status.downloadUrl === "string" &&
    status.downloadUrl &&
    typeof status.pageCount === "number" &&
    Number.isSafeInteger(status.pageCount) &&
    status.pageCount >= 1
  ) {
    return NextResponse.json({ state: "done", downloadUrl: status.downloadUrl, pageCount: status.pageCount }, noStore);
  }
  console.warn(`cookbook-pdf: status unreadable requestId=${exportId}`);
  return jsonError("The cookbook renderer didn't respond.", 502);
}
