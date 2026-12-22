import type { ImportFailureCode, ImportTab } from "@/types/recipe";

/**
 * An import failure CookPilot explained: its cause in `reason`, the sentence
 * for the cook in `message`.
 *
 * CookPilot's shared parser is the one source of wording for any failure whose
 * cause it knows (deployed 2026-11-10). When a reason is present its message is
 * shown as it is, never swapped for our own copy. Ours is only for failures
 * with no reason: CookPilot unreachable, our own fetch, our own limits. If a
 * message is wrong for RecipePrinter, change it in CookPilot, where every app
 * reads it.
 *
 * One exception, `OUR_FAULT_REASONS`: a failure that is ours (the recipe
 * reader's AI didn't answer) is never explained to the cook. Customers are
 * never told AI is unavailable (Amelia, 2026-12-14); they get the same sentence
 * as any other fault of ours, and the reason stays in analytics.
 */
export interface ReasonedFailure {
  reason: string;
  message: string;
  /** Our analytics bucket. Never changes the message. */
  failure: ImportFailureCode;
  /**
   * CookPilot's `final`: true when no other leg, network or retry of this
   * import can succeed (the page is gone, holds no recipe, is behind a login).
   * Absent from answers of a deploy older than CookPilot L1.
   */
  final?: boolean;
}

/**
 * CookPilot's `category` (L1, its `importFailures.ts`) as our bucket. They are
 * our buckets already except two: `unsupported` (a PDF or image link, a profile
 * page) gets its own, kept out of `no_recipe` like `search_page`, and
 * `not_reserved` (the import meter never let it through) is ours as
 * `meter_unavailable`.
 */
const CATEGORY_BUCKETS: Record<string, ImportFailureCode> = {
  not_found: "not_found",
  no_recipe: "no_recipe",
  blocked: "blocked",
  unsupported: "unsupported",
  too_large: "too_large",
  timeout: "timeout",
  rate_limited: "rate_limited",
  backend_unavailable: "backend_unavailable",
  not_reserved: "meter_unavailable",
  unknown: "unknown",
};

/** Our bucket for CookPilot's `category`, or undefined when it sent none we know. */
export function failureForCategory(category: unknown): ImportFailureCode | undefined {
  return typeof category === "string" && Object.prototype.hasOwnProperty.call(CATEGORY_BUCKETS, category) ? CATEGORY_BUCKETS[category] : undefined;
}

/** CookPilot's classification of a failure, as it sent it: top level over HTTP, `details` from a callable. */
export interface FailureClass {
  category?: unknown;
  final?: unknown;
}

/** Our side failed, so there's nothing for the cook to change but the moment. */
export const OUR_SIDE_FAILURE_COPY = "Something went wrong on our end. Try again in a minute.";

/**
 * Our site loads but Google doesn't, so the cook's connection is blocking the
 * import (lib/googleReachability). Changing networks is the fix, not waiting.
 */
export const CONNECTION_BLOCKED_COPY =
  "Your connection is blocking our recipe reader. A VPN, firewall or content blocker usually causes this. Turn it off or switch networks, then try again.";

/** Reasons that are our own fault, answered with `OUR_SIDE_FAILURE_COPY`, not CookPilot's sentence. */
const OUR_FAULT_REASONS = new Set(["ai-unavailable"]);

/**
 * Where the cook can bring this recipe in instead, when CookPilot's sentence
 * already sends them there: the failed card's button opens that tab. A recipe
 * only in a video, or on photos, comes in as a screenshot; one behind a sign-in,
 * in the comments or sent by message comes in pasted.
 */
const TRY_INSTEAD: Record<string, ImportTab> = {
  "recipe-in-video": "image",
  "recipe-in-photos": "image",
  "login-required": "text",
  "recipe-in-comments": "text",
  "recipe-by-message": "text",
};

/** The Add tab a failure with this CookPilot reason sends the cook to, if it names one. */
export function tryInsteadFor(reason: string | undefined): ImportTab | undefined {
  return reason ? TRY_INSTEAD[reason] : undefined;
}

/** Reasons under `not-found` that mean the page itself is missing, not that it holds no recipe. */
const MISSING_PAGE = new Set(["site-not-found", "page-not-found", "redirected-home", "share-link-unresolved"]);

/**
 * The explained failure in a CookPilot answer, or null when it carries no
 * reason. `code` is the Functions code, bare over HTTP ("not-found") or
 * prefixed from a callable ("functions/not-found"). The bucket is CookPilot's
 * `category` (R3); `bucketFor` is only for an answer without one.
 */
export function reasonedFailure(
  code: unknown,
  reason: unknown,
  message: unknown,
  classified?: FailureClass,
): ReasonedFailure | null {
  if (typeof reason !== "string" || !reason.trim()) return null;
  if (typeof message !== "string" || !message.trim()) return null;
  const failure = failureForCategory(classified?.category) ?? bucketFor(String(code ?? ""), reason);
  const final = typeof classified?.final === "boolean" ? { final: classified.final } : {};
  if (OUR_FAULT_REASONS.has(reason)) return { reason, message: OUR_SIDE_FAILURE_COPY, failure, ...final };
  return { reason, message: message.trim(), failure, ...final };
}

/**
 * The bucket for an answer from a CookPilot deploy older than L1, which sent no
 * `category`. Delete it, with `MISSING_PAGE`, once every deploy has sent
 * `category` for 7 days (R3; L1 is live in production since release 1, so
 * from 2026-12-22 for this route's answers).
 */
function bucketFor(code: string, reason: string): ImportFailureCode {
  // CookPilot's AI reader was down (PR 18): our outage, whatever the code.
  if (reason === "ai-unavailable") return "backend_unavailable";
  if (MISSING_PAGE.has(reason)) return "not_found";
  if (reason === "site-refused") return "blocked";
  if (reason === "text-too-long") return "too_large";
  if (code.includes("failed-precondition")) return "blocked";
  if (code.includes("not-found")) return "no_recipe";
  if (code.includes("deadline-exceeded")) return "timeout";
  if (code.includes("resource-exhausted")) return "rate_limited";
  // site-error, site-unreachable: the same bucket a site's 5xx gets when our own
  // fetch sees it (`failureForVerdict`).
  if (code.includes("unavailable")) return "backend_unavailable";
  return "unknown";
}
