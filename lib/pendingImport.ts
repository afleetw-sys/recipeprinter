// ─────────────────────────────────────────────────────────────────────────────
// Pending-import handoff.
//
// The SEO landing pages don't embed the full print workspace any more — they show
// a light capture input (URL / paste / photo) and then hand the visitor off to the
// real app at "/", already importing. This module is the carrier that survives that
// one client navigation.
//
// URL / text / CookPilot payloads are small and go in sessionStorage (which also
// self-clears when the tab closes — the right lifetime for pasted recipe text we
// never want to persist). A photo is a multi-megabyte JPEG data-URL, too big for
// sessionStorage's ~5MB budget, so its bytes live in IndexedDB with only a tiny
// descriptor in sessionStorage pointing at them.
//
// Every read is consume-and-delete: `takePendingImport()` returns the payload once
// and removes it, so a refresh can't re-import and nothing lingers.
//
// Storage is the carrier, not a condition of the handoff. When it refuses
// (WebKit private browsing won't put a File in IndexedDB, a full quota, a
// throwing sessionStorage), the payload is held in this module instead: every
// caller reaches /print with `router.push`, a client navigation in the same
// document, so module state is still there when /print mounts. Only a reload or
// a new tab loses it.
// ─────────────────────────────────────────────────────────────────────────────

import { idbStore } from "@/lib/idb";
import { sessionStore } from "@/lib/storage";
import type { QueueItem } from "@/types/recipe";

const DESCRIPTOR_KEY = "recipeprinter:pending-import:v1";
const IDB_IMAGES_KEY = "images";

// Its own database, separate from lib/localPhotos.ts's — see the note at the
// top of that file for why two modules must not share one. Only the plumbing
// is shared (lib/idb.ts).
const pendingImages = idbStore("recipeprinter", 1, "pending-import");

/** What the capture block asks the app to import on arrival. `ready` carries
    already-parsed recipes, whatever library they came from. */
export type PendingImport =
  /** Nothing to import: a cookbook begun with no recipes in it. Carries only
      the choice already stamped on the project (`cookbookIntent`). */
  | { kind: "empty" }
  | { kind: "url"; url: string }
  | { kind: "text"; text: string }
  | { kind: "ready"; recipes: QueueItem[] }
  /**
   * Photos as the cook chose them, still undecoded.
   *
   * The handoff used to carry data URLs, which meant the decode — a downscale
   * per file, and for HEIC a libheif transcode — ran on the page the cook was
   * leaving, with nothing on screen but a spinner, before the navigation was
   * allowed to start. That is the slowest handoff in the product spent on the
   * page least able to describe it.
   *
   * Handing over the files instead moves that work to /print, where
   * `addImageFiles` already owns exactly this shape: placeholder first, decode
   * and parse inside `runParse`. What stays behind on the way out is only the
   * cheap determination — format, count, per-file and total size
   * (`validateImageFiles`) — which is what "is this even importable" needs and
   * answers in microseconds.
   */
  | { kind: "imageFiles"; files: File[]; label: string }
  /**
   * The pre-decoded form. No longer written by anything; still read, because a
   * descriptor stashed before a deploy can be sitting in a tab after it — the
   * same reason `cookpilot` below is still understood.
   */
  | { kind: "images"; images: string[]; label: string };

// The sessionStorage descriptor never carries image bytes — for `images` it holds
// only the label and defers the data-URLs to IndexedDB.
type StoredDescriptor =
  | { kind: "empty" }
  | { kind: "url"; url: string }
  | { kind: "text"; text: string }
  | { kind: "ready"; recipes: QueueItem[] }
  // What "ready" was called when CookPilot was the only library source. A
  // descriptor written before a deploy can still be sitting in a tab after it.
  | { kind: "cookpilot"; recipes: QueueItem[] }
  | { kind: "images"; label: string };

/** Whether IndexedDB handed back the files form or the legacy data-URL form. */
function isFileList(value: unknown): value is File[] {
  return Array.isArray(value) && value.length > 0 && value[0] instanceof File;
}

/**
 * The same file, no longer resting on its IndexedDB record. In Safari a stored
 * `File` can turn unreadable when its record is deleted, unless its bytes were
 * read first: that failed 11 of 71 iPhone photo imports started on the home
 * page or a landing page (December 2026), while the first page's own copy of
 * the photo, still in memory, hid it the rest of the time.
 */
async function readIntoMemory(file: File): Promise<File> {
  try {
    return new File([await file.arrayBuffer()], file.name, { type: file.type, lastModified: file.lastModified });
  } catch {
    // Already unreadable: the import says so, as it does for any such photo.
    return file;
  }
}

/**
 * The payload storage refused, waiting for /print in this document. Set only by
 * `stashPendingImport`, and consumed by `takePendingImport` like a stored one.
 */
let heldInMemory: PendingImport | null = null;

/**
 * Store a pending import and return true once /print can collect it. Callers
 * navigate with `router.push` only after this resolves true. When storage
 * refuses, the payload is held in memory instead (see the note at the top), so
 * a refusal no longer costs the cook their photo.
 */
export async function stashPendingImport(payload: PendingImport): Promise<boolean> {
  // A fresh capture supersedes any earlier abandoned one.
  clearPendingImport();
  if (await persist(payload)) return true;
  // Whatever half-landed is useless without the other half.
  clearPendingImport();
  heldInMemory = payload;
  return true;
}

async function persist(payload: PendingImport): Promise<boolean> {
  if (payload.kind === "imageFiles" || payload.kind === "images") {
    // Files and data URLs go to the same IndexedDB key, under the same
    // descriptor: both are "the photos", and which form they are in is
    // something the read below can see for itself. A `File` survives the trip
    // because IndexedDB stores a structured clone, not JSON.
    const bytes = payload.kind === "imageFiles" ? payload.files : payload.images;
    if (!(await pendingImages.put(IDB_IMAGES_KEY, bytes))) return false;
    const descriptor: StoredDescriptor = { kind: "images", label: payload.label };
    return sessionStore.setJson(DESCRIPTOR_KEY, descriptor);
  }

  return sessionStore.setJson(DESCRIPTOR_KEY, payload);
}

/** Read the pending import exactly once, removing it (and any IndexedDB bytes). */
export async function takePendingImport(): Promise<PendingImport | null> {
  if (heldInMemory) {
    const held = heldInMemory;
    clearPendingImport();
    return held;
  }
  const descriptor = sessionStore.getJson<StoredDescriptor>(DESCRIPTOR_KEY);
  sessionStore.remove(DESCRIPTOR_KEY);
  if (!descriptor) return null;

  if (descriptor.kind === "images") {
    // Read once by whoever removed the descriptor above, so nothing else can be
    // handed the same photos before they're deleted.
    const stored = await pendingImages.get<string[] | File[]>(IDB_IMAGES_KEY);
    const files = isFileList(stored) ? await Promise.all(stored.map(readIntoMemory)) : null;
    void pendingImages.remove(IDB_IMAGES_KEY);
    if (files) return { kind: "imageFiles", files, label: descriptor.label };
    if (!stored || stored.length === 0) return null;
    return { kind: "images", images: stored as string[], label: descriptor.label };
  }

  if (descriptor.kind === "cookpilot") return { kind: "ready", recipes: descriptor.recipes };

  return descriptor;
}

/**
 * Is an import already on its way in, without consuming it?
 *
 * Synchronous on purpose, and that is the whole point: `takePendingImport` is
 * async because image bytes live in IndexedDB, so a page asking "am I about to
 * receive recipes" could not get an answer until after its first paint — by
 * which time it had already committed to a whole-page loading screen. The
 * descriptor is in sessionStorage and answers on the first render.
 *
 * Deliberately does NOT read the bytes or clear anything. It is a question, and
 * `takePendingImport` remains the only way to collect the payload.
 */
export function hasPendingImport(): boolean {
  if (heldInMemory) return true;
  return sessionStore.getJson<StoredDescriptor>(DESCRIPTOR_KEY) !== null;
}

/** Drop any waiting pending import without consuming it (best-effort). */
export function clearPendingImport(): void {
  heldInMemory = null;
  sessionStore.remove(DESCRIPTOR_KEY);
  void pendingImages.remove(IDB_IMAGES_KEY);
}
