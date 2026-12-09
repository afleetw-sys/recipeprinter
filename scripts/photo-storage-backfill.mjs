// @ts-check
/**
 * Brings photos uploaded before 2026-12 up to what new uploads get, once:
 *
 *   Cache header : `private, max-age=31536000, immutable` (lib/photoStorage
 *                  `PHOTO_CACHE_CONTROL`). Without it Firebase serves
 *                  `private, max-age=0`, so every photo is re-checked with the
 *                  server on every visit. Photo paths are written once and never
 *                  overwritten, so a cached copy can't go stale.
 *   Preview      : a 640 px copy beside the original, named the way the client
 *                  works it out (lib/photoPreview: `….jpg` → `….preview.jpg`), so
 *                  page miniatures stop downloading print-size photos. Made here,
 *                  once per photo, never per view: no resizing service, nothing
 *                  recurring.
 *
 * WHAT IT TOUCHES
 *
 *   Updates : the cache header of each original under `recipeprinter/photos/`.
 *             A metadata patch: the bytes, the content type and the download
 *             token (`firebaseStorageDownloadTokens`, which every saved link
 *             carries) stay as they are. Checked on staging, 2026-12-08.
 *   Adds    : `….preview.jpg` beside an original that has none, carrying the
 *             original's download tokens (App Check: a preview is read through a
 *             token, never tokenless). Existing previews get those tokens added.
 *             Always written,
 *             even when the original is already small (then a copy of it), so a
 *             client asking for a preview never meets a missing one.
 *   Never   : deletes, renames, or rewrites an original's bytes.
 *
 * Re-running is safe: an object that already has the header, or a preview, is
 * skipped. DRY RUN BY DEFAULT; `--apply` writes.
 *
 *   RP_PHOTO_BUCKET=recipeprinter-staging.firebasestorage.app \
 *     node scripts/photo-storage-backfill.mjs            # look first
 *   … node scripts/photo-storage-backfill.mjs --apply    # write
 *
 * Production needs `--production` as well (scripts/productionWriteGate.mjs), and
 * Amelia's go-ahead. Optional: RP_PHOTO_PREFIX (default `recipeprinter/photos/`)
 * to try it on one folder; `--tokens-only` to only add originals' tokens to
 * previews that already exist (a metadata patch, no new objects); RP_PHOTO_LIMIT to do only the next N originals that still need
 * something (so each limited run moves on to new ones),
 * `--headers-only` / `--previews-only`.
 *
 * Uses the gcloud CLI as whoever is signed in to it (`gcloud auth login`), and
 * sharp from the app's own dependencies. Nothing new to install.
 */
import { spawn, spawnSync } from "node:child_process";
import sharp from "sharp";
import { ENVIRONMENTS } from "../lib/environmentGuard.mjs";
import { requireProductionFlag } from "./productionWriteGate.mjs";

const PHOTO_CACHE_CONTROL = "private, max-age=31536000, immutable";
const PREVIEW_MAX_DIMENSION = 640;
const JPEG_QUALITY = 82;

const BUCKET = process.env.RP_PHOTO_BUCKET;
if (!BUCKET) {
  console.error("Set RP_PHOTO_BUCKET (e.g. recipeprinter-staging.firebasestorage.app). Nothing was changed.");
  process.exit(2);
}
const PREFIX = process.env.RP_PHOTO_PREFIX ?? "recipeprinter/photos/";
const LIMIT = Number(process.env.RP_PHOTO_LIMIT ?? 0) || Infinity;
const APPLY = process.argv.includes("--apply");
const TOKENS_ONLY = process.argv.includes("--tokens-only");
const HEADERS = !process.argv.includes("--previews-only") && !TOKENS_ONLY;
const PREVIEWS = !process.argv.includes("--headers-only");

const project = Object.values(ENVIRONMENTS).find((env) => BUCKET.startsWith(`${env.firebaseProject}.`))?.firebaseProject;
requireProductionFlag({ firebaseProject: project, writing: APPLY });

/** @param {string[]} args @param {Buffer} [input] */
function gcloud(args, input) {
  const run = spawnSync("gcloud", ["storage", ...args], { input, maxBuffer: 1 << 30 });
  if (run.status !== 0) throw new Error(`gcloud storage ${args.join(" ")}: ${run.stderr.toString().trim()}`);
  return run.stdout;
}

/** The same, without waiting in line: previews run a few at a time.
    @param {string[]} args @param {Buffer} [input] @returns {Promise<Buffer>} */
function gcloudAsync(args, input) {
  return new Promise((resolve, reject) => {
    const child = spawn("gcloud", ["storage", ...args]);
    /** @type {Buffer[]} */ const out = [];
    /** @type {Buffer[]} */ const err = [];
    child.stdout.on("data", (chunk) => out.push(chunk));
    child.stderr.on("data", (chunk) => err.push(chunk));
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`gcloud storage ${args[0]}: ${Buffer.concat(err).toString().trim()}`)),
    );
    if (input) child.stdin.end(input);
    else child.stdin.end();
  });
}

const isPreview = (name) => name.endsWith(".preview.jpg");
const previewOf = (name) => name.replace(/\.jpg$/, ".preview.jpg");

/** @typedef {{ name: string, cache_control?: string, size?: number, custom_fields?: Record<string, string> }} StoredObject */
/** @type {StoredObject[]} */
const objects = JSON.parse(gcloud(["objects", "list", `gs://${BUCKET}/${PREFIX}**`, "--format=json"]).toString() || "[]");
const names = new Set(objects.map((o) => o.name));
const byName = new Map(objects.map((o) => [o.name, o]));

/**
 * An object's download tokens. A preview is readable in production only through
 * one (App Check refuses tokenless reads), and the client asks for it with the
 * original's token unless the upload recorded the preview's own
 * (lib/photoPreview). So every preview carries its original's tokens too: never
 * a new secret, only the ones already kept beside the original.
 * @param {StoredObject | undefined} o
 */
const tokensOf = (o) => (o?.custom_fields?.firebaseStorageDownloadTokens ?? "").split(",").map((t) => t.trim()).filter(Boolean);
/** gcloud's KEY=VALUE flags split on commas; `^|^` makes `|` the separator instead. */
const tokenFlag = (/** @type {string[]} */ tokens) => `^|^firebaseStorageDownloadTokens=${tokens.join(",")}`;
const originals = objects.filter((o) => o.name.endsWith(".jpg") && !isPreview(o.name));

/** @param {{ name: string, cache_control?: string }} o */
const wantsHeader = (o) => HEADERS && o.cache_control !== PHOTO_CACHE_CONTROL;
/** @param {{ name: string }} o */
const wantsPreview = (o) => PREVIEWS && !TOKENS_ONLY && !names.has(previewOf(o.name));
/** An existing preview missing one of its original's tokens. @param {StoredObject} o */
const wantsToken = (o) => {
  if (!PREVIEWS || !names.has(previewOf(o.name))) return false;
  const has = new Set(tokensOf(byName.get(previewOf(o.name))));
  return tokensOf(o).some((t) => !has.has(t));
};
// The batch: the next LIMIT originals that still need something. Done ones are skipped.
const batch = originals.filter((o) => wantsHeader(o) || wantsPreview(o) || wantsToken(o)).slice(0, LIMIT);
const needHeader = batch.filter(wantsHeader);
const needPreview = batch.filter(wantsPreview);
const needToken = batch.filter(wantsToken);

const other = objects.filter((o) => !o.name.endsWith(".jpg")).length;
console.log(`${BUCKET}/${PREFIX}: ${originals.length} originals, ${batch.length} in this run${LIMIT < Infinity ? ` (limit ${LIMIT})` : ""}`);
if (other) console.log(`  not .jpg, left alone: ${other}`);
console.log(`  cache header to set: ${needHeader.length}`);
console.log(`  previews to make:    ${needPreview.length}`);
console.log(`  preview tokens to add: ${needToken.length}`);
// A limited batch names what it touches, so those objects can be checked afterwards.
if (LIMIT < Infinity) for (const o of batch) console.log(`    ${o.name}`);
if (!APPLY) {
  console.log("Dry run. Re-run with --apply to write.");
  process.exit(0);
}

// Patched in batches: one gcloud call per hundred objects.
for (let i = 0; i < needHeader.length; i += 100) {
  const batch = needHeader.slice(i, i + 100).map((o) => `gs://${BUCKET}/${o.name}`);
  gcloud(["objects", "update", ...batch, `--cache-control=${PHOTO_CACHE_CONTROL}`]);
  console.log(`  headers: ${Math.min(i + 100, needHeader.length)}/${needHeader.length}`);
}

let made = 0;
let tokened = 0;
let failed = 0;
/** Adds the original's tokens to its existing preview, keeping the preview's own. @param {StoredObject} original */
async function addToken(original) {
  const preview = previewOf(original.name);
  const tokens = [...new Set([...tokensOf(byName.get(preview)), ...tokensOf(original)])];
  try {
    await gcloudAsync(["objects", "update", `gs://${BUCKET}/${preview}`, `--update-custom-metadata=${tokenFlag(tokens)}`]);
    tokened += 1;
  } catch (error) {
    failed += 1;
    console.warn(`  no token for ${preview}: ${error instanceof Error ? error.message : error}`);
  }
}
/** @param {StoredObject} original */
async function makePreview(original) {
  try {
    const bytes = await gcloudAsync(["cat", `gs://${BUCKET}/${original.name}`]);
    let preview = await sharp(bytes)
      .rotate()
      .resize(PREVIEW_MAX_DIMENSION, PREVIEW_MAX_DIMENSION, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: JPEG_QUALITY, mozjpeg: true })
      .toBuffer();
    if (preview.length >= bytes.length) preview = bytes;
    await gcloudAsync(
      [
        "cp", "-", `gs://${BUCKET}/${previewOf(original.name)}`, "--content-type=image/jpeg", `--cache-control=${PHOTO_CACHE_CONTROL}`,
        ...(tokensOf(original).length ? [`--custom-metadata=${tokenFlag(tokensOf(original))}`] : []),
      ],
      preview,
    );
    made += 1;
    if (made % 50 === 0) console.log(`  previews: ${made}/${needPreview.length}`);
  } catch (error) {
    failed += 1;
    console.warn(`  no preview for ${original.name}: ${error instanceof Error ? error.message : error}`);
  }
}
/** @type {Array<() => Promise<void>>} */
const queue = [...needPreview.map((o) => () => makePreview(o)), ...needToken.map((o) => () => addToken(o))];
await Promise.all(
  Array.from({ length: 6 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await next();
  }),
);
console.log(`Done: ${needHeader.length} headers set, ${made} previews made, ${tokened} preview tokens added, ${failed} failed.`);
// A failure leaves that photo as it was; re-running picks up only what's still missing.
if (failed) process.exit(1);
