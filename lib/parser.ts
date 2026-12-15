"use client";

// The browser's import client, not a recipe parser: it sends a link or photo
// to /api/parse and turns the answer into queue items. Reading a page is
// CookPilot's job (CLAUDE.md, "The parser lives in CookPilot"); a page that
// fails to import is fixed there, not here. The name predates that rule.

import { PARSE_ROUTE_BUDGET_MS } from "@/lib/importBudget";
import {
  adaptCookPilotRecipe,
  adaptCookPilotRecipes,
  cameFromALinkedPage,
  normalizeImportURL,
  sourceNotesFromResponse,
  sourceUrlFromResponse,
} from "@/lib/cookpilot";
import { OUR_SIDE_FAILURE_COPY, reasonedFailure, type ReasonedFailure } from "@/lib/importFailureReason";
import { BLOCKED_REMEDY, joinedLinksMessage, searchPageMessage, unwrapRedirectUrl } from "@/lib/importUrl";
import { errorParts } from "@/lib/friendlyErrors";
import { anonymousOwnerId } from "@/lib/anonymousOwner";
import type { ImportFailureCode } from "@/lib/analytics";
import { BOOK_PHOTOS_PAUSED_MESSAGE, imageFairUseDetails, imageFairUseMessage, imageLimitDetails, imageLimitMessage } from "@/lib/imageImportQuota";
import { noteImportTiming, routeTimingFrom } from "@/lib/importTiming";
import type { BotWallVendor, ParseResponse, Recipe } from "@/types/recipe";

interface LocalParseOutcome {
  recipes: Recipe[] | null;
  error?: string;
  status?: number;
  /** The route already ran CookPilot's full parser and it found nothing — see
      `ParseError.parserExhausted`. */
  parserExhausted?: boolean;
  /** The route turned us away to protect the parser budget — see
      `ParseError.rateLimited`. */
  rateLimited?: boolean;
  /** The route's own verdict, which beats guessing from the status. */
  failure?: ImportFailureCode;
  /** Which wall the route fingerprinted, if it fingerprinted one. */
  meta?: ImportErrorMeta;
}

/**
 * What we know about a failure beyond its bucket.
 *
 * Rides on the `ImportError` so `recipe_import_failed` can carry it without the
 * queue having to re-derive anything (the queue spreads it into the event).
 */
export interface ImportErrorMeta {
  /** Only ever set by the route, the one place that sees the actual response
      headers and body. */
  botVendor?: BotWallVendor;
  /** The raw `code: message` of the error we translated, truncated. The
      ImportError's own message is copy for the cook, so without this an event
      can't say whether the connection dropped or the function crashed. */
  errorDetail?: string;
  /** The cause CookPilot named, when it named one: what a caller can act on
      (a `pdf-not-supported` link is read as a PDF instead). */
  cookPilotReason?: string;
}

/**
 * An import failure that already knows which bucket it belongs in, so the
 * queue can report it to analytics without re-guessing from the message. The
 * message stays user-facing; `code` is for us.
 */
export class ImportError extends Error {
  /** Whether getting Pro would get past this failure, so the failed card may
      offer it: only the hourly photo limit, on the free plan, outside a
      cookbook (see `parseImages`). */
  readonly offersPro: boolean;
  constructor(
    message: string,
    readonly code: ImportFailureCode = "unknown",
    readonly meta?: ImportErrorMeta,
    opts?: { offersPro?: boolean },
  ) {
    super(message);
    this.name = "ImportError";
    this.offersPro = opts?.offersPro === true;
  }
}

// A logged-out visitor has no Firebase user, so the CookPilot parser callables
// (which rate-limit per caller) can't key on a uid. We attach the stable
// browser-owned anonymousOwnerId as `rpAnonId` so each visitor gets their own
// server-side quota without a Firebase Auth account ever being created. Signed-in
// callers still authenticate normally — the backend prefers the uid and ignores
// this field. Best-effort: if the id can't be read, we send the payload as-is and
// the backend falls back to its shared public bucket rather than failing.
export function withAnonId(data: unknown): unknown {
  if (!data || typeof data !== "object" || Array.isArray(data)) return data;
  try {
    return { ...(data as Record<string, unknown>), rpAnonId: anonymousOwnerId() };
  } catch {
    return data;
  }
}

/**
 * @param signal The import's deadline, when it has one. A callable can't be
 *   cancelled once sent, so all this can do is not send the second one.
 */
export async function callCookPilotParser(
  name: string,
  data: unknown,
  signal?: AbortSignal,
): Promise<unknown> {
  const [{ httpsCallable }, { getFns }] = await Promise.all([
    import("firebase/functions"),
    import("@/lib/firebase/functions"),
  ]);

  const timeout = CALLABLE_TIMEOUT_MS[name];
  const callable = httpsCallable(getFns(), name, timeout ? { timeout } : undefined);
  const payload = withAnonId(data);
  try {
    return (await callable(payload)).data;
  } catch (err) {
    if (errorParts(err).code.includes("unauthenticated") && (await appCheckFails())) {
      throw new SecurityCheckFailed(err);
    }
    // A phone dropping signal for a moment is the usual cause, and the second
    // try usually lands. Once only: anything that fails twice is worth telling
    // the cook about, not hiding behind more waiting.
    if (!isDroppedConnection(err)) throw err;
    await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_DROP_MS));
    if (signal?.aborted) throw err;
    try {
      return (await callable(payload)).data;
    } catch (again) {
      if (isDroppedConnection(again) && (await ownSiteAnswers())) throw new ParserUnreachable(again);
      throw again;
    }
  }
}

const RETRY_AFTER_DROP_MS = 1500;

/**
 * Callables that run longer than the SDK's 70-second default wait. CookPilot's
 * `parseRecipeFromImages` may take 180 seconds (IMAGE_FUNCTION_TIMEOUT_SECONDS):
 * a scanned PDF of three dense pages takes about two minutes to read. Waiting
 * a little longer than that means the page hears CookPilot's own answer,
 * including its "took too long" reason, instead of giving up first.
 */
const CALLABLE_TIMEOUT_MS: Record<string, number> = {
  parseRecipeFromImages: 185_000,
};

/**
 * A 401 from a browser that can't get an App Check token. When reCAPTCHA fails
 * on the cook's connection (a VPN or blocker, on 2026-10-22), the Functions SDK
 * sends the call without the App Check header and CookPilot refuses it. The
 * page can't see why from the 401 alone, but it can ask App Check: a token it
 * can't get now is one it couldn't get a moment ago. A 401 with a working token
 * is something else and stays "on our end".
 */
class SecurityCheckFailed extends Error {
  readonly code: string;
  constructor(cause: unknown) {
    const { code, message } = errorParts(cause);
    super(`${message} (no App Check token)`);
    this.code = code;
  }
}

/** Whether App Check can't produce a token for this browser. Never throws. */
async function appCheckFails(): Promise<boolean> {
  try {
    const [{ getToken }, { currentAppCheck }] = await Promise.all([
      import("firebase/app-check"),
      import("@/lib/firebase/appCheck"),
    ]);
    const appCheck = currentAppCheck();
    if (!appCheck) return false;
    await getToken(appCheck);
    return false;
  } catch {
    return true;
  }
}

/**
 * A callable that got no answer twice while our own site answered fine: the
 * fault is between us and CookPilot, not in the cook's signal.
 *
 * The page can't tell these apart from the error alone. On 2026-10-22 Google
 * refused every request to CookPilot's functions for an hour, preflights
 * included, and a refused preflight reaches the page exactly as no signal
 * does. So it read "check your signal" to cooks on working connections.
 */
class ParserUnreachable extends Error {
  readonly code: string;
  constructor(cause: unknown) {
    const { code, message } = errorParts(cause);
    super(`${message} (own site reachable)`);
    this.code = code;
  }
}

const OWN_SITE_PROBE_MS = 3000;

/** Whether this site's own static favicon still loads, uncached. Never throws. */
async function ownSiteAnswers(): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OWN_SITE_PROBE_MS);
  try {
    const response = await fetch("/favicon.ico", { method: "HEAD", cache: "no-store", signal: controller.signal });
    return response.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * How long a link import may take, start to finish, once the meter has
 * answered. One limit for the whole thing rather than one per request: the
 * `/api/parse` fetch had none of its own, and the callable behind it allows
 * 70 seconds, twice, and only starts counting once App Check has a token. Added
 * together the spinner could stay up for about four minutes, long past the
 * point anyone waits. They reloaded instead, and the reload reported an
 * interrupted import, which told them nothing and told us less.
 *
 * The route's own budget plus the trip back: at 75 s it used to give up while
 * the route could still answer at 85 s (M3).
 */
export const URL_IMPORT_DEADLINE_MS = PARSE_ROUTE_BUDGET_MS + 3_000;

function tookTooLong(meta?: ImportErrorMeta): ImportError {
  return new ImportError(
    "That took too long, so we stopped. Try it again, or paste the recipe text or upload a photo instead.",
    "timeout",
    meta,
  );
}

/**
 * The SDK's answer when its fetch never got a response: status 0, which it
 * reports as code `internal` with the lowercase message "internal [0]" (the
 * SDK appends the HTTP status; older versions sent the bare word). A phone
 * losing signal mid-upload, or Safari suspending the tab while the cook picks
 * the next photo, lands here. A function that actually crashed answers
 * {status: "INTERNAL"} and arrives UPPERCASE ("INTERNAL [500]"), so it is not this.
 */
function isDroppedConnection(err: unknown): boolean {
  const { code, message } = errorParts(err);
  return code.includes("internal") && /^internal(?: \[0\])?$/.test(message);
}

/**
 * @param fallback     Copy for a failure we cannot explain (backend, unknown).
 * @param noRecipeCopy Copy for the one case we CAN explain: the parser read the
 *   input and found no recipe in it. Defaults to `fallback` so a caller with
 *   nothing more specific to say behaves exactly as before.
 *
 * These were one string. That made every "no recipe here" message double as the
 * message for a backend outage, so advice that only makes sense for the first
 * (how to lay the text out) was also shown to someone whose App Check token had
 * failed, who has nothing to fix and no reason to retype anything.
 */
function friendlyError(
  err: unknown,
  fallback: string,
  noRecipeCopy: string = fallback,
  unavailableCopy: string = UNAVAILABLE_COPY,
): ImportError {
  // A failure that already carries a code (e.g. our own "no recipe found")
  // keeps it — don't relabel it as unknown on the way out.
  if (err instanceof ImportError) return err;
  const { code, message } = errorParts(err);
  // CookPilot named the cause and wrote the sentence: that is the message,
  // whatever the code, on every import path (a paste too long to read once said
  // "try again"). The hourly photo limit also carries a reason, but its own
  // copy says how many and when they come back, so it keeps that.
  const explained = imageLimitDetails(err) ? null : callableReason(err);
  if (explained) {
    return new ImportError(explained.message, explained.failure, {
      errorDetail: `${code || "no-code"} ${explained.reason}`.slice(0, 160),
      cookPilotReason: explained.reason,
    });
  }
  const friendly = classifyError(err, fallback, noRecipeCopy, unavailableCopy);
  const errorDetail = `${code || "no-code"}: ${message}`.slice(0, 160);
  return new ImportError(friendly.message, friendly.code, { ...friendly.meta, errorDetail });
}

/** An AI provider's own billing or quota refusal, in the wordings it has used. */
const UPSTREAM_BILLING =
  /exceeded your current quota|insufficient_quota|billing (hard )?limit|credit balance|out of credits?/i;

/** Our side failed, so there's nothing for the cook to change but the moment. */
const UNAVAILABLE_COPY = OUR_SIDE_FAILURE_COPY;

const SECURITY_CHECK_COPY =
  "This browser couldn't complete our security check, so the import didn't go through. " +
  "A VPN or content blocker can cause this. Try turning it off, then import again.";

function classifyError(
  err: unknown,
  fallback: string,
  noRecipeCopy: string,
  unavailableCopy: string,
): ImportError {

  // Firebase callables throw FunctionsError with a `.code` like "functions/...".
  // Shared with lib/friendlyErrors, which was reading a thrown value the same
  // way in its own private copy. Only the READING is shared: that module's
  // `isNetworkFailure` is deliberately not used here — see the note on it. The
  // branches below answer with an analytics bucket, not a sentence, and have to
  // keep `deadline-exceeded`, `unavailable` and `resource-exhausted` apart.
  const { code, message } = errorParts(err);

  // The CookPilot parser callables always throw a Firebase HttpsError with a
  // structured `code` — a far more reliable signal than the free-text message,
  // which varies per callable. Branch on the code FIRST so a real reason (rate
  // limit, bot-wall, no recipe) reaches the cook instead of being flattened
  // into the generic backend/unknown copy by the broad message regex below.

  // Per-caller hourly quota reached (e.g. "Image parsing limit of N per hour").
  // Fundamentally different from a bad input: waiting fixes it, and telling the
  // cook to re-shoot a perfectly good photo is actively wrong.
  // Pro and Studio's photo fair use: a daily pace, not a bad input or Pro.
  const fairUse = code.includes("resource-exhausted") ? imageFairUseDetails(err) : null;
  // Tagged so the failure event says it was fair use, not the hourly limit.
  if (fairUse) return new ImportError(imageFairUseMessage(fairUse), "rate_limited", { cookPilotReason: "image_fair_use_limit" });
  // Our AI provider out of credit or over its own limit (2026-12-13). It has
  // arrived as resource-exhausted, internal and unavailable, so it is matched
  // by wording before any code: as resource-exhausted it read as "try fewer
  // photos", as unavailable it could read as no recipe. Waiting is the fix.
  if (UPSTREAM_BILLING.test(message)) return new ImportError(unavailableCopy, "backend_unavailable");
  if (code.includes("resource-exhausted") && /limit|per hour/i.test(message)) {
    // The photo-import limit says how many the hour allowed and when it
    // resets, so the cook hears exactly that instead of "a little while".
    const imageLimit = imageLimitDetails(err);
    if (imageLimit) return new ImportError(imageLimitMessage(imageLimit), "rate_limited");
    return new ImportError(
      "That's a lot of imports in one hour. Try again in a few minutes.",
      "rate_limited",
    );
  }
  // Same code, different cause: transcription/extraction ran past the model's
  // output budget. The input was too much to read in one pass, not unreadable.
  if (code.includes("resource-exhausted")) {
    return new ImportError(
      "That was a lot to read at once. Try fewer photos, or one recipe at a time.",
      "too_large",
    );
  }
  // The source page is behind a bot challenge (Cloudflare, etc.) — we'll never
  // fetch it, so steer the cook to the paths that don't fetch.
  if (code.includes("failed-precondition") || /bot challenge/i.test(message)) {
    return new ImportError(BLOCKED_REMEDY, "blocked");
  }

  // CookPilot surfaces the source site's HTTP status when a fetch is refused.
  if (/HTTP\s*(401|402|403|429)/.test(message)) {
    return new ImportError(BLOCKED_REMEDY, "blocked");
  }
  if (/HTTP\s*404/.test(message)) {
    return new ImportError("We couldn't find that page. Check the link and try again.", "not_found");
  }
  if (err instanceof SecurityCheckFailed) {
    return new ImportError(SECURITY_CHECK_COPY, "security_check");
  }
  if (isAuthOrAppCheckError(err)) {
    return new ImportError(unavailableCopy, "backend_unavailable");
  }
  if (err instanceof ParserUnreachable) {
    return new ImportError(unavailableCopy, "backend_unavailable");
  }
  // Already retried once in callCookPilotParser. A crash falls through to the
  // backend branch below instead.
  if (isDroppedConnection(err)) {
    return new ImportError(
      "The connection dropped before we got an answer. Check your signal and try again.",
      "network",
    );
  }
  if (code.includes("deadline-exceeded")) {
    return new ImportError(
      "That website took too long to respond. Try again, or paste the recipe text instead.",
      "timeout",
    );
  }
  // The parser reached the input and simply found no recipe in it — the honest
  // "nothing to import" case. Keep the source-specific fallback copy (it tells
  // the cook what a good input looks like) but bucket it as no_recipe instead
  // of letting it drop through to `unknown`, so the dashboards count it right.
  // `unavailable` only counts here when its message is a no-recipe one (images
  // report "No readable recipe text found"); a bare fetch failure stays below.
  if (
    code.includes("not-found") ||
    (code.includes("unavailable") && /no (readable )?recipe|recipe (text|content)/i.test(message))
  ) {
    return new ImportError(noRecipeCopy, "no_recipe");
  }
  if (/firebase|functions\/|app check|appcheck|auth\/|permission-denied|internal|stack|api key/i.test(message)) {
    return new ImportError(unavailableCopy, "backend_unavailable");
  }
  // Provider exceptions may contain function names, status codes, or setup
  // details. Keep those in the logged exception; only approved copy reaches
  // the recipe queue.
  return new ImportError(fallback, "unknown");
}

function isAuthOrAppCheckError(err: unknown): boolean {
  const { code, message } = errorParts(err);
  return (
    code.includes("unauthenticated") ||
    code.includes("permission-denied") ||
    code.includes("app-check") ||
    code.includes("auth/") ||
    /app check|appcheck|auth\/|firebase isn't configured/i.test(message)
  );
}

async function parseUrlLocally(
  url: string,
  signal: AbortSignal,
  importId?: string,
): Promise<LocalParseOutcome> {
  try {
    const sentAt = performance.now();
    const response = await fetch("/api/parse", {
      method: "POST",
      // The import id lets CookPilot count how many `/api/parse` calls come
      // from this app, and so how many come from somewhere else
      // (docs/import-meter-plan.md, 1.2). Only an id, never anything about
      // the cook.
      headers: {
        "Content-Type": "application/json",
        ...(importId ? { "x-rp-import-id": importId } : {}),
      },
      body: JSON.stringify({ url }),
      signal,
    });
    // Timing only, for the import's event (lib/importTiming): taken as the
    // headers arrive, so a reply that isn't JSON (a platform 502) still counts.
    // It must never be what decides how an import goes, so nothing here can throw.
    try {
      noteImportTiming(importId, {
        routeMs: Math.round(performance.now() - sentAt),
        ...routeTimingFrom(response.headers?.get("server-timing") ?? null),
      });
      // Which parser build answered (CookPilot R1), for the same events.
      const parserVersion = response.headers?.get("x-parser-version");
      if (parserVersion) noteImportTiming(importId, { parserVersion });
    } catch {
      /* No timing for this import. */
    }
    const data = (await response.json()) as ParseResponse;
    if (data.success) return { recipes: data.recipes };
    return {
      recipes: null,
      error: data.error,
      status: response.status,
      parserExhausted: data.parserExhausted,
      rateLimited: data.rateLimited,
      failure: data.failure,
      meta:
        data.botWall || data.reason
          ? {
              ...(data.botWall ? { botVendor: data.botWall.vendor } : {}),
              ...(data.reason ? { cookPilotReason: data.reason } : {}),
            }
          : undefined,
    };
  } catch {
    /* Fall back to CookPilot's callable parser below. */
  }
  return { recipes: null };
}

function shouldTryUrlFallback(outcome: LocalParseOutcome): boolean {
  if (outcome.recipes && outcome.recipes.length > 0) return false;
  // The route already put this URL through CookPilot's full parser and it came
  // back empty. The fallback below is that same parser reached through its own
  // callable, so re-running it can only reproduce the same answer — at the cost
  // of a second wait (the server attempt alone allows 55s) and a second parse.
  // Only the *reasons the answer might differ* are worth a retry, which is what
  // the two cases below are: never-consulted, or inconclusive.
  if (outcome.parserExhausted) return false;
  // Our own limiter, not the recipe site's. The fallback reaches the same paid
  // parser the route was protecting, so retrying there spends precisely the
  // budget the 429 was defending. (A 429 from the *website* is different and
  // still falls through: a different egress IP genuinely may not be blocked.)
  if (outcome.rateLimited) return false;
  if (outcome.status === undefined) return true;
  return ![400, 413].includes(outcome.status);
}

async function parseUrlWithCookPilot(
  url: string,
  signal: AbortSignal,
  localError?: string,
  importId?: string,
): Promise<Recipe[]> {
  try {
    // `multiRecipe` opts into roundup handling: CookPilot returns every recipe it
    // finds ({ recipes: [...] }) instead of only the single main one. A normal page
    // simply comes back as one, so `adaptCookPilotRecipes` always yields ≥1 here.
    const data = await callCookPilotParser(
      "parseRecipeFromURL",
      { url, multiRecipe: true, ...(importId ? { importId } : {}) },
      signal,
    );
    const recipes = adaptCookPilotRecipes(data, url);
    if (recipes.length === 0) {
      throw new ImportError(
        localError ||
          "We couldn't find a complete recipe on that page. Try another link or paste the recipe text instead.",
        "no_recipe",
      );
    }
    return recipes;
  } catch (err) {
    throw friendlyError(
      err,
      localError ||
        "We couldn't import that recipe. Try the link again, paste the recipe text, or upload screenshots.",
      undefined,
      // A link is the one source with somewhere else to go: the same recipe
      // pasted or photographed doesn't need this page to load.
      "We couldn't import this link right now. Paste the recipe text or upload screenshots instead.",
    );
  }
}

/** The reasoned failure on a callable's HttpsError (`details.reason`), if any. */
function callableReason(err: unknown): ReasonedFailure | null {
  if (err instanceof ImportError) return null;
  const details = (err as { details?: unknown } | null)?.details as { reason?: unknown } | undefined;
  const { code, message } = errorParts(err);
  return reasonedFailure(code, details?.reason, message);
}

/**
 * The analytics bucket for a route failure we are NOT retrying through
 * CookPilot, when the route did not name one itself.
 *
 * The route now answers this directly (`ParseError.failure`) for every case it
 * can actually tell apart, and that answer wins. This stays as the fallback
 * for the two cases where there is no answer to prefer: a response from a
 * deploy that predates the field, and a `fetch` that never reached the route at
 * all (`status` undefined). Deleting it would silently report both as
 * `no_recipe`.
 *
 * Mirrors `friendlyError`'s status mapping deliberately, so which of the two
 * paths a failure took never changes the bucket it lands in — the vocabulary is
 * a closed map precisely so it stays comparable.
 */
function categoryForRouteStatus(status: number | undefined): ImportFailureCode {
  if (status === 413) return "too_large";
  if (status === 404) return "not_found";
  if (status === 401 || status === 402 || status === 403 || status === 429) return "blocked";
  if (status === 504) return "timeout";
  if (status !== undefined && status >= 500) return "backend_unavailable";
  return "no_recipe";
}

/**
 * URL import, CookPilot's `parseRecipeFromURL`. Returns one or more recipes: a
 * normal page yields exactly one, a "roundup" URL (e.g. "5 best borscht recipes")
 * yields several. Never resolves to an empty array — it throws `ImportError`
 * instead so the queue can report the failure.
 */
export async function parseUrlAll(rawUrl: string, opts?: { importId?: string }): Promise<Recipe[]> {
  // A wrapper (`google.com/url?q=…`) is a recipe page with a doorway in front
  // of it, so we step through the doorway rather than sending the parser at
  // the doorway itself. Idempotent, and the queue already did it — this is
  // here so the parser is safe to call from anywhere.
  const joined = joinedLinksMessage(rawUrl);
  if (joined) throw new ImportError(joined, "joined_links");
  const url = unwrapRedirectUrl(normalizeImportURL(rawUrl));

  // Answered from the URL's own shape, before a single request goes out. The
  // parser would spend its whole budget (55s, then our own fetch) to reach the
  // same conclusion, off a rate limit that exists to protect a paid service,
  // and would land on copy that doesn't say the one useful thing.
  const searchPage = searchPageMessage(url);
  if (searchPage) throw new ImportError(searchPage, "search_page");

  const deadline = new AbortController();
  const timer = setTimeout(() => deadline.abort(), URL_IMPORT_DEADLINE_MS);
  // Raced rather than only checked between steps, because the fallback is a
  // callable and a callable can't be aborted: when the time is up we stop
  // waiting for it, whatever it is still doing.
  const expired = new Promise<never>((_resolve, reject) => {
    deadline.signal.addEventListener("abort", () => reject(tookTooLong()), { once: true });
  });
  try {
    return await Promise.race([parseUrlBeforeDeadline(url, deadline.signal, opts?.importId), expired]);
  } finally {
    clearTimeout(timer);
  }
}

async function parseUrlBeforeDeadline(
  url: string,
  signal: AbortSignal,
  importId?: string,
): Promise<Recipe[]> {
  const local = await parseUrlLocally(url, signal, importId);
  if (local.recipes && local.recipes.length > 0) return local.recipes;
  // An aborted fetch looks exactly like a route we couldn't reach, which is
  // the case the fallback exists for. Not this time: the import is over.
  if (signal.aborted) throw tookTooLong(local.meta);
  if (shouldTryUrlFallback(local)) {
    const fallbackAt = performance.now();
    try {
      return await parseUrlWithCookPilot(url, signal, local.error, importId);
    } catch (err) {
      // The route may have fingerprinted the wall before handing over. That
      // fact is still true whatever the fallback then made of the page, and
      // it is the one thing that turns "sites are blocking us" into a list of
      // vendors with counts — so it must not be dropped on the way out.
      if (err instanceof ImportError && local.meta) {
        throw new ImportError(err.message, err.code, { ...err.meta, ...local.meta });
      }
      throw err;
    } finally {
      noteImportTiming(importId, { fallbackMs: Math.round(performance.now() - fallbackAt) });
    }
  }
  throw new ImportError(
    local.error ??
      "We couldn't find a complete recipe on that page. Try another link or paste the recipe text instead.",
    local.failure ?? categoryForRouteStatus(local.status),
    local.meta,
  );
}

/**
 * The recipes in an image parse's reply: each one in `recipesJSON` when the
 * photos held several, or the one recipe otherwise.
 */
function photoRecipeNodes(data: unknown): unknown[] {
  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : null;
  const raw = record?.recipesJSON;
  if (typeof raw === "string") {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    } catch {
      /* Fall back to the single recipe the reply always carries. */
    }
  }
  return [data];
}

const NO_RECIPE_IN_PDF =
  "We couldn't find a recipe in that PDF. A screenshot of the recipe might read better.";

/**
 * Image import, CookPilot's `parseRecipeFromImages` (expects data-URL strings).
 * Returns one or more recipes: photos of one recipe yield exactly one, and a
 * photo of several (a cookbook page with three on it) yields each of them. As
 * with a roundup link, the queue decides how many the cook keeps: all of them
 * in a cookbook (up to its free size) or for Pro, the first otherwise.
 */
export async function parseImages(
  images: string[],
  opts?: {
    forCookbook?: boolean;
    /** A PDF's own text (lib/pdfImport), read instead of photos: CookPilot skips OCR for it. */
    ocrText?: string;
    /** The cook chose a PDF, so failures talk about a PDF rather than photos. */
    fromPdf?: boolean;
    /** The import's id, for CookPilot to check its meter ticket. */
    importId?: string;
  },
): Promise<Recipe[]> {
  const forCookbook = opts?.forCookbook === true;
  const fromPdf = opts?.fromPdf === true;
  try {
    // `multiRecipe`, as `parseUrlAll` sends it: without it CookPilot reads
    // several recipes on a photo as one. `forCookbook` tells CookPilot the
    // photos are going into a book, which its own free size bounds rather
    // than Pro, so the hourly photo limit can treat it that way.
    const data = await callCookPilotParser("parseRecipeFromImages", {
      images,
      ...(opts?.ocrText ? { ocrText: opts.ocrText } : {}),
      // A scanned PDF's pages are rendered print, so CookPilot can take its
      // OCR's reading of them instead of having a slower model retype them.
      ...(fromPdf ? { fromPdf: true } : {}),
      multiRecipe: true,
      ...(forCookbook ? { forCookbook: true } : {}),
      ...(opts?.importId ? { importId: opts.importId } : {}),
    });
    const recipes = photoRecipeNodes(data).flatMap((node) => {
      const recipe = adaptCookPilotRecipe(node);
      if (!recipe) return [];
      // A photographed card is the cook's own writing, so its notes become the recipe's note.
      const notes = sourceNotesFromResponse(node);
      return [notes ? { ...recipe, note: notes } : recipe];
    });
    if (recipes.length === 0) {
      if (fromPdf) throw new ImportError(NO_RECIPE_IN_PDF, "no_recipe");
      throw new ImportError(
        "We couldn't find a recipe in those photos. Make sure the whole recipe — title, ingredients, and steps — is in the shot and in focus.",
        "no_recipe",
      );
    }
    return recipes;
  } catch (err) {
    const friendly = friendlyError(
      err,
      fromPdf
        ? "We couldn't read a recipe from that PDF. Please try again, or use a screenshot of the recipe."
        : "We couldn't read a complete recipe from those photos. Make sure the title, ingredients, and steps are visible.",
    );
    // CookPilot's own no-recipe reply talks about photos.
    if (fromPdf && friendly.code === "no_recipe") throw new ImportError(NO_RECIPE_IN_PDF, "no_recipe", friendly.meta);
    // A book is never held to the hourly photo limit (Amelia, 2026-11-29), so
    // inside one a refusal names no limit and offers no Pro. On 2026-11-30 a
    // deploy that ignored `forCookbook` showed a cook filling a book "You've
    // already done 10 image imports this hour"; this holds whatever the
    // backend does.
    if (forCookbook && friendly.code === "rate_limited" && !imageFairUseDetails(err)) {
      throw new ImportError(BOOK_PHOTOS_PAUSED_MESSAGE, "rate_limited", friendly.meta, { offersPro: false });
    }
    // The hourly photo limit is the one failure Pro gets past. Outside a book
    // the queue turns `offersPro` into the Pro offer alone, not a failed import.
    const imageLimit = friendly.code === "rate_limited" ? imageLimitDetails(err) : null;
    if (!imageLimit) throw friendly;
    const offersPro = !imageLimit.pro && !forCookbook;
    throw new ImportError(imageLimitMessage(imageLimit, { offersPro }), "rate_limited", friendly.meta, { offersPro });
  }
}

/**
 * Unicode vulgar fractions, written the way a parser can read them.
 *
 * `1/2 cup olive oil` parses. `\u00bd cup lemon juice` does not: the parser matches
 * ASCII quantities, and a line whose quantity it cannot read is DISCARDED
 * rather than kept. A real paste lost three of its nine ingredients that way
 * and the import still reported success, so the cook saw a finished card with
 * a third of the recipe missing.
 *
 * These characters arrive constantly — iOS autocorrect turns `1/2` into
 * `\u00bd` as you type, and most recipe sites publish them.
 *
 * Only the Paprika import uses this now, for lines it reads itself. Pasted
 * text goes to CookPilot as typed (`parseText`): CookPilot reads the glyphs,
 * and rewriting them changed the cook's ½ into 1/2 on their card.
 *
 * `1\u00bd` becomes `1 1/2`, not `11/2`: a digit immediately before the glyph is
 * a whole number, and running them together would silently multiply the
 * amount by more than twenty.
 */
const VULGAR_FRACTIONS: Record<string, string> = {
  "\u00bd": "1/2",
  "\u2153": "1/3",
  "\u2154": "2/3",
  "\u00bc": "1/4",
  "\u00be": "3/4",
  "\u2155": "1/5",
  "\u2156": "2/5",
  "\u2157": "3/5",
  "\u2158": "4/5",
  "\u2159": "1/6",
  "\u215a": "5/6",
  "\u2150": "1/7",
  "\u215b": "1/8",
  "\u215c": "3/8",
  "\u215d": "5/8",
  "\u215e": "7/8",
  "\u2151": "1/9",
  "\u2152": "1/10",
  "\u2189": "0/3",
};

export function normalizeFractions(text: string): string {
  return text
    // U+2044 FRACTION SLASH: "1⁄2" reads as a fraction to a human and as
    // punctuation to a parser.
    .replace(/\u2044/g, "/")
    .replace(
      // The whole number sits on the glyph's own line. `\s` here also took a
      // line break, so "Serves 4" above "\u00bd cup olive oil" became one line,
      // "Serves 4 1/2 cup olive oil", and the olive oil was read as a yield.
      new RegExp(`(\\d?)[^\\S\\r\\n\\u2028\\u2029]*([${Object.keys(VULGAR_FRACTIONS).join("")}])`, "g"),
      (_match, lead: string, glyph: string) =>
        lead ? `${lead} ${VULGAR_FRACTIONS[glyph]}` : VULGAR_FRACTIONS[glyph],
    );
}

/** Pasted-text import, CookPilot's `parseSocialRecipe` (free text as caption). */
/**
 * Both ways pasted text can come back empty say the same thing, because from
 * the cook's side they ARE the same thing: we could not pick a recipe out of
 * what they pasted.
 *
 * It used to read "Check that it includes the title, ingredients, and
 * directions." That is an accusation the input usually disproves — a paste of
 * "Banana Bread / 2 cups flour / Bake it." has all three and still lands here,
 * so the message told the cook to fix something they had already done, and
 * left them nothing to actually try.
 *
 * CookPilot's parser reads that paste now (it used to be read here by a second, local parser, which
 * was deleted once the shared one handled every case it did — see CLAUDE.md, "The parser lives in
 * CookPilot"). What reaches this message is text with no heading, no numbered step and no measured
 * ingredient — so asking for a heading is both true and the thing that would change the answer.
 */
/** A failure we cannot attribute to the text: nothing for the cook to rewrite. */
const COULD_NOT_READ_TEXT = "We couldn't import that recipe text right now. Please try again.";

const NO_RECIPE_IN_TEXT =
  "We couldn't pick a recipe out of that text. Adding an Ingredients heading and an " +
  "Instructions heading above each part usually gets it read.";

/**
 * A paste that is only a title: one short line, no link. Plenty of cooks paste
 * just the name and fill the rest in on /print, so the Text import (and only
 * that one) takes it as a card with a title and nothing else. CookPilot would
 * answer "no recipe" after spending a model call on it, so it is never asked.
 * Not a reading of the text: the line is kept exactly as typed.
 */
const TITLE_ONLY_MAX_LENGTH = 100;

export function titleOnlyPaste(rawText: string): string | null {
  const text = rawText.trim();
  if (!text || text.includes("\n") || text.length > TITLE_ONLY_MAX_LENGTH) return null;
  if (/https?:\/\/|www\./i.test(text)) return null;
  return text;
}

export async function parseText(rawText: string, opts?: { importId?: string }): Promise<Recipe> {
  // As typed. This used to go through `normalizeFractions` first, so a cook
  // who typed ½ got 1/2 back on their card. CookPilot reads ½, 1½ and 1⁄2 now
  // and keeps them as written (checked 2026-12-14).
  const text = rawText;
  const readPastedText = (words: string) => readPastedTextOnce(words, opts?.importId);
  try {
    const data = await readPastedText(text);
    if (!cameFromALinkedPage(data)) return pastedRecipe(data, sourceUrlFromResponse(data));

    // CookPilot could not read the paste strongly, followed a link in it, and
    // answered with that page. The paste is the cook's own version and comes
    // first: it is read again with nothing left to follow, and the link stays
    // what it was, the recipe's source.
    const sourceUrl = sourceUrlFromResponse(data);
    const ownWords = withoutFollowableLinks(text);
    if (holdsWords(ownWords)) {
      const own = await readPastedText(ownWords).catch((err: unknown) => {
        // "No recipe" is an answer about the paste. Anything else (the limit,
        // a dropped connection) is not, and is the cook's to hear.
        if (classifyError(err, "", "", "").code === "no_recipe") return null;
        throw err;
      });
      if (own && !cameFromALinkedPage(own) && adaptCookPilotRecipe(own)) return pastedRecipe(own, sourceUrl);
    }

    // The paste holds no recipe of its own, only the way to one. That page is
    // a website's recipe and is taken as one: credited to it, and none of its
    // writing kept as the cook's note.
    const [linked] = adaptCookPilotRecipes(data, sourceUrl);
    if (!linked) throw new ImportError(NO_RECIPE_IN_TEXT, "no_recipe");
    return linked;
  } catch (err) {
    throw friendlyError(err, COULD_NOT_READ_TEXT, NO_RECIPE_IN_TEXT);
  }
}

function readPastedTextOnce(text: string, importId?: string): Promise<unknown> {
  return callCookPilotParser("parseSocialRecipe", {
    platform: "other",
    caption: text,
    transcript: text,
    ...(importId ? { importId } : {}),
  });
}

/** The cook's own text as a recipe: its notes are theirs, so they are kept. */
function pastedRecipe(data: unknown, sourceUrl: string | undefined): Recipe {
  const recipe = adaptCookPilotRecipe(data, sourceUrl);
  if (!recipe) {
    throw new ImportError(NO_RECIPE_IN_TEXT, "no_recipe");
  }
  const notes = sourceNotesFromResponse(data);
  return notes ? { ...recipe, note: notes } : recipe;
}

/** A letter or a digit in any script: more than punctuation is left. */
function holdsWords(text: string): boolean {
  return /[A-Za-z0-9]|[^\x00-\x7F]/.test(text);
}

/**
 * The paste without the links CookPilot follows (`http(s)://` ones), and
 * without any line that was nothing but a link.
 */
function withoutFollowableLinks(text: string): string {
  return text
    .split("\n")
    .map((line) => ({ line, cut: line.replace(/https?:\/\/\S+/gi, "").trimEnd() }))
    .filter(({ line, cut }) => cut === line || holdsWords(cut))
    .map(({ cut }) => cut)
    .join("\n");
}
