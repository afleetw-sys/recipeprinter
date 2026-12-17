import { track } from "@/lib/analytics";

/**
 * Which kind of photo link failed to load, for `photo_unavailable`.
 *
 * - `phone_only`: a `blob:` link, a photo held by one browser that never
 *   reached Storage. Dead on every other device and after the page that made it.
 * - `inline`: a `data:` link, the bytes themselves; these fail only when corrupt.
 * - `our_storage`: one of our uploads in Firebase Storage.
 * - `website`: a recipe website's own copy, which we link to rather than store.
 * - `other`: anything else (a relative or unparseable link).
 */
export type UnavailablePhotoKind = "phone_only" | "inline" | "our_storage" | "website" | "other";

const OUR_STORAGE_HOSTS = new Set(["firebasestorage.googleapis.com", "storage.googleapis.com"]);

/** The kind of `url`, and the website's host when it is one (never the path,
    which can name a person or carry a token). */
export function classifyPhotoUrl(url: string): { kind: UnavailablePhotoKind; host?: string } {
  if (/^blob:/i.test(url)) return { kind: "phone_only" };
  if (/^data:/i.test(url)) return { kind: "inline" };
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { kind: "other" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return { kind: "other" };
  const host = parsed.hostname.toLowerCase();
  if (OUR_STORAGE_HOSTS.has(host) || host.endsWith(".firebasestorage.app")) return { kind: "our_storage" };
  return { kind: "website", host };
}

/** At most this many reports from one page, so a book of dead photos is a
    handful of events, not hundreds. */
const MAX_REPORTS_PER_PAGE = 10;
const reported = new Set<string>();

/**
 * Records that a photo in the book showed as unavailable. Once per link per
 * page, and only while the browser is online: a photo that failed because the
 * connection dropped says nothing about the photo.
 */
export function reportUnavailablePhoto(url: string | undefined | null): void {
  if (!url || reported.has(url) || reported.size >= MAX_REPORTS_PER_PAGE) return;
  if (typeof navigator !== "undefined" && navigator.onLine === false) return;
  reported.add(url);
  const { kind, host } = classifyPhotoUrl(url);
  track("photo_unavailable", { kind, ...(host ? { host } : {}) });
}

/** Tests only. */
export function resetUnavailablePhotoReports(): void {
  reported.clear();
}
