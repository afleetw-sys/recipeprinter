import { localStore } from "@/lib/storage";
import type { QueueItem } from "@/types/recipe";

/**
 * Copies recipe websites' photos into the cook's own Storage.
 *
 * An imported recipe's photo is a link to the website's copy. When the site
 * later blocks us, moves the file or lets a signed link expire (social media
 * photos do), the book shows "Photo unavailable" and an export can't include
 * it. A copy in Storage lasts as long as the book.
 *
 * A few at a time, after a save lands (app/print/state/autosave.ts), never in
 * the save's own way: a 300-recipe library copies over a few minutes while the
 * cook works. The book then points at the copy, and the next autosave writes
 * it. A photo a site won't give us is left as the website's link and not asked
 * for again for a week.
 */

/** At most this many photos per pass, so one pass is a few seconds of work. */
export const WEBSITE_PHOTOS_PER_PASS = 12;
const COPY_CONCURRENCY = 3;
const FAILURES_KEY = "recipeprinter:website-photo-failures:v1";
const FAILURE_QUIET_MS = 7 * 24 * 60 * 60 * 1000;
const FAILURES_MAX = 500;

const OUR_HOSTS = [
  "firebasestorage.googleapis.com",
  "storage.googleapis.com",
  "recipeprinter.com",
  "www.recipeprinter.com",
  "staging.recipeprinter.com",
];

/** Whether `url` is a website's photo: an absolute web link that isn't ours. */
export function isWebsitePhotoUrl(url: string | undefined | null): url is string {
  if (!url) return false;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
  const host = parsed.hostname.toLowerCase();
  return !OUR_HOSTS.includes(host) && !host.endsWith(".firebasestorage.app") && host !== "localhost";
}

function recentFailures(now: number): Record<string, number> {
  const stored = localStore.getJson<Record<string, number>>(FAILURES_KEY);
  if (!stored || typeof stored !== "object") return {};
  return Object.fromEntries(
    Object.entries(stored).filter(([, at]) => typeof at === "number" && now - at < FAILURE_QUIET_MS),
  );
}

function recordFailures(urls: string[], now: number): void {
  if (urls.length === 0) return;
  const entries = Object.entries(recentFailures(now)).filter(([url]) => !urls.includes(url));
  for (const url of urls) entries.push([url, now]);
  localStore.setJson(FAILURES_KEY, Object.fromEntries(entries.slice(-FAILURES_MAX)));
}

/** The recipes' website photos still to copy, in book order, one per distinct link. */
export function websitePhotosToCopy(items: readonly QueueItem[] | null, now = Date.now()): string[] {
  if (!items) return [];
  const failed = recentFailures(now);
  const urls = new Set<string>();
  for (const item of items) {
    const image = item.recipe?.image;
    if (isWebsitePhotoUrl(image) && !(image in failed)) urls.add(image);
  }
  return Array.from(urls);
}

/** One photo: the website's bytes through our server, then the cook's upload.
    `kept` when the site refused (remember it), `retry` when it may work later. */
export type CopyOutcome = { url: string } | { failed: "kept" | "retry" };

export interface CopyDeps {
  idToken: () => Promise<string | null>;
  fetch?: typeof fetch;
  store: (blob: Blob) => Promise<string>;
}

export async function copyWebsitePhoto(url: string, deps: CopyDeps): Promise<CopyOutcome> {
  const token = await deps.idToken().catch(() => null);
  if (!token) return { failed: "retry" };
  let response: Response;
  try {
    response = await (deps.fetch ?? fetch)("/api/website-photo", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
      body: JSON.stringify({ url }),
    });
  } catch {
    return { failed: "retry" };
  }
  if (!response.ok) {
    // The site's own answer (blocked, gone, not an image, too big) won't change
    // tomorrow; ours (signed out, busy, down) may.
    const ours = response.status === 401 || response.status === 429 || response.status === 503;
    return { failed: ours ? "retry" : "kept" };
  }
  try {
    return { url: await deps.store(await response.blob()) };
  } catch {
    return { failed: "retry" };
  }
}

export interface CopyPass {
  /** Website link → its Storage copy. */
  copied: Map<string, string>;
  /** Links the site refused (not asked for again for a week). */
  refused: string[];
}

/** Copies up to `WEBSITE_PHOTOS_PER_PASS` of the book's website photos. */
export async function copyWebsitePhotosPass(
  items: readonly QueueItem[] | null,
  deps: CopyDeps,
  now = Date.now(),
): Promise<CopyPass> {
  const queue = websitePhotosToCopy(items, now).slice(0, WEBSITE_PHOTOS_PER_PASS);
  const copied = new Map<string, string>();
  const refused: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < queue.length) {
      const url = queue[next++]!;
      const outcome = await copyWebsitePhoto(url, deps);
      if ("url" in outcome) copied.set(url, outcome.url);
      else if (outcome.failed === "kept") refused.push(url);
    }
  };
  await Promise.all(Array.from({ length: Math.min(COPY_CONCURRENCY, queue.length) }, worker));
  recordFailures(refused, now);
  return { copied, refused };
}

/** Item id → Storage link, for the queue's `adoptUploadedPhotos`. */
export function copiedRecipePhotos(items: readonly QueueItem[] | null, copied: ReadonlyMap<string, string>): Map<string, string> {
  const byItem = new Map<string, string>();
  for (const item of items ?? []) {
    const image = item.recipe?.image;
    const url = image ? copied.get(image) : undefined;
    if (url) byItem.set(item.id, url);
  }
  return byItem;
}
