/**
 * A partner's referral code and the cookie that carries it: pure, so the /p/{CODE} route can use
 * it without the browser-only half in lib/affiliate.ts.
 */
export const AFFILIATE_COOKIE = "rp_affiliate";
/** Match CLICK_WINDOW_MS in CookPilot's recipePrinterAffiliateRules.ts. */
export const AFFILIATE_COOKIE_DAYS = 90;
/** Match normalizeAffiliateCode in CookPilot's recipePrinterAffiliateRules.ts. */
const CODE_PATTERN = /^[A-Z0-9_-]{3,40}$/;

export function normalizeAffiliateCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

/** The cookie's value: the code and when it was clicked, `JANE.1733400000000`. */
export function affiliateCookieValue(code: string, clickedAtMs: number): string {
  return `${code}.${Math.round(clickedAtMs)}`;
}

export function parseAffiliateCookie(value: string | null | undefined): { code: string; clickedAtMs: number } | null {
  if (!value) return null;
  const dot = value.lastIndexOf(".");
  const code = normalizeAffiliateCode(dot === -1 ? value : value.slice(0, dot));
  if (!code) return null;
  const clickedAtMs = dot === -1 ? NaN : Number(value.slice(dot + 1));
  return { code, clickedAtMs: Number.isFinite(clickedAtMs) ? clickedAtMs : Date.now() };
}
