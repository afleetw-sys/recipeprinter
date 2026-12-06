/**
 * Referral tracking: which partner sent this account (docs/affiliate-program-plan.md, phase 1).
 *
 * A partner's link, recipeprinter.com/p/{CODE} (app/p/[code]/route.ts), leaves a first-party
 * cookie for 90 days. A `?code=` discount link is remembered by lib/discountCode. Once someone is
 * signed in, `claimAffiliateIfPending` hands whichever of the two they hold to CookPilot's
 * `recipePrinterAffiliate`, which decides everything: whose code it is, whether the account can
 * still be credited, and that the first partner keeps it for good. Nothing here is trusted.
 *
 * Cheap on purpose: for the visitor with neither a cookie nor a code (almost everyone) this reads
 * one cookie string and one localStorage key, and never loads Firebase Functions.
 */
import { rememberedDiscountCode } from "@/lib/discountCode";
import { setPersonPropertiesOnce } from "@/lib/analytics";
import { AFFILIATE_COOKIE, normalizeAffiliateCode, parseAffiliateCookie } from "@/lib/affiliateCode";

/** Which account and codes have had their answer, so a code is sent once per account. */
const CLAIMED_KEY = "rp.affiliateClaim";

function readCookie(): { code: string; clickedAtMs: number } | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${AFFILIATE_COOKIE}=([^;]*)`));
  return match ? parseAffiliateCookie(decodeURIComponent(match[1])) : null;
}

function forgetCookie(): void {
  document.cookie = `${AFFILIATE_COOKIE}=; path=/; max-age=0; samesite=lax`;
}

function claimKey(uid: string, link: string | null, discount: string | null): string {
  return `${uid}|${link ?? ""}|${discount ?? ""}`;
}

function alreadyAnswered(key: string): boolean {
  try {
    return window.localStorage.getItem(CLAIMED_KEY) === key;
  } catch {
    return false;
  }
}

function rememberAnswered(key: string): void {
  try {
    window.localStorage.setItem(CLAIMED_KEY, key);
  } catch {
    // Private mode: the server answers "already" next time, at the cost of one call.
  }
}

type ClaimResult =
  | { status: "claimed"; code: string }
  | { status: "already" }
  | { status: "refused"; reason: "no_code" | "unknown_code" | "own_code" | "existing_customer" };

let inFlight: Promise<void> | null = null;

/**
 * Sends a held link code and/or discount code for the signed-in account, once. Never throws and
 * never blocks anything: the claim is a background step, and a failure (offline, App Check)
 * leaves the cookie for the next page load to try again.
 */
export function claimAffiliateIfPending(uid: string, typedDiscountCode: string | null = null): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  const cookie = readCookie();
  const discount = normalizeAffiliateCode(typedDiscountCode ?? rememberedDiscountCode());
  if (!cookie && !discount) return Promise.resolve();
  const key = claimKey(uid, cookie?.code ?? null, discount);
  if (alreadyAnswered(key)) {
    if (cookie) forgetCookie();
    return Promise.resolve();
  }
  if (inFlight) return inFlight;

  inFlight = (async () => {
    try {
      const [{ httpsCallable }, { getFns }] = await Promise.all([
        import("firebase/functions"),
        import("@/lib/firebase/functions"),
      ]);
      const result = (
        await httpsCallable(getFns(), "recipePrinterAffiliate")({
          op: "claim",
          link: cookie?.code,
          discount,
          clickedAtMs: cookie?.clickedAtMs,
        })
      ).data as ClaimResult;
      // Every answer is final for these codes on this account, so the cookie has done its job.
      rememberAnswered(key);
      if (cookie) forgetCookie();
      if (result.status === "claimed") setPersonPropertiesOnce({ referred_by_partner: result.code });
    } catch {
      // Left in place for the next page load.
    } finally {
      inFlight = null;
    }
  })();
  return inFlight;
}
