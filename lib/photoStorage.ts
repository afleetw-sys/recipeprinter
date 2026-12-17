import { getFirebaseAuth, firebaseConfigured } from "./firebase/client";
import { holdWork } from "@/lib/workInProgress";
import { encodePhotoJpeg, encodePreviewJpeg, fileToCoverBlob, normalizePhotoBlob } from "./coverPhoto";
import { HAS_PREVIEW_SUFFIX, PREVIEW_MAX_DIMENSION, PREVIEW_TOKEN_PARAM, previewPathFor } from "./photoPreview";
import type {
  CookbookFrontMatter,
  CoverConfig,
  QueueItem,
  RecipePagePlacement,
  Section,
  StashedCookbook,
} from "@/types/recipe";
import { recipePrinterUserPhotoRoot } from "./firebase/recipePrinterPaths";

// Cookbook/recipe photos live in Firebase Storage, and only their download URL
// is ever stored in the queue / project meta / saved Firestore doc — never the
// base64 bytes. That's what keeps sessionStorage under its ~5MB cap while
// editing and keeps a saved project's document under Firestore's 1MB limit.
//
// Storage rules keep signed-in uploads under their UID and anonymous uploads
// under a browser-owned capability prefix. Images remain publicly readable so
// saved books and print/export URLs continue to render.
// Moved to lib/anonymousOwner.ts so lib/parser.ts can reach it without pulling
// this module's Firebase imports into the bundle of every page that can import
// a recipe. Re-exported because plenty of code already asks for it here, and
// this is still where it is used.
export { ANONYMOUS_OWNER_STORAGE_KEY, anonymousOwnerId } from "@/lib/anonymousOwner";

/**
 * Whether a real account is signed in: not signed out, and not an anonymous
 * Firebase session. Only an account uploads photos. A signed-out cook's
 * photos stay in the browser (lib/localPhotos) until the book is saved to an
 * account, so nothing is ever stored for a book nobody keeps.
 */
export function hasAccountSession(): boolean {
  try {
    const user = getFirebaseAuth().currentUser;
    return Boolean(user && !user.isAnonymous);
  } catch {
    return false;
  }
}

/** How long a photo waits for a saved session to come back before it is
    treated as signed out. Restoring takes well under a second normally; this
    only bounds a session that never settles. */
const SESSION_RESTORE_WAIT_MS = 10_000;

/**
 * `hasAccountSession`, asked once Firebase has finished restoring a saved
 * session. Asked any earlier, a signed-in cook reads as signed out: photo
 * imports start as /print loads, so every photo of hers was kept in one
 * phone's browser instead of uploaded, and some were saved as links that died
 * with that tab (2026-12-16).
 */
async function accountSessionSettled(): Promise<boolean> {
  if (hasAccountSession()) return true;
  try {
    const ready = getFirebaseAuth().authStateReady?.();
    if (ready) {
      let timer: ReturnType<typeof setTimeout> | undefined;
      await Promise.race([ready, new Promise((resolve) => (timer = setTimeout(resolve, SESSION_RESTORE_WAIT_MS)))]);
      clearTimeout(timer);
    }
  } catch {
    // No auth to wait for: signed out.
  }
  return hasAccountSession();
}

/**
 * How long a browser may keep a photo without asking again. Every photo path
 * is written once and never overwritten (a new photo gets a new path), so a
 * cached copy can never go stale. Without it Firebase serves
 * `private, max-age=0` and every photo on every page was re-checked with the
 * server on each visit (measured on staging, 2026-12-08). `private` keeps the
 * download URL, which carries its token, out of shared caches.
 */
export const PHOTO_CACHE_CONTROL = "private, max-age=31536000, immutable";

function newPhotoPath(uid: string, withPreview: boolean): string {
  const stamp = Date.now();
  const rand = Math.random().toString(36).slice(2, 10);
  return `${recipePrinterUserPhotoRoot(uid)}/${stamp}-${rand}${withPreview ? HAS_PREVIEW_SUFFIX : ".jpg"}`;
}

/**
 * The miniature copy of `blob` (lib/photoPreview), or null when there's no
 * point (already small) or it can't be made. Never stops the photo itself
 * from being stored.
 */
async function previewOf(blob: Blob): Promise<Blob | null> {
  try {
    const preview = await encodePreviewJpeg(blob, PREVIEW_MAX_DIMENSION);
    return preview.size > 0 && preview.size < blob.size * 0.8 ? preview : null;
  } catch {
    return null;
  }
}

/** A stale-build reload waits for an upload under way (lib/staleBuildRecovery). */
async function uploadBlob(blob: Blob): Promise<string> {
  const release = holdWork("photo-upload");
  try {
    return await uploadBlobNow(blob);
  } finally {
    release();
  }
}

async function uploadBlobNow(blob: Blob): Promise<string> {
  if (!firebaseConfigured()) {
    throw new Error("Photo uploads are temporarily unavailable.");
  }
  // Never for a signed-out or anonymous session: see `hasAccountSession`.
  // Callers keep the local copy when this throws (`materializeOrKeep`).
  const uid = hasAccountSession() ? getFirebaseAuth().currentUser?.uid : undefined;
  if (!uid) throw new Error("Sign in to save photos.");
  // `firebase/storage` reached through `await import` rather than at module
  // scope. This module is imported statically by the print page and the image
  // picker, so a top-level import put the Storage SDK in front of first paint
  // on every route that can show a photo — for a code path that does nothing
  // until somebody actually adds one. `lib/firebase/storage.ts` is lazy about
  // *initializing* Storage, which is a different thing from keeping it out of
  // the bundle.
  const [{ getDownloadURL, ref, uploadBytes }, { getFirebaseStorage }] = await Promise.all([
    import("firebase/storage"),
    import("./firebase/storage"),
  ]);
  const storage = getFirebaseStorage();
  // The preview goes up first, so an original whose name says it has one
  // always does. If it can't be stored the original goes up without the mark,
  // and miniatures draw it as before.
  const preview = await previewOf(blob);
  let path = newPhotoPath(uid, Boolean(preview));
  // The preview's own download token, carried in the original's link: with App
  // Check enforced on production Storage a preview can only be read through a
  // token, and a client can't give it the original's (lib/photoPreview). Without
  // one the miniature asks with the original's token, and falls back to the
  // original if the preview doesn't accept it.
  let previewToken: string | null = null;
  if (preview) {
    const previewRef = ref(storage, previewPathFor(path));
    try {
      await uploadBytes(previewRef, preview, { contentType: "image/jpeg", cacheControl: PHOTO_CACHE_CONTROL });
    } catch {
      path = newPhotoPath(uid, false);
    }
    // Stored, so the name keeps its mark even if its token can't be read now;
    // the backfill gives such a preview the original's token later.
    if (path.endsWith(HAS_PREVIEW_SUFFIX)) {
      previewToken = await getDownloadURL(previewRef)
        .then((link) => new URL(link).searchParams.get("token"))
        .catch(() => null);
    }
  }
  const objectRef = ref(storage, path);
  await uploadBytes(objectRef, blob, { contentType: await imageContentType(blob), cacheControl: PHOTO_CACHE_CONTROL });
  const url = await getDownloadURL(objectRef);
  return previewToken ? withPreviewToken(url, previewToken) : url;
}

/** `url` with its preview's token recorded (lib/photoPreview `PREVIEW_TOKEN_PARAM`). */
function withPreviewToken(url: string, token: string): string {
  return `${url}${url.includes("?") ? "&" : "?"}${PREVIEW_TOKEN_PARAM}=${encodeURIComponent(token)}`;
}

/** Downscales an uploaded file and stores it in Firebase Storage; resolves to
    its download URL (what callers persist in place of the image bytes). */
export async function uploadPhotoFile(file: File): Promise<string> {
  return uploadBlob(await fileToCoverBlob(file));
}

/**
 * A photo the cook just picked, as a URL to put in the book.
 *
 * Signed in, it uploads now: that book autosaves, so the photo has somewhere
 * durable to land. Signed out, it stays in this browser (lib/localPhotos) and
 * uploads only once the book is saved to an account, the same rule Paprika
 * photos follow. Uploading every signed-out pick filled Storage with photos
 * from books nobody kept, in a folder nothing cleans up.
 */
export async function storePickedPhotoFile(file: File): Promise<string> {
  const blob = await fileToCoverBlob(file);
  if (!(await accountSessionSettled())) {
    const { putPickedPhoto } = await import("@/lib/localPhotos");
    // Where this browser cannot hold it (Safari private mode, a full quota),
    // the photo lives for this visit only rather than being uploaded.
    return (await putPickedPhoto(blob)) ?? URL.createObjectURL(blob);
  }
  return uploadBlob(blob);
}

/**
 * An image that only exists in this browser: base64 bytes inline (`data:`), or
 * a blob URL pointing at something we are holding locally and haven't uploaded
 * (a Paprika photo — see lib/localPhotos.ts).
 *
 * Both are broken data in a saved document. A data URL blows Firestore's 1MB
 * per-document limit; a blob URL is worse, because it *looks* like a URL and
 * then resolves to nothing the moment the document that minted it is gone —
 * on another device, in the PDF renderer, in next week's tab.
 */
export function isLocalImage(value: string | undefined | null): value is string {
  return typeof value === "string" && (value.startsWith("data:") || value.startsWith("blob:"));
}

/** Uploads a browser-local image URL to Storage and returns its download URL.
    Used by the save-time sweep to evict anything that would not survive the
    trip into a Firestore document. Remote URLs and empties pass through.

    Normalized on the way through, like every photo added by hand. This used to
    upload the raw bytes, which made a Paprika import the one way to get an
    uncapped full-resolution photo into a book — and the renderer passes each
    photo's original bytes straight into the PDF, so those landed whole in the
    file people download. `normalizePhotoBlob` is the tolerant encoder on
    purpose: this runs mid-save and mid-export, where a photo that fails to
    re-encode must still reach Storage rather than vanish from the book. */
/** Stores a photo's bytes the way every swept photo is stored (normalized,
    in this account's folder) and returns its download URL. For a website's
    photo fetched through /api/website-photo (lib/websitePhotoCopy). */
export async function storePhotoBlob(blob: Blob): Promise<string> {
  return uploadBlob(await uploadablePhotoBlob(blob));
}

export async function materializeDataUrl(value: string | undefined): Promise<string | undefined> {
  if (!isLocalImage(value)) return value;
  const blob = await (await fetch(value)).blob();
  return uploadBlob(await uploadablePhotoBlob(blob));
}

/** The largest photo Storage accepts: storage.rules `validImage`. */
const STORAGE_MAX_BYTES = 12 * 1024 * 1024;

/** Long edges tried, in order, for a photo still too big to store. The first
    is lib/coverPhoto `PHOTO_MAX_DIMENSION` again, through the other decoder. */
const SMALLER_EDGES = [2560, 2048, 1600, 1200];

/**
 * A readable photo in a form Storage's rule accepts: an image type, under
 * 12 MB. `normalizePhotoBlob` hands back the original when it can't re-encode
 * it at full size, and a large phone original then stayed over the limit and
 * was refused on every save and export (2026-12-17: five photos of a 248-photo
 * book). Smaller sizes and the other decoder are tried before giving up.
 */
async function uploadablePhotoBlob(source: Blob): Promise<Blob> {
  let photo = await normalizePhotoBlob(source);
  if (photo.size >= STORAGE_MAX_BYTES) {
    for (const max of SMALLER_EDGES) {
      try {
        const smaller = await encodePhotoJpeg(source, max);
        if (smaller.size > 0 && smaller.size < STORAGE_MAX_BYTES) {
          photo = smaller;
          break;
        }
      } catch {
        // Next size down.
      }
    }
  }
  return photo;
}

/**
 * The image type for `blob`'s bytes when its own type isn't one. Storage only
 * takes an image/* type, and a photo fetched back from a `data:` or `blob:` URL
 * can come typed application/octet-stream, or untyped.
 */
async function imageContentType(blob: Blob): Promise<string> {
  if (/^image\//i.test(blob.type)) return blob.type;
  try {
    const head = new Uint8Array(await new Response(blob.slice(0, 12)).arrayBuffer());
    const text = String.fromCharCode(...head);
    if (head[0] === 0x89 && text.slice(1, 4) === "PNG") return "image/png";
    if (text.startsWith("GIF8")) return "image/gif";
    if (text.startsWith("RIFF") && text.slice(8, 12) === "WEBP") return "image/webp";
    if (text.slice(4, 8) === "ftyp") return "image/heic";
  } catch {
    // Unreadable header: the JPEG default below.
  }
  return "image/jpeg";
}

/**
 * `materializeDataUrl` for the whole-project sweep, where one bad photo must
 * not take the other forty with it.
 *
 * The sweep is built out of `Promise.all`, so a single rejection rejected the
 * lot: `materializeProjectPhotos` threw, and the two callers both handled that
 * badly. The export caught it and returned the project *unchanged* — so one
 * photo failing meant none of them were uploaded, which is the opposite of
 * what its comment promises ("without whichever photo couldn't be sent
 * ahead"). The save had no isolation at all, so an unreadable photo made an
 * entire cookbook unsaveable.
 *
 * Keeping the original value on failure is what "without whichever photo"
 * actually looks like. Note the residual: a `blob:` URL kept this way is still
 * a dangling reference in the saved document — one broken photo instead of a
 * blocked save, which is the better of the two, not a cure.
 */
async function materializeOrKeep(value: string | undefined): Promise<string | undefined> {
  try {
    const next = await materializeDataUrl(value);
    if (value) uploadFailureReasons.delete(value);
    return next;
  } catch (error) {
    if (isLocalImage(value)) {
      console.warn("RecipePrinter: could not upload a local photo; keeping the local copy", error);
      uploadFailureReasons.set(value, failureReason(error));
    }
    return value;
  }
}

/** Why each local photo's latest upload failed, for the page's life. Read by
    the export's telemetry when it has to leave a photo out. */
const uploadFailureReasons = new Map<string, string>();

/** A Storage error's code (`storage/unauthorized`), else the error's name:
    never its message, which can carry the photo's path. */
function failureReason(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  if (typeof code === "string" && code) return code.slice(0, 60);
  return error instanceof Error ? error.name : typeof error;
}

/** Why `url`'s latest upload in this page failed, if it did. */
export function localPhotoFailureReason(url: string): string | undefined {
  return uploadFailureReasons.get(url);
}

/**
 * Everything in a book that can hold a photo.
 *
 * Structural rather than `PrintProject` so the save-time sweep can pass the six
 * fields it cares about and adoption can pass a whole project; `mapProjectPhotoUrls`
 * is generic over it and hands back whatever it was given, with the rest of the
 * document untouched.
 */
export interface ProjectPhotos {
  sections: Section[];
  cover?: CoverConfig;
  backCover?: CoverConfig;
  /** Legacy front matter, still a CoverConfig and so still able to carry art. */
  dedication?: CoverConfig;
  /** The opening page as books store it now. Its photo or collage is as real
      as a cover's: left out, the export sent it to the renderer as a dead
      `blob:` URL and adoption left it in storage the account did not own. */
  frontMatter?: CookbookFrontMatter;
  itemPlacements?: Record<string, RecipePagePlacement>;
  /** A book set aside by "print as recipe cards instead". Its art is as real as
      the live book's and comes from the same places, so it is walked too —
      otherwise restoring the stash months later hands back a book whose chapter
      openers point at object URLs that died with the document that minted them. */
  stashedCookbook?: StashedCookbook;
}

/**
 * Where in the book a photo URL was found.
 *
 * Deliberately only as detailed as some caller actually needs. Exactly one
 * distinction is load-bearing: the save-time sweep reports which RECIPE photos
 * moved, so the working copy can stop treating the browser's copy as the source
 * (see `MaterializedPhotos`). A `heroImageUrl` hangs off an item id too, but it
 * is layout art rather than the recipe's own photo, so it is not that. Nothing
 * else asks anything, so nothing else is described.
 */
export type PhotoSite = { kind: "recipeImage"; itemId: string } | { kind: "art" };

const ART: PhotoSite = { kind: "art" };

/** What to do with one photo URL. Returning it unchanged makes the walk a
    read — which is how the two collecting callers use it. */
export type VisitPhotoUrl = (
  url: string,
  site: PhotoSite,
) => string | undefined | Promise<string | undefined>;

async function visitOne(
  url: string | undefined,
  site: PhotoSite,
  visit: VisitPhotoUrl,
): Promise<string | undefined> {
  return url ? visit(url, site) : url;
}

/** A list of photos, with anything the visit emptied dropped rather than left
    as a hole in the collage. */
async function visitList(
  urls: readonly string[] | undefined,
  visit: VisitPhotoUrl,
): Promise<string[] | undefined> {
  if (!urls) return undefined;
  const next = await Promise.all(urls.map((url) => visitOne(url, ART, visit)));
  return next.filter((url): url is string => Boolean(url));
}

async function visitCover<T extends CoverConfig>(
  cover: T | undefined,
  visit: VisitPhotoUrl,
): Promise<T | undefined> {
  if (!cover) return cover;
  const [imageUrl, gridImages, pageImageUrl] = await Promise.all([
    visitOne(cover.imageUrl, ART, visit),
    visitList(cover.gridImages, visit),
    visitOne(cover.pageImageUrl, ART, visit),
  ]);
  return { ...cover, imageUrl, gridImages, pageImageUrl };
}

async function visitFrontMatter(
  frontMatter: CookbookFrontMatter | undefined,
  visit: VisitPhotoUrl,
): Promise<CookbookFrontMatter | undefined> {
  if (!frontMatter) return frontMatter;
  const [imageUrl, gridImages, pageImageUrl] = await Promise.all([
    visitOne(frontMatter.imageUrl, ART, visit),
    visitList(frontMatter.gridImages, visit),
    visitOne(frontMatter.pageImageUrl, ART, visit),
  ]);
  return { ...frontMatter, imageUrl, gridImages, pageImageUrl };
}

/**
 * A chapter opener's two independent photo slots — the card (title page) and
 * the facing/art page — swept in parallel.
 *
 * The grid fields are the ones that bite. A collage defaults to the chapter's
 * OWN recipe photos (`sectionRecipeImages` on the print page), so for a
 * Paprika import those defaults are `blob:` URLs — real-looking strings that
 * resolve to nothing outside the document that minted them.
 *
 * Generic because a live `Section` and a stashed `SectionMeta` differ only in
 * whether they hold recipes or ids, and neither difference is art.
 */
async function visitSectionArt<
  T extends {
    cardPhotoUrl?: string;
    cardGridImages?: string[];
    artPhotoUrl?: string;
    artGridImages?: string[];
  },
>(section: T, visit: VisitPhotoUrl): Promise<T> {
  const [cardPhotoUrl, cardGridImages, artPhotoUrl, artGridImages] = await Promise.all([
    visitOne(section.cardPhotoUrl, ART, visit),
    visitList(section.cardGridImages, visit),
    visitOne(section.artPhotoUrl, ART, visit),
    visitList(section.artGridImages, visit),
  ]);
  return { ...section, cardPhotoUrl, cardGridImages, artPhotoUrl, artGridImages };
}

/**
 * A recipe page's layout art: the facing full-page photo, the photo a book of
 * the cook's own photos shows (`photoUrl`), and the photos this recipe has
 * worn before.
 *
 * `photoHistory` holds images REPLACED by a later pick, which for an imported
 * recipe is exactly the kind that was only ever browser-local. It is what the
 * photo picker offers as "put the old one back", so leaving it out meant the
 * offer was there and the photo behind it was gone.
 */
async function visitPlacements(
  placements: Record<string, RecipePagePlacement> | undefined,
  visit: VisitPhotoUrl,
): Promise<Record<string, RecipePagePlacement> | undefined> {
  if (!placements) return placements;
  const entries = await Promise.all(
    Object.entries(placements).map(async ([id, placement]) => {
      const [heroImageUrl, photoUrl, photoHistory] = await Promise.all([
        visitOne(placement.heroImageUrl, ART, visit),
        visitOne(placement.photoUrl, ART, visit),
        visitList(placement.photoHistory, visit),
      ]);
      return [id, { ...placement, heroImageUrl, photoUrl, photoHistory }] as const;
    }),
  );
  return Object.fromEntries(entries);
}

/** The recipe's own photo. Left strictly alone — same object back — when the
    visit does not change it, so a walk that moved nothing allocates nothing. */
async function visitItem(item: QueueItem, visit: VisitPhotoUrl): Promise<QueueItem> {
  // A book's own page carries its pictures on the item itself.
  if (item.pageContent) {
    const content = item.pageContent;
    const [imageUrl, gridImages, pageImageUrl] = await Promise.all([
      visitOne(content.imageUrl, ART, visit),
      visitList(content.gridImages, visit),
      visitOne(content.pageImageUrl, ART, visit),
    ]);
    if (imageUrl === content.imageUrl && gridImages === content.gridImages && pageImageUrl === content.pageImageUrl) {
      return item;
    }
    return { ...item, pageContent: { ...content, imageUrl, gridImages, pageImageUrl } };
  }
  const image = item.recipe?.image;
  if (!image) return item;
  const next = await visit(image, { kind: "recipeImage", itemId: item.id });
  if (next === image) return item;
  return { ...item, recipe: { ...item.recipe!, image: next } };
}

async function visitSection(section: Section, visit: VisitPhotoUrl): Promise<Section> {
  const [art, items] = await Promise.all([
    visitSectionArt(section, visit),
    Promise.all(section.items.map((item) => visitItem(item, visit))),
  ]);
  return { ...art, items };
}

/** The same walk over a book that has been set aside. Its sections hold item
    ids rather than recipes, so only the art is there to find. */
async function visitStash(
  stash: StashedCookbook | undefined,
  visit: VisitPhotoUrl,
): Promise<StashedCookbook | undefined> {
  if (!stash) return stash;
  const [cover, backCover, dedication, frontMatter, sections, itemPlacements] = await Promise.all([
    visitCover(stash.cover, visit),
    visitCover(stash.backCover, visit),
    visitCover(stash.dedication, visit),
    visitFrontMatter(stash.frontMatter, visit),
    Promise.all(stash.sections.map((section) => visitSectionArt(section, visit))),
    visitPlacements(stash.itemPlacements, visit),
  ]);
  return { ...stash, cover, backCover, dedication, frontMatter, sections, itemPlacements };
}

/**
 * Every photo URL in a book, visited once, with the book handed back rewritten
 * by whatever the visit returned.
 *
 * THE one traversal of this shape. There were three: this sweep, plus
 * `projectAssetFields` (which URLs does adoption copy) and `rewriteAssets`
 * (point the copies at their new home) in lib/anonymousProjectAdoption. Each
 * was a hand-written walk of the same tree, kept in step by a comment asking
 * the next person to remember — and they had already drifted apart: adoption
 * knew nothing about `dedication` art or `photoHistory`, so a signed-out cook
 * who put a photo on their dedication page and then signed in got a book
 * adopted into their account still pointing at anonymous storage it no longer
 * owned. Which fields hold photos is one question, so it is answered once and
 * the three callers differ only in what they DO with each URL.
 *
 * Generic so a caller gets its own type back: the sweep passes the six photo
 * fields and receives them, adoption passes a whole `PrintProject` and receives
 * one with every other field carried through untouched.
 */
export async function mapProjectPhotoUrls<T extends ProjectPhotos>(
  project: T,
  visit: VisitPhotoUrl,
): Promise<T> {
  const [cover, backCover, dedication, frontMatter, stashedCookbook, itemPlacements, sections] =
    await Promise.all([
      visitCover(project.cover, visit),
      visitCover(project.backCover, visit),
      visitCover(project.dedication, visit),
      visitFrontMatter(project.frontMatter, visit),
      visitStash(project.stashedCookbook, visit),
      visitPlacements(project.itemPlacements, visit),
      Promise.all(project.sections.map((section) => visitSection(section, visit))),
    ]);
  // Only the parts it was given. A caller that passes a few parts merges the
  // result back over its whole book, and a part it left out used to come back
  // here as `undefined` and blank the book's own: the save never passed the
  // opening page, so every account save dropped the dedication.
  const out: T = { ...project, sections };
  const set = <K extends keyof ProjectPhotos>(key: K, value: ProjectPhotos[K]) => {
    if (key in project) (out as ProjectPhotos)[key] = value;
  };
  set("cover", cover);
  set("backCover", backCover);
  set("dedication", dedication);
  set("frontMatter", frontMatter);
  set("stashedCookbook", stashedCookbook);
  set("itemPlacements", itemPlacements);
  return out;
}

/** Every photo URL in a book, with nothing rewritten. Unordered — both callers
    build a Set from it, and the walk fans out across the book's branches. */
export async function collectProjectPhotoUrls(project: ProjectPhotos): Promise<string[]> {
  const urls: string[] = [];
  await mapProjectPhotoUrls(project, (url) => {
    urls.push(url);
    return url;
  });
  return urls;
}

/** Whether this page can still read a browser-local image. A `data:` URL is
    its own bytes; a `blob:` URL from an earlier document reads as nothing
    ("TypeError: Load failed" on iPhone Safari), and nothing ever will. */
async function canReadLocalImage(url: string): Promise<boolean> {
  if (!url.startsWith("blob:")) return true;
  try {
    await (await fetch(url)).blob();
    return true;
  } catch {
    return false;
  }
}

/** Each `blob:` link's readability, once per page: a link that reads now
    reads for the page's life, and a dead one never comes back (a revived
    photo gets a new link). */
const localPhotoReadable = new Map<string, Promise<boolean>>();

/**
 * How many photos anywhere inside `value` (a book's items and meta) are held by
 * this browser, readable here, and not yet in Storage: the ones a save on this
 * page could still upload. A `blob:` link from another device or an earlier
 * page is not counted; nothing here can upload it.
 */
export async function uploadableLocalPhotosIn(value: unknown): Promise<number> {
  let json: string;
  try {
    json = JSON.stringify(value) ?? "";
  } catch {
    return 0;
  }
  const inline = (json.match(/"data:/g) ?? []).length;
  const blobs = Array.from(new Set(json.match(/blob:[^"\\]+/g) ?? []));
  const readable = await Promise.all(
    blobs.map((url) => {
      let check = localPhotoReadable.get(url);
      if (!check) {
        check = canReadLocalImage(url);
        localPhotoReadable.set(url, check);
      }
      return check;
    }),
  );
  return inline + readable.filter(Boolean).length;
}

/**
 * The book without its dead `blob:` links: photos that already vanished with
 * the page that made them, wherever in the book they sit. A list loses the
 * entry; a single slot is left empty, which is what the editor already shows.
 *
 * For the export, which used to refuse the whole book over them, on every
 * press, with "check your connection" (2026-12-16: five of them in a saved
 * book). Live local photos are kept, so a real upload failure still refuses.
 */
export async function dropDeadLocalPhotos<T extends ProjectPhotos>(project: T): Promise<T> {
  const readable = new Map<string, Promise<boolean>>();
  return mapProjectPhotoUrls(project, async (url) => {
    if (!url.startsWith("blob:")) return url;
    let check = readable.get(url);
    if (!check) {
      check = canReadLocalImage(url);
      readable.set(url, check);
    }
    return (await check) ? url : undefined;
  });
}

/**
 * How one image URL becomes a durable one.
 *
 * Injected through the sweep rather than called directly, for the reason
 * `copyProjectAssets` in lib/anonymousProjectAdoption gives for the same move:
 * the upload underneath reaches Firebase Storage through `await import`, and a
 * dynamically-imported module is not something a test can reliably stand in
 * front of. Welding the sweep to it would make the question these tests
 * actually ask — WHICH fields does a book get swept for — answerable only by
 * standing up the Storage SDK.
 *
 * Defaults to the real one; nothing in the app passes it.
 */
type MaterializeUrl = (value: string | undefined) => Promise<string | undefined>;

/**
 * How many local photos one sweep uploads at once. Each is fetched, decoded
 * on a canvas, re-encoded and uploaded, and a Paprika library holds hundreds:
 * all at once could run an iPhone tab out of memory (H4). Five, as adoption's
 * `ASSET_COPY_CONCURRENCY` in lib/anonymousProjectAdoption.
 */
const UPLOAD_CONCURRENCY = 5;

/**
 * Every upload this page has started or finished, by account, then by local
 * URL. A `blob:` URL names one set of bytes for the life of the page, so its
 * Storage URL stays right; a `data:` URL is its own bytes. Per account because
 * a photo lives in its uploader's folder, which that account's project
 * deletions clean up: another account signed in on the same page must not
 * point its book there. Lives only as long as the page.
 */
const sharedUploadsByAccount = new Map<string, Map<string, Promise<string | undefined>>>();

/** Told each time one of this page's photo uploads finishes, either way. */
const uploadListeners = new Set<() => void>();

/**
 * Calls `onUpload` each time a photo upload settles, until the returned stop
 * is called. The save path uses it to tell a slow save that is still uploading
 * from one that is stuck (`watchPhotoUploads` in lib/printSaveWrite).
 */
export function watchPhotoUploads(onUpload: () => void): () => void {
  uploadListeners.add(onUpload);
  return () => void uploadListeners.delete(onUpload);
}

function notifyUploadSettled(): void {
  uploadListeners.forEach((listener) => listener());
}

function sharedUploads(): Map<string, Promise<string | undefined>> {
  let uid = "";
  try {
    uid = getFirebaseAuth().currentUser?.uid ?? "";
  } catch {
    // No auth (never in the app): nothing is shared across sweeps.
    return new Map();
  }
  let uploads = sharedUploadsByAccount.get(uid);
  if (!uploads) {
    uploads = new Map();
    sharedUploadsByAccount.set(uid, uploads);
  }
  return uploads;
}

/** Runs `task`s at most `limit` at a time, in the order they were asked for. */
function concurrencyLimit(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T,>(task: () => Promise<T>): Promise<T> => {
    if (running >= limit) await new Promise<void>((resolve) => waiting.push(resolve));
    running += 1;
    try {
      return await task();
    } finally {
      running -= 1;
      waiting.shift()?.();
    }
  };
}

/** One limit for every sweep in the page, so a retried save doesn't double it. */
const uploadLimit = concurrencyLimit(UPLOAD_CONCURRENCY);

/**
 * What the sweep produced: the project with every browser-local image replaced,
 * and a record of which recipe photos actually moved.
 *
 * The second half exists because the sweep used to be write-only. It uploaded
 * from the working copy and handed the result to the save, and the working copy
 * went on holding the `blob:` URL — so the SAME photos were fetched, re-encoded
 * and re-uploaded on every single save, and every one of them left the previous
 * object orphaned in Storage. On a Paprika library that is hundreds of photos
 * per edit, on the device least able to afford it.
 *
 * Handing back the map lets the caller point the working copy at Storage once,
 * after which the sweep is the no-op it always claimed to be.
 */
export interface MaterializedPhotos {
  photos: ProjectPhotos;
  /** Queue item id → the Storage URL its photo now lives at. Only entries that
      genuinely stopped being browser-local; `materializeOrKeep` hands back the
      original when an upload fails, and that is not an upload. */
  uploadedRecipeImages: Map<string, string>;
  /** Every browser-local URL this sweep put in Storage → its Storage URL, from
      any field. Handed back to project meta after a save lands, so a cover or
      chapter photo picked while signed out (a `blob:` URL, see
      lib/localPhotos `putPickedPhoto`) is uploaded once, not on every save. */
  uploadedUrls: Map<string, string>;
}

/**
 * Drops `localPhotoId` from the items whose recipe photo actually reached
 * Storage.
 *
 * The photo's home is Storage now, so the local copy stops being the source:
 * leaving `localPhotoId` on the saved item would have a later hydration replace
 * a real URL with a browser-only one.
 *
 * Keyed on the upload having SUCCEEDED, not merely on the photo having been
 * local when the sweep began. It used to be the latter, which made a failed
 * upload the worst of both: the item kept its `blob:` URL, which resolves to
 * nothing outside the document that minted it, AND lost the one id that could
 * still find those bytes in IndexedDB. The photo was recoverable right up until
 * the sweep that failed to move it threw away the way back.
 *
 * Keeping the id costs nothing when the upload later succeeds — the next save
 * sweeps the same item, uploads it, and drops the id then.
 */
function dropLocalPhotoIds<T extends ProjectPhotos>(photos: T, itemIds: ReadonlySet<string>): T {
  if (itemIds.size === 0) return photos;
  return {
    ...photos,
    sections: photos.sections.map((section) =>
      section.items.some((item) => itemIds.has(item.id))
        ? {
            ...section,
            items: section.items.map((item) => {
              if (!itemIds.has(item.id)) return item;
              const { localPhotoId: _swept, ...rest } = item;
              return rest;
            }),
          }
        : section,
    ),
  };
}

/**
 * Belt-and-suspenders before a project is written to Firestore: evicts ANY
 * remaining base64 (`data:`) image anywhere in it to Firebase Storage and
 * returns URL-only copies, guaranteeing the saved document never carries image
 * bytes (which would exceed Firestore's 1MB per-doc limit). With the photo
 * entry points already uploading on add, this is normally a fast no-op — it
 * only does work for legacy/edge data URIs. Remote URLs pass through untouched.
 */
export async function materializeProjectPhotos(
  project: ProjectPhotos,
  /** Exposed for tests only — see `MaterializeUrl`. */
  materialize: MaterializeUrl = materializeOrKeep,
  /** Local URL → its upload, shared by every sweep in this page (see
      `sharedUploadsByAccount`). Tests pass their own. */
  uploads: Map<string, Promise<string | undefined>> = materialize === materializeOrKeep ? sharedUploads() : new Map(),
): Promise<MaterializedPhotos> {
  // Which recipe photos this sweep actually put in Storage, so the caller can
  // stop holding the local copy as the source. See `MaterializedPhotos`.
  const uploadedRecipeImages = new Map<string, string>();
  const uploadedUrls = new Map<string, string>();
  // One upload per local URL: the same photo is often the cover AND in a
  // recipe's photo history, and each site used to upload its own copy. Shared
  // across sweeps too, so a save retried while the first is still uploading
  // waits for those uploads instead of starting them over (H4). A failed
  // upload hands back the local URL; it is forgotten so the next save tries
  // it again.
  const materializeOnce = (url: string | undefined) => {
    if (!url || !isLocalImage(url)) return materialize(url);
    let pending = uploads.get(url);
    if (!pending) {
      pending = uploadLimit(() => materialize(url));
      uploads.set(url, pending);
      void pending.then(
        (next) => {
          if (!next || isLocalImage(next)) uploads.delete(url);
          notifyUploadSettled();
        },
        () => {
          uploads.delete(url);
          notifyUploadSettled();
        },
      );
    }
    return pending;
  };

  const photos = await mapProjectPhotoUrls(project, async (url, site) => {
    const next = await materializeOnce(url);
    if (url && isLocalImage(url) && next && !isLocalImage(next)) uploadedUrls.set(url, next);
    // `materializeOrKeep` hands back the original on failure, so only a value
    // that actually stopped being browser-local is an upload. That same test
    // decides which items may safely forget their local copy.
    if (site.kind === "recipeImage" && isLocalImage(url) && next && !isLocalImage(next)) {
      uploadedRecipeImages.set(site.itemId, next);
    }
    return next;
  });

  return {
    photos: dropLocalPhotoIds(photos, new Set(uploadedRecipeImages.keys())),
    uploadedRecipeImages,
    uploadedUrls,
  };
}
