/**
 * Image imports per hour, by plan.
 *
 * CookPilot enforces these (functions/src/imageImportLimits.ts, separate repo,
 * keep in sync by hand). Neither is listed as a plan benefit any more (Amelia,
 * 2026-10-10): the free number was raised from 5 to 10 so a free cook can spend
 * the whole 10-import allowance on photos, and the only place either number
 * still appears is the message shown when the hourly limit is actually hit.
 */
export const IMAGE_IMPORTS_PER_HOUR_FREE = 10;
export const IMAGE_IMPORTS_PER_HOUR_PRO = 50;


export interface ImageImportQuota {
  used: number;
  limit: number;
  /** When the current hour's window closes. Null when no window is open,
      which means nothing has been used and the next import starts a fresh hour. */
  resetsAtMs: number | null;
  pro: boolean;
  proLimit: number;
}

/** The `details` CookPilot attaches to its limit-reached error. */
export interface ImageLimitDetails {
  limit: number;
  resetsAtMs: number | null;
  pro: boolean;
}

function finiteOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Reads the limit, reset time and plan off a thrown callable error, when it is
 * CookPilot's photo-import limit. Falls back to the number in the message for
 * a backend that predates the structured details, so an older deploy still
 * gets the specific sentence rather than the generic one.
 */
export function imageLimitDetails(err: unknown): ImageLimitDetails | null {
  const details = (err as { details?: unknown } | null)?.details as Record<string, unknown> | undefined;
  if (details && details.reason === "image_hourly_limit") {
    const limit = finiteOrNull(details.limit);
    if (limit !== null) {
      return { limit, resetsAtMs: finiteOrNull(details.resetsAtMs), pro: details.pro === true };
    }
  }
  const message = err instanceof Error ? err.message : "";
  const match = /image parsing limit of (\d+) per hour/i.exec(message);
  if (!match) return null;
  const limit = Number(match[1]);
  return { limit, resetsAtMs: null, pro: limit >= IMAGE_IMPORTS_PER_HOUR_PRO };
}

export function formatResetTime(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/**
 * What a cook who ran out of photo imports reads. It says why (the hour's
 * allowance is used up), when it comes back, and, when `offersPro`, what Pro
 * would give them instead. That is the free plan on recipe cards only: a
 * cookbook never needs Pro, and Pro doesn't unlock one, so photos going into a
 * book are never a reason to pitch it (see `parseImages`).
 */
export function imageLimitMessage(
  { limit, resetsAtMs, pro }: ImageLimitDetails,
  { offersPro = !pro }: { offersPro?: boolean } = {},
): string {
  const used = `You've already done ${limit} image imports this hour.`;
  const when = resetsAtMs !== null ? `at ${formatResetTime(resetsAtMs)}` : "within the hour";
  if (!offersPro) return `${used} You can import more images ${when}.`;
  return `${used} You can import more ${when}, or upgrade to Pro for ${IMAGE_IMPORTS_PER_HOUR_PRO} image imports an hour.`;
}

/**
 * Pro and Studio's photo fair use (CookPilot `photoFairUseReachedError`,
 * decision D14): after 200 photo imports in 30 days, up to `daily` a day.
 * Null for any other error.
 */
export function imageFairUseDetails(err: unknown): { daily: number; resetsAtMs: number | null } | null {
  const details = (err as { details?: unknown } | null)?.details as Record<string, unknown> | undefined;
  if (!details || details.reason !== "image_fair_use_limit") return null;
  const daily = finiteOrNull(details.limit);
  return daily === null ? null : { daily, resetsAtMs: finiteOrNull(details.resetsAtMs) };
}

/** What a paying cook reads at photo fair use: why, and when it comes back. */
export function imageFairUseMessage({ daily, resetsAtMs }: { daily: number; resetsAtMs: number | null }): string {
  const when =
    resetsAtMs === null
      ? "tomorrow"
      : new Date(resetsAtMs).toLocaleString(undefined, { weekday: "long", hour: "numeric", minute: "2-digit" });
  return `You've imported a lot of photos this month, so photo imports continue at up to ${daily} a day. You can import more ${resetsAtMs === null ? when : `on ${when}`}, or paste the recipe text instead.`;
}

/**
 * What a cook filling a cookbook reads if CookPilot ever refuses a photo for
 * the hour. A book is never held to the hourly limit (Amelia, 2026-11-29), so
 * this names no limit and offers no Pro: only CookPilot's abuse ceiling, or a
 * backend that ignored `forCookbook` (2026-11-30), can bring a book here.
 */
export const BOOK_PHOTOS_PAUSED_MESSAGE =
  "We're reading a lot of photos right now. Give it a few minutes, then try this one again.";

function parseQuota(data: unknown): ImageImportQuota | null {
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  const used = finiteOrNull(record.used);
  const limit = finiteOrNull(record.limit);
  if (used === null || limit === null) return null;
  return {
    used,
    limit,
    resetsAtMs: finiteOrNull(record.resetsAtMs),
    pro: record.pro === true,
    proLimit: finiteOrNull(record.proLimit) ?? IMAGE_IMPORTS_PER_HOUR_PRO,
  };
}

/** This hour's photo imports, from CookPilot. Read-only; it never spends one. */
export async function loadImageImportQuota(): Promise<ImageImportQuota> {
  const { callCookPilotParser } = await import("@/lib/parser");
  const quota = parseQuota(await callCookPilotParser("getImageImportQuota", {}));
  if (!quota) throw new Error("getImageImportQuota returned an unexpected shape");
  return quota;
}
