# Photo backfill: the safest way to run it

Prepared 2026-12-09. **Nothing here has been run against production.** Running it needs Amelia's
go-ahead in chat, step by step.

## What it is

The performance release (PR 494) stores a 640 px preview beside every *new* upload
(`….p.jpg` has `….p.preview.jpg` next to it) and gives new uploads a one-year
`private, max-age=31536000, immutable` cache header. Photos uploaded before that have neither, so
the desktop rail and the phone's Pages view still download print-size originals for every miniature
of an older book, and the browser re-checks each one with Storage on every visit.

`scripts/photo-storage-backfill.mjs` brings older photos up to the same state, once:

- **Updates** the cache header of each `.jpg` original under `recipeprinter/photos/` (a metadata
  patch: bytes, content type and the download token every saved link carries stay as they are).
- **Adds** `….preview.jpg` beside each original that has none.
- **Never** deletes, renames or rewrites an original's bytes, and touches no Firestore document.

The client only asks for an older photo's preview where `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1`
(`lib/photoPreview.ts`). Unset, nothing the app does changes, whether or not the backfill has run.

## State of the branch

`claude/perf-photo-backfill` held the script as it was before PR 494 took it out (commit d6cd3f8e).
That commit is now in production, so the branch was redone on top of production as a revert of
d6cd3f8e (clean, no conflicts), plus two small changes from this review:

- The dry run also reports how many objects under the prefix are *not* `.jpg` (left alone), so a
  count that misses a photo format shows up before anything is written.
- The script exits 1 when any preview failed, so a partial run can't look like a finished one.

`npm run verify` passes on it.

## Review findings

1. **Two production buckets.** `storage.rules` names both `cookpilot-bbecb.appspot.com` and
   `cookpilot-bbecb.firebasestorage.app`. The script does one bucket per run, and the client builds
   a preview address in whatever bucket the original's URL names, so the read-only count must cover
   both, and the run must cover every bucket that holds photos. The production gate
   (`requireProductionFlag`) recognises both names.
2. **Idempotent by construction.** An original is skipped when it already has the header, or when
   its preview's name already exists. New-style `….p.jpg` originals already have both and are
   skipped. A preview upload is one object write, so there's no half-written preview to trip over.
3. **No race with live uploads.** The app uploads a new photo's preview *before* its original, so a
   listing never sees a new `….p.jpg` without its preview. A plain `.jpg` uploaded during the run
   (preview upload failed in the browser) is either listed and given a preview, or caught by the
   next run.
4. **Rate.** Headers: one `gcloud storage objects update` per 100 objects. Previews: six at a time,
   each a download, a sharp resize and an upload. On 2026-12-09 production held 1,424 JPEG
   originals (331 MB on 2026-12-08, for 1,378), which is minutes of work and far under Storage's per-bucket limits (about
   1,000 object writes a second, and one write per object here). No extra throttle is needed; use
   `RP_PHOTO_LIMIT` for the first slice instead.
5. **Previews are open by path, like originals.** `storage.rules` allows reading
   `recipeprinter/photos/users/{uid}/…` by path, which is how the client fetches previews without a
   token. A preview reveals nothing an original at the neighbouring path doesn't.
6. **The immutable header assumes a path is never rewritten.** True for every app upload (new
   timestamp and random suffix each time). Nothing in the app overwrites a photo path, so a cached
   copy can't go stale.

## Count (production, read only, 2026-12-09)

Dry run (no `--apply`) on `cookpilot-bbecb.firebasestorage.app`, prefix `recipeprinter/photos/`, run
by the codebase audit session with Amelia's approval:

| | |
|---|---|
| `.jpg` originals | 1,424 |
| cache header to set | 1,419 |
| previews to make | 1,419 |
| not `.jpg`, left alone | 36 |

The 5 originals that need nothing are new uploads with their own preview. **Not yet counted:** the
other bucket, `cookpilot-bbecb.appspot.com`; count it before the run. **The 36 non-`.jpg` objects
need a look** (read only) before the run: if they are photos (PNG or WebP uploads, or HEIC from an
older picker), their miniatures keep downloading originals after the backfill, and the script would
need to handle them; if they are something else, nothing changes.

## The run, in order

Every step stops for a go-ahead before the next one. Writes run from Amelia's machine with her
`gcloud` sign-in.

1. **Read-only count (production, needs approval).** Per bucket:

   ```bash
   RP_PHOTO_BUCKET=cookpilot-bbecb.firebasestorage.app node scripts/photo-storage-backfill.mjs
   ```

   ```bash
   RP_PHOTO_BUCKET=cookpilot-bbecb.appspot.com node scripts/photo-storage-backfill.mjs
   ```

   Without `--apply` it only lists objects and prints: originals, headers to set, previews to make,
   objects not `.jpg`. Nothing is written. A bucket with 0 originals needs no run.
2. **Staging rehearsal.** Seed photos on staging (`scripts/staging-seed.mts` plus a few uploads made
   on staging *before* this build, i.e. plain `.jpg`), then:
   - dry run, `--apply`, dry run again: the second dry run must say 0 and 0;
   - open a seeded book on staging with `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1` and confirm the
     rail's network requests are `….preview.jpg` (about 50 KB each), the deck and the PDF still use
     originals, and old download links still return the same bytes;
   - interrupt one `--apply` run part way (Ctrl-C) and re-run it to prove the resume.

   This was done once on 2026-12-08 with three seeded photos; repeat it on this rebased build.
3. **Production, a slice first.** `--apply --production` with `RP_PHOTO_LIMIT=25`, then spot-check
   three of those originals: download link still 200 with identical bytes, preview present, header
   set. Then the rest, without the limit, one bucket at a time.
4. **Dry run again.** It must report 0 headers and 0 previews left. Anything left over is listed by
   name in the run's warnings; re-run to retry them.
5. **Turn the client on.** Set `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1` in Vercel Production and
   ship this branch's `lib/photoPreview.ts`. Only after step 4 says 0: before that, every older
   photo's miniature asks for a preview that may not exist and falls back to the original one
   request later.

## A partial run

There's no state file to manage. The script works out what's left from the bucket itself every
time, so resuming is re-running the same command. A crash in the header step stops the run (the
next run starts from whatever still lacks the header); a failed preview is logged by name, counted,
and the run exits 1.

## Rolling back

- **Client:** unset `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED` and redeploy. Miniatures go back to
  originals. The production build today, and any older build, never asks for a `….preview.jpg`
  of a plain `.jpg` (it only derives previews from `….p.jpg` names), so the new objects are simply
  ignored. No Firestore document or saved book refers to them.
- **Previews:** harmless to leave. If they ever had to go, they are exactly the objects ending
  `.preview.jpg` whose name without `.preview` is a plain `.jpg` (not `.p.jpg`), deletable with
  `gcloud storage rm`. That would be a production delete and needs its own go-ahead.
- **Cache header:** can be set back with `gcloud storage objects update --cache-control=…`, but
  there's no reason to: browsers that cached a photo keep it up to a year either way, and since
  photo paths are never rewritten, a cached copy is always the right one.

## Cost

About 1,400 previews at roughly 50 KB is around 70 MB of extra storage, a few cents a month. The
one-off download of 331 MB to the machine running it is on Amelia's network.
