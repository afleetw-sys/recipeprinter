import { NextResponse, type NextRequest } from "next/server";
import {
  AFFILIATE_COOKIE,
  AFFILIATE_COOKIE_DAYS,
  affiliateCookieValue,
  normalizeAffiliateCode,
  parseAffiliateCookie,
} from "@/lib/affiliateCode";

/**
 * A partner's referral link: recipeprinter.com/p/{CODE} (lib/affiliate.ts).
 *
 * Leaves the code in a first-party cookie and sends the visitor on. It reads no database, so it
 * can't fail or slow the visit, and it decides nothing: an unknown code is simply refused when
 * it's claimed after sign-in. A cookie already there is never replaced, so the first partner's
 * link wins. Set by the server, so Safari keeps it the full 90 days (it caps script-set cookies
 * at 7).
 *
 * `?to=/some/page` sends the visitor to a page of ours instead of the homepage. Only a path on
 * this site is accepted, so the link can't be used to bounce people elsewhere.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = normalizeAffiliateCode((await params).code);
  const to = request.nextUrl.searchParams.get("to");
  const safePath = to && /^\/(?![/\\])/.test(to) ? to : "/";
  const target = new URL(safePath, request.url);
  // Same origin only, whatever the path's spelling turned out to mean.
  if (target.origin !== request.nextUrl.origin) target.href = new URL("/", request.url).href;
  if (code) {
    // Shows up as the traffic source in PostHog; the money is decided by the cookie's claim.
    target.searchParams.set("utm_source", "partner");
    target.searchParams.set("utm_medium", "referral");
    target.searchParams.set("utm_campaign", code.toLowerCase());
  }

  const response = NextResponse.redirect(target, 302);
  if (code && !parseAffiliateCookie(request.cookies.get(AFFILIATE_COOKIE)?.value)) {
    response.cookies.set(AFFILIATE_COOKIE, affiliateCookieValue(code, Date.now()), {
      path: "/",
      maxAge: AFFILIATE_COOKIE_DAYS * 24 * 60 * 60,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
    });
  }
  response.headers.set("X-Robots-Tag", "noindex");
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}
