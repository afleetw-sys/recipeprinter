import { NextResponse, type NextRequest } from "next/server";
import { PARTNER_INVITE_COOKIE, normalizePartnerCode } from "@/lib/partner";

/**
 * A gift invite link: recipeprinter.com/welcome/{code} (made with CookPilot's
 * scripts/recipeprinter-partner-invite.mjs --kind=gift). The same cookie as /partner/{code}, so the
 * code never sits in a URL PostHog records and it survives a phone's sign-in redirect; only the
 * page it lands on, and so the starting wording, differs.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const response = NextResponse.redirect(new URL("/welcome", request.url), 302);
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
