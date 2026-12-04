import { NextResponse } from "next/server";
import { normalizeImportURL } from "@/lib/cookpilot";
import { unwrapRedirectUrl } from "@/lib/importUrl";
import { MAX_PDF_FILE_BYTES, pdfDownloadCandidates } from "@/lib/pdfLink";
import { publicHttpUrlProblem } from "@/lib/server/publicUrl";
import { callerKey, rateLimit } from "@/lib/server/rateLimit";
import { isFromAnotherSite } from "@/lib/server/requestOrigin";
import { requestDeadline, type Deadline } from "@/lib/server/requestDeadline";
import type { ImportFailureCode } from "@/lib/analytics";

/**
 * The PDF behind a link pasted into the Link tab, fetched from here because the
 * browser can't fetch another site's file (see lib/pdfLink). The browser reads
 * it exactly as a PDF chosen in the Photo tab.
 *
 * Only a PDF ever comes back: the body is sniffed for `%PDF-` before a byte is
 * sent, so this can't be used to fetch a page through us. No parser is called
 * and nothing is paid for, but it is still a fetch of any address a stranger
 * types, so every hop goes through the same public-address check as /api/parse.
 *
 * Streamed, because Vercel's 4.5 MB response cap doesn't apply to a stream and
 * an exported cookbook PDF is often bigger than that.
 */
export const runtime = "nodejs";
export const maxDuration = 60;

const REQUEST_BUDGET_MS = 55_000;
/** Per hop, and it bounds the body read too (aborting a fetch errors its stream). */
const HOP_TIMEOUT_MS = 25_000;
const MAX_REDIRECTS = 5;
/** The PDF header may sit after some junk, within the first 1024 bytes (PDF spec). */
const SNIFF_BYTES = 1024;

const LIMIT = 20;
const WINDOW_MS = 10 * 60 * 1000;

const COULD_NOT_OPEN =
  "We couldn't open the PDF from that link. Download it, then choose it in the Photo tab.";
const TOO_LARGE = "That PDF is over 50 MB, which is more than we can read.";

const REQUEST_HEADERS = {
  accept: "application/pdf,*/*;q=0.8",
  "accept-language": "en-US,en;q=0.9",
  "user-agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
};

function fail(error: string, status: number, failure: ImportFailureCode) {
  return NextResponse.json({ success: false, error, failure }, { status });
}

/** Follows redirects by hand so every hop is checked. Null when a hop isn't public. */
async function fetchPublic(start: URL, deadline: Deadline): Promise<Response | null> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (await publicHttpUrlProblem(current)) return null;
    const response = await fetch(current, {
      headers: REQUEST_HEADERS,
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

function startsLikePdf(bytes: Uint8Array): boolean {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, SNIFF_BYTES));
  return head.includes("%PDF-");
}

type Opened =
  | { kind: "pdf"; stream: ReadableStream<Uint8Array>; length: number | null }
  | { kind: "too_large" }
  | { kind: "not_pdf" };

/**
 * Reads far enough to know whether `response` is a PDF, then hands back a
 * stream of the whole file (the bytes already read first) that errors out past
 * the size cap rather than sending an unbounded body on.
 */
async function openPdf(response: Response): Promise<Opened> {
  if (!response.ok || !response.body) return { kind: "not_pdf" };
  const declared = Number(response.headers.get("content-length"));
  const length = Number.isFinite(declared) && declared > 0 ? declared : null;
  if (length !== null && length > MAX_PDF_FILE_BYTES) {
    void response.body.cancel();
    return { kind: "too_large" };
  }

  const reader = response.body.getReader();
  const head: Uint8Array[] = [];
  let headBytes = 0;
  let ended = false;
  while (headBytes < SNIFF_BYTES) {
    const { value, done } = await reader.read();
    if (done) {
      ended = true;
      break;
    }
    head.push(value);
    headBytes += value.byteLength;
  }
  const prefix = new Uint8Array(headBytes);
  let offset = 0;
  for (const chunk of head) {
    prefix.set(chunk, offset);
    offset += chunk.byteLength;
  }
  if (!startsLikePdf(prefix)) {
    void reader.cancel();
    return { kind: "not_pdf" };
  }

  let sent = 0;
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      sent = prefix.byteLength;
      controller.enqueue(prefix);
      if (ended) controller.close();
    },
    async pull(controller) {
      const { value, done } = await reader.read();
      if (done) {
        controller.close();
        return;
      }
      sent += value.byteLength;
      if (sent > MAX_PDF_FILE_BYTES) {
        void reader.cancel();
        controller.error(new Error("pdf too large"));
        return;
      }
      controller.enqueue(value);
    },
    cancel() {
      void reader.cancel();
    },
  });
  return { kind: "pdf", stream, length };
}

export async function POST(request: Request) {
  const deadline = requestDeadline(REQUEST_BUDGET_MS);
  if (isFromAnotherSite(request)) {
    return fail("Imports only work on RecipePrinter itself.", 403, "blocked");
  }
  const limit = rateLimit(`pdf-link:${callerKey(request)}`, LIMIT, WINDOW_MS);
  if (!limit.ok) {
    return NextResponse.json(
      { success: false, error: "That's a lot of imports at once. Wait a moment and try again.", failure: "rate_limited" },
      { status: 429, headers: { "retry-after": String(limit.retryAfterSeconds) } },
    );
  }

  let link: string;
  try {
    const body = (await request.json()) as { url?: unknown };
    if (typeof body.url !== "string" || !body.url.trim()) throw new Error("no url");
    link = new URL(unwrapRedirectUrl(normalizeImportURL(body.url))).toString();
  } catch {
    return fail("That doesn't look like a link. Copy it again and paste it here.", 400, "unknown");
  }

  for (const candidate of pdfDownloadCandidates(link)) {
    let response: Response | null;
    try {
      response = await fetchPublic(candidate, deadline);
    } catch {
      // Unreachable or timed out: the next form of the link may still answer.
      if (deadline.remainingMs() === 0) break;
      continue;
    }
    if (!response) continue;
    const opened = await openPdf(response).catch((): Opened => ({ kind: "not_pdf" }));
    if (opened.kind === "too_large") return fail(TOO_LARGE, 413, "too_large");
    if (opened.kind === "not_pdf") continue;
    console.info(`pdf-link: served  host=${new URL(link).hostname} via=${candidate.hostname}`);
    return new Response(opened.stream, {
      status: 200,
      headers: {
        "content-type": "application/pdf",
        "cache-control": "no-store",
        ...(opened.length !== null ? { "content-length": String(opened.length) } : {}),
      },
    });
  }

  console.warn(`pdf-link: no pdf  host=${new URL(link).hostname}`);
  return fail(COULD_NOT_OPEN, 422, "blocked");
}
