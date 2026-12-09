import { NextResponse, type NextRequest } from "next/server";
import { PARTNER_INVITE_COOKIE, normalizePartnerCode } from "@/lib/partner";

/**
 * A partner invite link: recipeprinter.com/partner/{code} (made with CookPilot's
 * scripts/recipeprinter-partner-invite.mjs).
 *
 * Like /invite/{code}, the code goes into a short-lived cookie and the visitor
 * lands on /partner, so it never sits in a URL PostHog records, and it survives
 * a phone's sign-in redirect.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const response = NextResponse.redirect(new URL("/partner", request.url), 302);
  const code = normalizePartnerCode((await params).code);
  if (code) {
    response.cookies.set(PARTNER_INVITE_COOKIE, code, {
      path: "/",
      maxAge: 30 * 24 * 60 * 60,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:",
    });
  }
  response.headers.set("X-Robots-Tag", "noindex");
  return response;
}
