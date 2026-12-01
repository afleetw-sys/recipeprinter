/**
 * Whether a browser sent this request from another website.
 *
 * The routes that spend money upstream (`/api/parse` reaches CookPilot's paid
 * scraper, `/api/card-export` the PDF renderer) are only ever called by the
 * site's own pages, with a relative `fetch`. A browser always sends `Origin` on
 * a cross-site POST, so a page elsewhere that made its visitors call these
 * routes, each from their own IP where no per-IP limit binds, is told apart
 * here. A request with no `Origin` is not a browser on another site (a script
 * calls from its own address and meets the rate limit), so it is let through.
 */
export function isFromAnotherSite(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (origin === null) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    // "null" (a sandboxed frame, a file) or anything unparsable.
    return true;
  }
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  return originHost.toLowerCase() !== host.toLowerCase();
}
