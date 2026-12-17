import { NextResponse } from "next/server";
import { bearerToken, checkIdToken } from "@/lib/server/cookbookAccess";
import { publicHttpUrlProblem } from "@/lib/server/publicUrl";
import { rateLimit } from "@/lib/server/rateLimit";
import { isFromAnotherSite } from "@/lib/server/requestOrigin";
import { requestDeadline, type Deadline } from "@/lib/server/requestDeadline";
import { sniffImageType } from "@/lib/imageSniff";

/**
 * A recipe website's photo, fetched from here so the cook's browser can store
 * its own copy in Storage (lib/websitePhotoCopy). A website's photo is a link
 * to that site: when the site later blocks us, moves the file or lets a signed
 * link expire, the book shows "Photo unavailable" and the export loses it. The
 * browser can't fetch another site's image bytes itself (CORS), and this server
 * has no Storage credentials, so it only fetches; the upload is the cook's own,
 * under the Storage rule every photo meets.
 *
 * Signed in only, images only (sniffed from the bytes, never SVG), at most
 * 15 MB, and every hop goes through the same public-address check as
 * /api/parse, so it can't be used to reach anything but a public image.
 */
export const runtime = "nodejs";
export const maxDuration = 30;

const REQUEST_BUDGET_MS = 25_000;
const HOP_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 5;
export const MAX_WEBSITE_PHOTO_BYTES = 15 * 1024 * 1024;
/** Per account: a 400-recipe library copies in a few minutes, a little at a time. */
const LIMIT = 600;
const WINDOW_MS = 10 * 60 * 1000;

const REQUEST_HEADERS = {
  accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9",
  "user-agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

function fail(reason: string, status: number) {
  return NextResponse.json({ ok: false, reason }, { status, headers: { "cache-control": "no-store" } });
}

/** Follows redirects by hand so every hop is checked. Null when a hop isn't public. */
async function fetchPublic(start: URL, deadline: Deadline): Promise<Response | null> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (await publicHttpUrlProblem(current)) return null;
    const response = await fetch(current, {
      // Many image hosts refuse a request that doesn't come from their own site.
      headers: { ...REQUEST_HEADERS, referer: `${current.origin}/` },
      redirect: "manual",
      signal: deadline.signal(HOP_TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      void response.body?.cancel();
      if (!location) return null;
      current = new URL(location, current);
      continue;
    }
    return response;
  }
  return null;
}

/** The whole body, or null past the cap. */
async function readCapped(response: Response): Promise<Uint8Array | null> {
  const declared = Number(response.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_WEBSITE_PHOTO_BYTES) {
    void response.body?.cancel();
    return null;
  }
  if (!response.body) return new Uint8Array(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_WEBSITE_PHOTO_BYTES) {
      void reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function POST(request: Request) {
  const deadline = requestDeadline(REQUEST_BUDGET_MS);
  if (isFromAnotherSite(request)) return fail("blocked", 403);

  const idToken = bearerToken(request);
  if (!idToken) return fail("sign_in", 401);
  const check = await checkIdToken(idToken);
  if (!check.ok) return fail("sign_in", check.kind === "unavailable" ? 503 : 401);

  const limit = rateLimit(`website-photo:${check.uid}`, LIMIT, WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { ok: false, reason: "rate_limited" },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds), "cache-control": "no-store" } },
    );
  }

  let target: URL;
  try {
    const body = (await request.json()) as { url?: unknown };
    if (typeof body.url !== "string") throw new Error("no url");
    target = new URL(body.url);
  } catch {
    return fail("bad_url", 400);
  }

  let response: Response | null;
  try {
    response = await fetchPublic(target, deadline);
  } catch {
    return fail("unreachable", 502);
  }
  if (!response) return fail("not_public", 422);
  if (!response.ok) {
    void response.body?.cancel();
    return fail(`status_${response.status}`, 502);
  }
  const bytes = await readCapped(response).catch(() => null);
  if (!bytes) return fail("too_large", 413);
  const type = sniffImageType(bytes);
  if (!type) return fail("not_image", 422);

  // A stream, because Vercel caps a buffered response at 4.5 MB.
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(bytes);
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "content-type": type, "content-length": String(bytes.byteLength), "cache-control": "no-store" },
  });
}
