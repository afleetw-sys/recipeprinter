import { PARSE_ROUTE_BUDGET_MS } from "@/lib/importBudget";
import { NextResponse } from "next/server";
import { adaptCookPilotRecipes, normalizeImportURL } from "@/lib/cookpilot";
import { BLOCKED_REMEDY, joinedLinksMessage, searchPageMessage, unwrapRedirectUrl } from "@/lib/importUrl";
import { publicHttpUrlProblem } from "@/lib/server/publicUrl";
import { callerKey, rateLimit } from "@/lib/server/rateLimit";
import { isFromAnotherSite } from "@/lib/server/requestOrigin";
import { requestDeadline, type Deadline } from "@/lib/server/requestDeadline";
import { startRouteTiming, type RouteTiming } from "@/lib/server/serverTiming";
import { placeholderHostMessage } from "@/lib/friendlyErrors";
import { reasonedFailure, type ReasonedFailure } from "@/lib/importFailureReason";
import type { ImportFailureCode } from "@/lib/analytics";
import type { BotWallVendor, ParseResponse, Recipe } from "@/types/recipe";

export const runtime = "nodejs";
/**
 * Long enough to outlast this route's own timeouts.
 *
 * Without it, Vercel terminates the function at the platform default — well
 * before either `AbortSignal.timeout` below can fire. So every careful message
 * under here was unreachable in production: a slow recipe site produced an
 * opaque FUNCTION_INVOCATION_TIMEOUT instead of "That website took too long to
 * respond. Try again, or paste the recipe text instead." Import failure is the
 * most common failure this product has, and its best error text was dead code.
 *
 * This ceiling only works if the legs underneath it are bounded as a SUM, and
 * for a while they were not. The per-leg budgets are 55s (CookPilot), 20s per
 * fetch hop, and 20s (the shared parser reading HTML we already hold) — 95s in
 * series before a single redirect, against the 90 here. So the slowest imports,
 * the exact ones this ceiling was raised to give a readable answer, were back
 * to dying on the platform clock with nothing to show for it.
 *
 * `REQUEST_BUDGET_MS` below is the fix: one clock for the whole request, and
 * every leg takes the smaller of its own budget and what is left. Adding a
 * fourth leg can no longer quietly reopen this.
 */
export const maxDuration = 90;

/**
 * The whole request's budget, as one clock (see lib/server/requestDeadline).
 *
 * Five seconds under `maxDuration`, which covers the parts outside the legs:
 * reading the request body, the DNS lookup, encoding the response, and handing
 * it back. The point is that OUR timeout always fires first, so a slow import
 * ends in "That website took too long to respond. Try again, or paste the
 * recipe text instead." rather than in FUNCTION_INVOCATION_TIMEOUT.
 */
const REQUEST_BUDGET_MS = PARSE_ROUTE_BUDGET_MS;

/**
 * Unchanged at 55s, deliberately.
 *
 * This was briefly cut to 30s to make room for a rescue attempt inside the
 * same 90. That rescue turned out not to rescue anything and was removed, so
 * the reason for the cut went with it — and what was left behind it was thin:
 * a dozen hand-run requests in which the parser either answered in under five
 * seconds or timed out entirely, never in between. That is not enough to
 * decide that nothing real lives in the back half of this budget, and a site
 * that answers at 40 seconds is a site that stops working the day we guess.
 *
 * `COOKPILOT_SLOW_MS` below is what turns the guess into a number. Cut this
 * when the logs say the window is empty, not before.
 */
const COOKPILOT_TIMEOUT_MS = 55_000;

/**
 * The cut we would make if the evidence supported it, used as the threshold
 * for the log line rather than as a timeout. Anything logged here is a parse
 * that a 30s budget would have killed.
 */
const COOKPILOT_SLOW_MS = 30_000;

/** The shared parser reading HTML we already have: no fetching, so no site to wait on. */
const SUPPLIED_HTML_TIMEOUT_MS = 20_000;

/**
 * How much of a hostile response to read before classifying it.
 *
 * Mirrors `BODY_PREFIX_BYTES` in CookPilot's botWall — every fingerprint is either
 * a header or sits in the `<head>` of a challenge page, so reading further only
 * pulls more bytes from the response shape most likely to be hostile.
 */
const BODY_PREFIX_BYTES = 16_000;

// A URL import is one paste at a time — there is no bulk-URL surface anywhere in
// the app (lib/parser.ts:172 is the only caller). Thirty in ten minutes is far
// above anything a person does by hand and still bounds the damage: each call
// may spend up to 90s, and behind it sits CookPilot's paid parser reached with
// our shared secret. Unlike /api/cookbook-pdf there is no entitlement check in
// front of this route to remove the anonymous caller, so the limiter is the
// only thing standing between a `for` loop and the parser bill.
const PARSE_LIMIT = 30;
const PARSE_WINDOW_MS = 10 * 60 * 1000;

const MAX_HTML_BYTES = 2_000_000;
const MAX_REDIRECTS = 3;

const REQUEST_HEADERS = {
  accept: "text/html,application/xhtml+xml",
  "accept-language": "en-US,en;q=0.9",
  "cache-control": "no-cache",
  pragma: "no-cache",
  "user-agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

class ParseHttpError extends Error {
  constructor(
    message: string,
    public status = 400,
    /** The parser gave a final answer about this URL, so the client's own
        retry — which reaches the same parser — has nothing new to try. */
    public exhausted = false,
  ) {
    super(message);
  }
}

interface ErrorOptions {
  status?: number;
  parserExhausted?: boolean;
  /** Our own verdict, so the client stops inferring one from the status. Left
      unset where we genuinely do not know: the client's status mapping is the
      right answer then, and asserting a guess would be worse than it. */
  failure?: ImportFailureCode;
  /** CookPilot's named cause, so the client can act on it (a PDF link is read as a PDF). */
  reason?: string;
  botWall?: { vendor: BotWallVendor };
}

function errorResponse(error: string, opts: ErrorOptions = {}) {
  const { status = 400, parserExhausted = false, failure, reason, botWall } = opts;
  return NextResponse.json(
    {
      success: false,
      error,
      ...(parserExhausted ? { parserExhausted: true as const } : {}),
      ...(failure ? { failure } : {}),
      ...(reason ? { reason } : {}),
      ...(botWall ? { botWall } : {}),
    } satisfies ParseResponse,
    { status },
  );
}

async function validatePublicHttpUrl(url: URL) {
  const problem = await publicHttpUrlProblem(url);
  if (problem === "scheme") {
    throw new ParseHttpError("Use a regular website link that starts with http:// or https://.");
  }
  if (problem === "private") {
    throw new ParseHttpError("That URL doesn't look like a public recipe page.");
  }
}

/**
 * Our own request for the page, following redirects by hand so every hop is
 * re-validated against the blocklist.
 *
 * `HOP_TIMEOUT_MS` is per hop, and there can be four of them — so this leg's
 * own budget is 80s, more than the whole request has. The deadline is what
 * makes that safe: each hop takes the smaller of the hop budget and what is
 * left, so a chain of slow redirects runs out of request rather than running
 * over it.
 */
const HOP_TIMEOUT_MS = 20_000;

async function fetchPublicHtml(url: URL, deadline: Deadline): Promise<Response> {
  const headers = REQUEST_HEADERS;
  let currentUrl = url;

  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    await validatePublicHttpUrl(currentUrl);

    const response = await fetch(currentUrl, {
      headers,
      redirect: "manual",
      signal: deadline.signal(HOP_TIMEOUT_MS),
    });

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) {
        throw new ParseHttpError(
          "We couldn't follow that recipe link. Try the original link or paste the recipe text instead.",
          502,
        );
      }
      currentUrl = new URL(location, currentUrl);
      continue;
    }

    return response;
  }

  throw new ParseHttpError(
    "That link sent us through too many pages. Try the original link or paste the recipe text instead.",
    508,
  );
}

async function readHtmlWithLimit(response: Response): Promise<string> {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_HTML_BYTES) {
    throw new ParseHttpError("That recipe page is too large to import.", 413);
  }

  if (!response.body) return "";

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > MAX_HTML_BYTES) {
      await reader.cancel();
      throw new ParseHttpError("That recipe page is too large to import.", 413);
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return decodeHtml(bytes);
}

/**
 * A page's bytes as text, read the way CookPilot's own fetch reads them
 * (`decodeHTMLBuffer`): UTF-8, and when the bytes are not valid UTF-8, Latin-1.
 *
 * This leg used to decode everything as UTF-8, so a windows-1252 page reached
 * the shared parser as "Cr\ufffdme br\ufffdl\ufffde" and "\ufffd gousse de
 * vanille", while the same page fetched by CookPilot read correctly. One page
 * should not parse two ways depending on which of us fetched it.
 */
function decodeHtml(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("iso-8859-1").decode(bytes);
  }
}

/**
 * The opening bytes of a body we do NOT intend to parse, then hang up.
 *
 * Used only where the body was previously thrown away unread: a non-2xx
 * response whose status we used to map straight to copy. Enough to fingerprint
 * a challenge page and no more, because that is the response shape most likely
 * to be hostile. Never throws — a body we cannot read is "" and the classifier
 * says `none`, which is exactly the conservative answer.
 */
async function readBodyPrefix(response: Response): Promise<string> {
  if (!response.body) return "";

  try {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let received = 0;
    let text = "";

    while (received < BODY_PREFIX_BYTES) {
      const { value, done } = await reader.read();
      if (done) break;
      received += value.byteLength;
      text += decoder.decode(value, { stream: true });
    }
    await reader.cancel();
    return text + decoder.decode();
  } catch {
    return "";
  }
}

/**
 * What we learned about a page, on one line, hostname only.
 *
 * There is no server-side analytics in this app (PostHog is client-only), so
 * these lines are the whole server-side record. Never the full URL: which site
 * broke is useful, what someone is cooking is not ours to keep — the same rule
 * lib/analytics.ts states for events applies to logs.
 */
/**
 * The classifier's answer, as CookPilot reports it.
 *
 * This route used to carry its own copy of the whole ~400-line fingerprint table
 * (`lib/server/botWall.ts`) so it could classify its own fetch. The copy drifted
 * — CookPilot's had a 402 rule ours never got — and a second reader of the same
 * responses was never the point. The shared parser classifies now; what arrives
 * here is its verdict.
 */
type PageVerdict =
  | { kind: "bot_wall"; vendor: BotWallVendor; signal?: string }
  | { kind: "paywall" | "not_found" | "server_error" | "none" };

function logVerdict(url: URL, status: number, verdict: PageVerdict) {
  if (verdict.kind !== "bot_wall") return;
  console.warn(
    `parse: bot wall  host=${url.hostname} vendor=${verdict.vendor} ` +
      `signal=${verdict.signal ?? "unknown"} status=${status}`,
  );
}

/**
 * The bucket a verdict belongs in, or undefined where the classifier does not
 * actually know.
 *
 * `none` at a non-2xx status is the undefined case on purpose: a 451, a 405 or
 * a 403 serving a full article are all real answers we have no better name
 * for, and the client's own status mapping already handles them. Asserting a
 * guess here would only make it wrong in a new place.
 */
function failureForVerdict(verdict: PageVerdict): ImportFailureCode | undefined {
  switch (verdict.kind) {
    case "bot_wall":
      return "blocked";
    // A pay or sign-in wall is not bot protection, but from the cook's side
    // the answer is the same one: this reader cannot get in, paste the text.
    // Same bucket as today, when 401 and 402 both mapped to `blocked`.
    case "paywall":
      return "blocked";
    case "not_found":
      return "not_found";
    case "server_error":
      return "backend_unavailable";
    case "none":
      return undefined;
  }
}

/**
 * What the server-side CookPilot attempt concluded.
 *
 * The distinction that matters is `unconfigured` against everything else, and
 * it is a billing distinction rather than a semantic one. CookPilot reaches
 * recipe sites through a paid scraping account, and the client's fallback is
 * that same parser reached through its own callable — a SECOND full parse,
 * with its own trip to that paid service. So the invariant this union exists
 * to hold is: at most one CookPilot parse per import.
 *
 * `unconfigured` is the only outcome where CookPilot was never called, and so
 * the only one where the client's fallback is a first attempt rather than a
 * duplicate. Everything else — a recipe, an empty answer, a bot wall, a
 * timeout, a 5xx, an unreadable body — means the parse already happened and
 * was already paid for.
 */
type CookPilotServerOutcome =
  | { kind: "recipes"; recipes: Recipe[] }
  | { kind: "empty" }
  /**
   * The parser reached the page and something is standing in front of it: a
   * bot challenge, or a post the platform withholds unless you are logged in.
   * An outcome rather than a throw so it can carry a `failure` and a vendor
   * out to the client — see the hook in `POST`.
   */
  | { kind: "blocked"; message: string; explained: ReasonedFailure | null }
  /**
   * The parser reached the page, read it, and says there is no recipe to take
   * from it, in its own words: "the recipe is in the comments", "we couldn't
   * find that page", "its caption doesn't list ingredients or steps". Final.
   */
  | { kind: "no_recipe"; message: string; explained: ReasonedFailure | null }
  /**
   * Reached CookPilot, got nothing usable back. Already billed. `explained` is
   * set when CookPilot's own fetch failed for a reason it named (site-refused,
   * site-error, site-unreachable, timed-out): ours may still get through, and
   * if it does not, that reason is what the cook is told.
   */
  | { kind: "inconclusive"; explained?: ReasonedFailure; vendor?: BotWallVendor }
  /**
   * CookPilot named the cause and said no other leg can succeed (`final`, L1):
   * the page is gone, holds no recipe, or is behind a login or paywall. Its
   * answer is the import's answer; our own fetch is not tried.
   */
  | { kind: "final"; explained: ReasonedFailure & { final: true } }
  /** Never called: no endpoint or secret on this deployment. Not billed. */
  | { kind: "unconfigured" };

/** Our side failed and the page was never read: the cook has the other two ways in. */
const LINK_UNAVAILABLE = "We couldn't import this link right now. Paste the recipe text or upload screenshots instead.";

const INCONCLUSIVE: CookPilotServerOutcome = { kind: "inconclusive" };
const UNCONFIGURED: CookPilotServerOutcome = { kind: "unconfigured" };

/** The parser's own explanation, when its error body carries one. */
function parserErrorMessage(data: unknown): string | null {
  if (typeof data !== "object" || data === null) return null;
  const message = (data as { error?: unknown }).error;
  return typeof message === "string" && message.trim() ? message.trim() : null;
}

/** The cause CookPilot named in its error body (`{ error, code, reason, category, final }`), if it named one. */
function parserReason(data: unknown): ReasonedFailure | null {
  if (typeof data !== "object" || data === null) return null;
  const { code, reason, error, category, final } = data as {
    code?: unknown;
    reason?: unknown;
    error?: unknown;
    category?: unknown;
    final?: unknown;
  };
  return reasonedFailure(code, reason, error, { category, final });
}

const BOT_WALL_VENDORS: ReadonlySet<string> = new Set<BotWallVendor>([
  "cloudflare",
  "vercel",
  "datadome",
  "perimeterx",
  "akamai",
  "imperva",
  "sucuri",
  "generic",
]);

/** The bot-protection product CookPilot fingerprinted (`details.vendor`, R2), never read from its message. */
function wallVendorFrom(data: unknown): BotWallVendor {
  const vendor = (data as { details?: { vendor?: unknown } } | null)?.details?.vendor;
  return typeof vendor === "string" && BOT_WALL_VENDORS.has(vendor) ? (vendor as BotWallVendor) : "generic";
}

/** What the shared parser made of a response we fetched ourselves. */
type SuppliedHtmlOutcome =
  | { kind: "recipes"; recipes: Recipe[] }
  | { kind: "verdict"; verdict: PageVerdict }
  | { kind: "unavailable" };

/**
 * Hands a response we already hold to the shared parser.
 *
 * Our fetch is the one thing this route has that CookPilot does not — it leaves
 * from Vercel, and a site that refuses Google Cloud will often serve us. The
 * reading, though, was ours too: a JSON-LD-only extraction that could not see
 * microdata, recipe-card markup, or anything the shared parser has learned since.
 * Now the fetch stays here and the parsing goes there, so there is one parser.
 *
 * Costs nothing: the endpoint does no acquisition of its own, so it cannot reach
 * the paid scraper and cannot bill this import twice.
 */
async function parseSuppliedHtml(
  url: URL,
  status: number,
  headers: Headers,
  html: string,
  deadline: Deadline,
  seen: ParserSeen,
  importId?: string,
): Promise<SuppliedHtmlOutcome> {
  const endpoint = process.env.COOKPILOT_SUPPLIED_HTML_PARSER_URL?.trim();
  const secret = process.env.RECIPEPRINTER_PARSER_SECRET?.trim();
  if (!endpoint || !secret) return { kind: "unavailable" };

  // This leg is last, so it is the one the budget actually squeezes. Worth a
  // line when it happens: it means a real import reached the final reader with
  // less time than that reader was designed for, which is the evidence for
  // whether the legs ahead of it are budgeted right.
  if (deadline.isBinding(SUPPLIED_HTML_TIMEOUT_MS)) {
    console.warn(
      `parse: supplied-html squeezed  host=${url.hostname} left=${deadline.remainingMs()}ms`,
    );
  }

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-RecipePrinter-Parser-Secret": secret,
      },
      body: JSON.stringify({
        url: url.toString(),
        status,
        headers: Object.fromEntries(headers.entries()),
        html,
        // So CookPilot can check this import's meter ticket, as it does for
        // the URL parser.
        ...(importId ? { importId } : {}),
      }),
      signal: deadline.signal(SUPPLIED_HTML_TIMEOUT_MS),
    });
  } catch (err) {
    console.warn(
      `parse: supplied-html unreachable  host=${url.hostname} ` +
        `err=${err instanceof Error ? err.name : "unknown"}`,
    );
    return { kind: "unavailable" };
  }

  const data = (await response.json().catch(() => null)) as
    | { verdict?: PageVerdict }
    | null;
  noteParserVersion(seen, data);

  if (response.ok) {
    const recipes = adaptCookPilotRecipes(data, url.toString());
    if (recipes.length > 0) return { kind: "recipes", recipes };
    return { kind: "verdict", verdict: { kind: "none" } };
  }
  if (data?.verdict) return { kind: "verdict", verdict: data.verdict };
  return { kind: "unavailable" };
}

async function parseWithCookPilotServer(
  url: string,
  hostname: string,
  deadline: Deadline,
  seen: ParserSeen,
  importId?: string,
): Promise<CookPilotServerOutcome> {
  const endpoint = process.env.COOKPILOT_RECIPE_PARSER_URL?.trim();
  const secret = process.env.RECIPEPRINTER_PARSER_SECRET?.trim();
  if (!endpoint || !secret) return UNCONFIGURED;

  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-RecipePrinter-Parser-Secret": secret,
      },
      // `multiRecipe` is RecipePrinter's opt-in for roundup pages: CookPilot returns
      // every recipe it finds ({ recipes: [...] }) instead of just the main one.
      // `importId` names the import: CookPilot checks its meter ticket and
      // keeps one parse per import, so a later leg of it (this route's retry,
      // the browser's fallback) joins the parse already running instead of
      // paying for another (Release C, roadmap row 62). `deadlineAt` is when
      // this leg stops waiting, by this server's clock, so a leg that joins
      // still answers in time.
      body: JSON.stringify({
        url,
        multiRecipe: true,
        ...(importId ? { importId } : {}),
        deadlineAt: Date.now() + Math.min(deadline.remainingMs(), COOKPILOT_TIMEOUT_MS),
      }),
      signal: deadline.signal(COOKPILOT_TIMEOUT_MS),
    });
  } catch (err) {
    // A timeout here used to end the whole request: the abort threw straight
    // past the JSON-LD reader below and out as "that website took too long",
    // even when the site itself was fine and would have answered in a second.
    // Seen live on a plain 404 — the parser hung, and the fetch that would
    // have said "we couldn't find that page" never got its turn.
    //
    // A timeout is the definition of an inconclusive answer, which is what
    // `skipped` means, so it falls through like any other. Shortening this
    // budget makes the path more common, not less, so it has to be right.
    console.warn(
      `parse: cookpilot unreachable  host=${hostname} ms=${Date.now() - startedAt} ` +
        `err=${err instanceof Error ? err.name : "unknown"}`,
    );
    return INCONCLUSIVE;
  }

  // Whether this budget can safely be shortened is a question this route had
  // no way to answer, because it logged nothing at all. Every line here is one
  // import that a 30s ceiling would have turned into a failure.
  const elapsed = Date.now() - startedAt;
  if (elapsed > COOKPILOT_SLOW_MS) {
    console.warn(`parse: cookpilot slow  host=${hostname} ms=${elapsed}`);
  }

  const data = (await response.json().catch(() => null)) as unknown;
  noteParserVersion(seen, data);
  if (response.ok) {
    const recipes = adaptCookPilotRecipes(data, url);
    if (recipes.length > 0) return { kind: "recipes", recipes };
    // An unreadable body isn't the parser answering "no recipe" — we simply
    // never got its answer, so it doesn't count as exhausted.
    if (data === null) return INCONCLUSIVE;
    // The parser ran and found nothing. Deliberately NOT a throw: the JSON-LD
    // pass below is a genuinely different reader, and a page whose structured
    // data is fine but whose prose defeats the parser used to be rescued only
    // by the client's duplicate call. Falling through gets that result here,
    // in one round trip instead of two.
    return { kind: "empty" };
  }

  // 412 is the parser reporting that it reached the page and no server-side
  // reader can use it. It names the actual obstacle and what to do instead,
  // which is more use than anything this route could substitute, so its
  // message is carried out rather than replaced.
  //
  // Returned rather than thrown so it can carry a `failure` out to the client.
  // Our own fetch is NOT tried after it. A browser-shaped request from here was
  // measured against forty recipe sites and got past none of the walls (see
  // 959c6e6), and the reply does not yet say which 412 this is: a sign-in or a
  // paywall cannot be recovered from any network.
  const explained = parserReason(data);
  // The leg decision (R3): CookPilot says whether another leg can succeed.
  // `final: false` (a refused or failed fetch, a timeout, a busy service) is
  // inconclusive however it was sent, so our own fetch gets its try.
  if (explained?.final === true) return { kind: "final", explained: { ...explained, final: true } };
  if (explained?.final === false) {
    console.warn(`parse: cookpilot ${response.status}  host=${hostname} reason=${explained.reason} final=false`);
    const vendor = explained.reason === "bot-challenge" ? wallVendorFrom(data) : undefined;
    return { kind: "inconclusive", explained, ...(vendor ? { vendor } : {}) };
  }
  // An answer without `final` (a CookPilot deploy older than L1, or one with no
  // reason) is read from its status, as before.
  if (response.status === 412) {
    return { kind: "blocked", message: parserErrorMessage(data) ?? BLOCKED_REMEDY, explained };
  }
  // `not-found` is the parser's own answer, as opposed to a 404 from the
  // endpoint itself (a mistyped URL, a function that is not deployed), which
  // carries no `code` and says nothing about the recipe page.
  //
  // It used to fall through like a timeout: we fetched the page ourselves and
  // had the same parser read it a second time, without its AI tier, to arrive
  // at "we couldn't find a complete recipe on that page". For a post whose
  // caption says the recipe is in the comments, that threw away the one
  // sentence that told the cook where to look, and fetched instagram.com from
  // here to do it.
  const said = parserErrorMessage(data);
  if (response.status === 404 && said && (data as { code?: unknown }).code === "not-found") {
    return { kind: "no_recipe", message: said, explained };
  }
  if (response.status === 401 || response.status === 403) {
    throw new ParseHttpError(LINK_UNAVAILABLE, 503);
  }
  if (response.status === 429) {
    throw new ParseHttpError(
      "We're handling a lot of recipes right now. Wait a moment and try again.",
      429,
    );
  }
  // A 5xx is the parser being broken, which is the definition of an
  // inconclusive answer — so it falls through like a timeout does rather than
  // ending the request. It used to throw, and that mattered more than it
  // looks: measured against live sites, a plain 404 and a page the parser
  // simply dislikes both came back as 5xx here, so the JSON-LD reader below
  // never ran, the bot-wall classifier never saw the response, and the cook
  // got "we couldn't read that recipe page" for a page that would have
  // answered "we couldn't find that page" in half a second.
  //
  // 401/403/429 above deliberately still stop here: those are the parser
  // refusing us rather than failing, and they are answers.
  //
  // A 503 or 504 that names its reason is CookPilot's own fetch of the site
  // failing. Still inconclusive, because ours leaves from a different network
  // and often gets through, but the reason travels with it in case ours fails.
  if (response.status >= 500) {
    console.warn(`parse: cookpilot ${response.status}  host=${hostname} reason=${explained?.reason ?? "none"}`);
    return explained ? { kind: "inconclusive", explained } : INCONCLUSIVE;
  }
  return INCONCLUSIVE;
}

/** The client's `x-rp-import-id`, if it looks like one of our ids (`lib/ids`). */
function importIdFrom(request: Request): string | undefined {
  const value = request.headers.get("x-rp-import-id")?.trim();
  return value && /^[A-Za-z0-9_-]{1,64}$/.test(value) ? value : undefined;
}

/**
 * Which build of the shared parser answered this request (`parserVersion` on
 * CookPilot's link endpoints), for the import's events (CookPilot R1). Kept per
 * request and sent back as a header, beside `Server-Timing`, so no answer's
 * body has to carry it.
 */
interface ParserSeen {
  parserVersion?: string;
}

function noteParserVersion(seen: ParserSeen, data: unknown): void {
  const version = (data as { parserVersion?: unknown } | null)?.parserVersion;
  if (typeof version === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(version)) seen.parserVersion = version;
}

/** Whether this function instance has answered a parse before (see lib/server/serverTiming). */
let servedBefore = false;

/**
 * Every answer says where its time went, in a `Server-Timing` header the
 * browser puts on the import's event (lib/importTiming). Measuring only: what
 * the route does and answers is `handleParse`, unchanged.
 */
export async function POST(request: Request) {
  const timing = startRouteTiming(!servedBefore);
  servedBefore = true;
  const seen: ParserSeen = {};
  const response = await handleParse(request, timing, seen);
  try {
    response.headers.set("Server-Timing", timing.header());
    if (seen.parserVersion) response.headers.set("X-Parser-Version", seen.parserVersion);
  } catch {
    /* The answer goes out without its timing, never the other way round. */
  }
  return response;
}

async function handleParse(request: Request, timing: RouteTiming, seen: ParserSeen): Promise<Response> {
  // Started before anything else, because the clock this is shadowing — the
  // platform's — starts at invocation too.
  const deadline = requestDeadline(REQUEST_BUDGET_MS);
  if (isFromAnotherSite(request)) {
    return NextResponse.json(
      { success: false, error: "Imports only work on RecipePrinter itself." } satisfies ParseResponse,
      { status: 403 },
    );
  }
  const limit = rateLimit(`parse:${callerKey(request)}`, PARSE_LIMIT, PARSE_WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      {
        success: false,
        error: "That's a lot of imports at once. Wait a moment and try again.",
        rateLimited: true,
      } satisfies ParseResponse,
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  let url: URL;
  const importId = importIdFrom(request);

  try {
    const body = (await request.json()) as { url?: unknown };
    if (typeof body.url !== "string" || !body.url.trim()) {
      return errorResponse("Paste a recipe link first.");
    }
    const joined = joinedLinksMessage(body.url);
    if (joined) return errorResponse(joined, { status: 400, failure: "joined_links" });
    url = new URL(unwrapRedirectUrl(normalizeImportURL(body.url)));
  } catch {
    return errorResponse("That doesn't look like a link. Copy it again and paste it here.");
  }

  // The client answers this one before it ever calls us (see `parseUrlAll`), so
  // reaching here means something skipped the UI. The check still belongs on
  // this side: behind it sits CookPilot's paid parser reached with our shared
  // secret, and a results page is up to 55 seconds of it spent on a page that
  // was never going to hold a recipe. 400 is deliberate — `shouldTryUrlFallback`
  // already treats it as final, so this can't turn into a second parse.
  const searchPage = searchPageMessage(url.toString());
  if (searchPage) return errorResponse(searchPage, { status: 400, failure: "search_page" });

  // A reserved address — example.com, anything under .test — answered from the
  // URL's own shape, before a single request goes out. The queue already knows
  // to say this to the cook, but it says it AFTER the parse, and the parse is
  // not free: CookPilot reaches sites through a paid scraping account, and
  // example.com alone accounted for 260 credits and 19% of one quarter's spend
  // on a domain that has never had a recipe on it and never will. 400 so
  // `shouldTryUrlFallback` treats it as final and it cannot become a second
  // parse either.
  const placeholder = placeholderHostMessage(url.hostname);
  if (placeholder) return errorResponse(placeholder, { status: 400, failure: "placeholder" });

  // Once the full parser has answered "no recipe", it stays answered for the
  // rest of this request — whatever our own direct fetch goes on to hit, asking
  // the client to run that same parser again can only reproduce it.
  let parserExhausted = false;
  // Set once CookPilot's own fetch failed for a reason it named and ours is
  // the second try. Every failure of ours after that answers with it.
  let explainedByCookPilot: ReasonedFailure | null = null;
  // The wall CookPilot fingerprinted, when its answer was a bot challenge.
  let cookPilotWall: BotWallVendor | undefined;
  const explainedResponse = (explained: ReasonedFailure, status: number) =>
    errorResponse(explained.message, {
      status,
      parserExhausted,
      failure: explained.failure,
      reason: explained.reason,
      ...(cookPilotWall ? { botWall: { vendor: cookPilotWall } } : {}),
    });

  try {
    // Validate BEFORE the parser call, not just inside `fetchPublicHtml`.
    // `parseWithCookPilotServer` hands this URL to the CookPilot parser, which
    // fetches it from *its* network with our shared secret — so leaving the
    // check to our own outbound fetch meant `http://169.254.169.254/...` or an
    // internal host was still reachable, just through the other leg. The
    // blocklist has to gate every fetch of this URL, ours and theirs.
    await timing.span("validate", () => validatePublicHttpUrl(url));

    const cookPilot = await timing.span("cookpilot", () =>
      parseWithCookPilotServer(url.toString(), url.hostname, deadline, seen, importId),
    );
    if (cookPilot.kind === "recipes") {
      return NextResponse.json({ success: true, recipes: cookPilot.recipes } satisfies ParseResponse);
    }
    // Not just "the parser answered no recipe" any more: "the parser has
    // already had its paid attempt at this URL". The client's fallback is a
    // second full parse through CookPilot's callable, which makes its own trip
    // to the same paid scraping service, so letting it run after we have
    // already called CookPilot bills the same import twice. A confirmed bot
    // wall was the worst case — every walled import was paying the expensive
    // rung twice over.
    parserExhausted = cookPilot.kind !== "unconfigured";

    if (cookPilot.kind === "final") {
      const { explained } = cookPilot;
      // Only a bot wall is counted as one (see `blocked` below); a login or a
      // paywall is not, and a bot wall is never final.
      return errorResponse(explained.message, {
        status: 422,
        // The client's fallback is CookPilot's own callable, and CookPilot
        // just said no leg can succeed.
        parserExhausted: true,
        failure: explained.failure,
        reason: explained.reason,
      });
    }

    if (cookPilot.kind === "blocked") {
      // The parser reached the page and something is standing in front of it.
      // Only a `bot-challenge` (or a reply too old to say) is a bot wall: a
      // paywall, a login or a PDF is not, and counting them as walls would
      // inflate the vendor numbers. The vendor stays `generic` rather than
      // claiming a fingerprint we have not actually taken.
      const reason = cookPilot.explained?.reason;
      const isBotWall = !reason || reason === "bot-challenge";
      if (isBotWall) {
        console.warn(`parse: bot wall  host=${url.hostname} vendor=generic signal=cookpilot-412 status=412`);
      }
      return errorResponse(cookPilot.message, {
        status: 422,
        // The client's fallback is CookPilot's own callable, and CookPilot is
        // what just said 412. It would fetch the same page from the same
        // place for the same answer.
        parserExhausted: true,
        failure: cookPilot.explained?.failure ?? "blocked",
        reason,
        ...(isBotWall ? { botWall: { vendor: "generic" as const } } : {}),
      });
    }

    if (cookPilot.kind === "no_recipe") {
      // The reason says whether the page is missing (`page-not-found`) or holds
      // no recipe (`recipe-in-comments`). A reply without one stays `no_recipe`:
      // guessing from its wording is the kind of reading this route stopped doing.
      return errorResponse(cookPilot.message, {
        status: 422,
        parserExhausted: true,
        failure: cookPilot.explained?.failure ?? "no_recipe",
        reason: cookPilot.explained?.reason,
      });
    }

    // From here on our own fetch is the second try. If it fails as well,
    // CookPilot's named reason is the answer, not our generic copy.
    explainedByCookPilot = cookPilot.kind === "inconclusive" ? cookPilot.explained ?? null : null;
    cookPilotWall = cookPilot.kind === "inconclusive" ? cookPilot.vendor : undefined;

    const response = await timing.span("fetch", () => fetchPublicHtml(url, deadline));

    if (!response.ok) {
      // The body used to be discarded here and the status mapped straight to
      // copy, which made a WAF block and a paywall the same event. The shared
      // parser classifies it now; a prefix is all the fingerprints ever read.
      const prefix = await timing.span("fetch", () => readBodyPrefix(response));
      const classified = await timing.span("supplied", () =>
        parseSuppliedHtml(url, response.status, response.headers, prefix, deadline, seen, importId),
      );
      const verdict: PageVerdict =
        classified.kind === "verdict" ? classified.verdict : { kind: "none" };
      logVerdict(url, response.status, verdict);
      if (explainedByCookPilot) return explainedResponse(explainedByCookPilot, response.status);

      // `parserExhausted` is already set above whenever CookPilot ran, walls
      // included. It used to be withheld here on the theory that the client's
      // fallback was a free second chance from a different network. It reads
      // the page from a different network all right, but by spending a second
      // paid scrape to do it.
      const failure = failureForVerdict(verdict);
      const botWall = verdict.kind === "bot_wall" ? { vendor: verdict.vendor } : undefined;

      if (verdict.kind === "not_found") {
        return errorResponse("We couldn't find that page. Check the link and try again.", {
          status: 404,
          parserExhausted,
          failure,
        });
      }
      if (verdict.kind === "bot_wall" || verdict.kind === "paywall") {
        return errorResponse(BLOCKED_REMEDY, {
          status: response.status,
          parserExhausted,
          failure,
          botWall,
        });
      }
      return errorResponse("We couldn't open that recipe page. Try again, or paste the recipe text instead.", {
        status: response.status,
        parserExhausted,
        failure,
      });
    }

    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.includes("text/html") && !contentType.includes("application/xhtml")) {
      return errorResponse("That URL doesn't look like a recipe page.", { status: 400, parserExhausted });
    }

    const html = await timing.span("fetch", () => readHtmlWithLimit(response));
    const shared = await timing.span("supplied", () =>
      parseSuppliedHtml(url, response.status, response.headers, html, deadline, seen, importId),
    );

    if (shared.kind === "recipes") {
      return NextResponse.json({ success: true, recipes: shared.recipes } satisfies ParseResponse);
    }

    // The gap the classifier was written for. A challenge page that answers 200
    // clears the content-type gate above, carries no JSON-LD, and used to be
    // reported to the cook and to PostHog as "no recipe on that page" — so
    // `blocked` undercounted and `no_recipe`, the number the parser is tuned
    // against, was quietly counting walls.
    if (shared.kind === "verdict" && shared.verdict.kind === "bot_wall") {
      logVerdict(url, response.status, shared.verdict);
      if (explainedByCookPilot) return explainedResponse(explainedByCookPilot, 422);
      return errorResponse(BLOCKED_REMEDY, {
        status: 422,
        parserExhausted,
        failure: "blocked",
        botWall: { vendor: shared.verdict.vendor },
      });
    }

    // Neither reader gave any answer, so nobody read the page and "no recipe
    // on that page" would be a guess about it. On 2026-10-22 every CookPilot
    // function answered a bare 500 for an hour and this told cooks their
    // links had no recipe.
    if (cookPilot.kind === "inconclusive" && shared.kind === "unavailable") {
      if (explainedByCookPilot) return explainedResponse(explainedByCookPilot, 503);
      console.warn(`parse: no reader answered  host=${url.hostname}`);
      return errorResponse(LINK_UNAVAILABLE, { status: 503, parserExhausted, failure: "backend_unavailable" });
    }

    // CookPilot's AI reader was down, so only the structured-data reader looked
    // at the page, and it can't read a recipe written as prose. Its "nothing
    // here" is not an answer about the page (2026-12-13, OpenAI out of credit).
    if (explainedByCookPilot?.reason === "ai-unavailable") {
      return explainedResponse(explainedByCookPilot, 503);
    }

    return errorResponse(
      "We couldn't find a complete recipe on that page. Try another link or paste the recipe text instead.",
      { status: 422, parserExhausted },
    );
  } catch (err) {
    // Our fetch threw (unreachable, timed out, too many redirects) after
    // CookPilot's had already failed for a reason it named. Our own 4xx
    // answers (a page too large, a redirect to a private address) are about
    // what we found, not a failure to reach it, so they keep their words.
    const ourOwnAnswer = err instanceof ParseHttpError && err.status < 500;
    if (explainedByCookPilot && !ourOwnAnswer) return explainedResponse(explainedByCookPilot, 503);
    if (err instanceof ParseHttpError) {
      return errorResponse(err.message, {
        status: err.status,
        parserExhausted: err.exhausted || parserExhausted,
      });
    }
    if (err instanceof Error && err.name === "TimeoutError") {
      return errorResponse("That website took too long to respond. Try again, or paste the recipe text instead.", {
        status: 504,
        parserExhausted,
        failure: "timeout",
      });
    }
    return errorResponse("We couldn't import that recipe. Try again, paste the recipe text, or upload screenshots.", {
      status: 500,
      parserExhausted,
    });
  }
}
