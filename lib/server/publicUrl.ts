import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { isBlockedAddress } from "@/lib/server/publicAddress";

/**
 * Why this server must not fetch `url`, or null when it may.
 *
 * Every route that fetches a URL a stranger typed (`/api/parse`, `/api/pdf-link`)
 * asks this before every hop, so a redirect can't walk a fetch into our own
 * network. One copy, so the routes can't drift apart on what is public.
 */
export async function publicHttpUrlProblem(url: URL): Promise<"scheme" | "private" | null> {
  if (url.protocol !== "http:" && url.protocol !== "https:") return "scheme";

  const hostname = url.hostname.toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    return "private";
  }

  // `URL` keeps the brackets on an IPv6 literal (`[::1]`), and `isIP` rejects
  // them, so a literal used to skip this branch, fail the DNS lookup below, and
  // surface as a generic 500 instead of being named for what it is.
  const literal = hostname.startsWith("[") && hostname.endsWith("]") ? hostname.slice(1, -1) : hostname;
  if (isIP(literal)) return isBlockedAddress(literal) ? "private" : null;

  const addresses = await lookup(hostname, { all: true, verbatim: true });
  if (addresses.length === 0 || addresses.some((address) => isBlockedAddress(address.address))) {
    return "private";
  }
  return null;
}
