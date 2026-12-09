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

## Where it stands (2026-12-09)

- **Branch:** `claude/a6-backfill-review`, on top of production. The script and its client switch
  are a clean revert of d6cd3f8e (which took them out of PR 494), plus four review changes:
  1. the dry run reports objects that aren't `.jpg` (left alone);
  2. a run where any preview failed exits 1, so a partial run can't look finished;
  3. `RP_PHOTO_LIMIT=N` means **the next N originals that still need something** (before, it took
     the first N in the listing whether done or not, so a second limited batch did nothing);
  4. a limited run prints the names it touches, so those exact objects can be checked afterwards.

  `npm run verify` passes.
- **Staging rehearsal: done today**, on this build (below).
- **Production:** read-only count done. Nothing written. The first batch is prepared below and waits
  for Amelia's approval.

## The production count, explained

Dry run on `cookpilot-bbecb.firebasestorage.app`, prefix `recipeprinter/photos/`, read only, run by
the codebase audit session with Amelia's approval:

| | |
|---|---|
| `.jpg` originals | 1,424 |
| cache header to set | 1,419 |
| previews to make | 1,419 |
| not `.jpg`, left alone | 36 |

**The 1,424 "originals"** are every object under `recipeprinter/photos/` whose name ends `.jpg` and
not `.preview.jpg`. From the code, that's:

- account uploads, `photos/users/{uid}/<time>-<random>.jpg` (before PR 494) or `….p.jpg` (since);
- adopted copies, `photos/users/{uid}/adopted/{project}/<hash>.jpg`: a signed-out draft's photos
  copied into the account when the cook signed in (`lib/anonymousProjectAdoption.ts`);
- photos from older builds at `photos/anonymous/…` and the pre-July legacy roots
  (`photos/{owner}/…`), read-only under `storage.rules`.

**The 5 that need nothing** already have both the one-year header and a preview. Only an upload
made since PR 494 shipped (`….p.jpg`) gets both at upload time, so these are the 5 photos uploaded
since then. Both counts being 1,419 fits that: no older photo had either. (Confirmable read only:
the bucket should hold exactly 5 names ending `.p.jpg`.)

**The 36 non-`.jpg` objects:** no code since July 2026 writes anything under `recipeprinter/photos/`
whose name doesn't end `.jpg` (`newPhotoPath` in `lib/photoStorage.ts`, and adoption's
`stableName`, both always end `.jpg`; checked through the history of every writer). So they predate
that, or weren't written by the app (a console upload, a zero-byte "folder" placeholder). Their
names are needed to say which; that's one more read-only listing (below, step 0).

**Does anything use them?** For the backfill, no way it matters: the client never asks for a preview
of a name that doesn't end `.jpg`, with or without the switch (proved below with a `.png`). So the
backfill and the switch leave them exactly as they are today: if a saved book points at one, it's
drawn from the original, as now. Whether a saved book still points at any of them is a Firestore
question the bucket listing can't answer; it doesn't change this plan.

**Previews nobody will ask for:** the client only derives a preview for
`photos/users/{uid}/….jpg` (`OLDER_PHOTO` in `lib/photoPreview.ts`). Anonymous and legacy-root photos
would get previews that are never requested. So the plan below makes previews under
`recipeprinter/photos/users/` only, and sets the cache header across the whole prefix (that helps
every photo).

## The fallback to the original

**Code path.** Previews are drawn in one place: `usePhotoFocus` in `lib/pageLooks.tsx`.

1. `previewSrc(source, url)` (`lib/photoPreview.ts`) returns a preview only inside a miniature (the
   rail and the phone's Pages view set `PhotoPreviewContext` to `"preview"`), only when
   `previewUrlFor(url)` names one, and only if that preview hasn't already failed in this visit.
   Otherwise it returns nothing, and the `<img>` keeps the original. The page in the deck, print and
   the PDF never ask for a preview.
2. `previewUrlFor` names a preview for a `….p.jpg` upload always, and for an older
   `photos/users/{uid}/….jpg` only when `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1`. Never for
   anything else.
3. The image's `onError` (`lib/pageLooks.tsx`, in `usePhotoFocus`) calls
   `fallBackFromPreview(img, original)`: when the image that failed was the preview, it sets the
   `src` back to the original and remembers the failed preview, so this visit never asks for it
   again. Only if the *original* then fails is the photo marked unavailable, exactly as before
   previews existed.

**Proof, at the cheapest layer that shows it** (a jsdom test of `lib/photoPreview` with a real
`<img>` element, run 2026-12-09, passing):

- switch off (production today): an old plain `.jpg`, an adopted copy, an anonymous photo and a
  `.png` get no preview; a `….p.jpg` gets its `.p.preview.jpg`;
- switch on: an old `.jpg`, an adopted copy and a `….p.jpg` each ask for their preview; an error on
  that preview puts the original back in `src`, the preview isn't asked for again in the visit, and
  an error on the original is reported as a real failure; anonymous, `.png` and full-size pages still
  never get a preview.

The test is kept at `/private/tmp/claude-501/s/562992295695/scratchpad/previewFallback.test.ts`
and not committed: under CLAUDE.md, features get no new tests unless Amelia asks for one. Say the
word and it goes in as `lib/photoPreviewFallback.test.ts`. The existing `lib/photoPreview.test.ts`
already pins the switch-off behaviour ("are never invented for anything else"). Not done: a
real-browser run against staging with the switch on. jsdom can't fire a real 404 on an image,
so the test calls the same `onError` handler directly; that `onError` fires on a failed image load
is the browser's standard behaviour.

**An older build after the backfill.** Today's production build has no switch: `previewUrlFor`
only derives a preview from a `….p.jpg` name, so it never asks for a backfilled `….preview.jpg` of
a plain `.jpg`. Builds before PR 494 have no previews at all. For both, the only change they can see
is the cache header on the original, served through the same link with the same bytes (proved on
staging below), which just lets the browser keep it longer. One side effect: a build without the
switch on (today's production, or after a rollback) that deletes a project's photos leaves their
backfilled previews behind, a few KB each; with the switch on, deletion takes the preview too
(`lib/printProjects.ts`, `previewUrlFor` in the photo sweep). Adopted copies are removed by folder,
previews included.

## Staging rehearsal (2026-12-09, this build)

On `recipeprinter-staging.firebasestorage.app`, with 43 throwaway photos (generated, 20 KB to
660 KB, plus one `.png`) uploaded without a cache header under
`recipeprinter/photos/users/rehearsal-2026-12-09*/`. They're still there to look at.

| Check | Result |
|---|---|
| Dry run | 30 originals, 30 headers and 30 previews to do, 1 non-`.jpg` reported and left alone |
| `RP_PHOTO_LIMIT=25 … --apply` | 25 headers, 25 previews, 0 failed, exit 0 |
| Dry run after | 5 left |
| Originals' bytes | MD5 of all 31 objects identical before and after |
| Previews | 3.7 to 11 KB (originals up to 660 KB), `image/jpeg`, one-year header, HTTP 200 through the public Firebase URL **without a token** (how the client fetches them) |
| Re-run, no limit | did only the remaining 5 |
| Dry run after | 0 and 0, here and across the whole staging bucket |
| Download-token link | a plain `.jpg` uploaded with a `firebaseStorageDownloadTokens` token: before, 200 with `max-age=0`; after the run, 200 with the one-year header, same bytes, same token |
| Two batches in a row | 12 photos, `RP_PHOTO_LIMIT=5` twice: 5 done, then the next 5, then 2 left |

The earlier rehearsal (2026-12-08, three seeded photos) is why staging's two real uploads already
had everything.

## First production batch (prepared, NOT run)

Writes run from Amelia's machine with her `gcloud` sign-in. Every step waits for her go-ahead.

**Step 0: read only (needs approval).** Count the other bucket, name the 36, and list the batch:

```bash
RP_PHOTO_BUCKET=cookpilot-bbecb.appspot.com node scripts/photo-storage-backfill.mjs
```

```bash
gcloud storage objects list "gs://cookpilot-bbecb.firebasestorage.app/recipeprinter/photos/**" --format="value(name,content_type,size,creation_time)" | awk -F'\t' '$1 !~ /\.jpg$/'
```

```bash
RP_PHOTO_BUCKET=cookpilot-bbecb.firebasestorage.app RP_PHOTO_PREFIX=recipeprinter/photos/users/ RP_PHOTO_LIMIT=25 node scripts/photo-storage-backfill.mjs | tee batch1-plan.txt
```

The last one prints the 25 names the batch will touch. Then record their state before (read only):

```bash
gcloud storage objects list "gs://cookpilot-bbecb.firebasestorage.app/recipeprinter/photos/users/**" --format="value(name,md5_hash,cache_control)" > before.txt
```

**Step 1: the batch (needs approval).**

```bash
RP_PHOTO_BUCKET=cookpilot-bbecb.firebasestorage.app RP_PHOTO_PREFIX=recipeprinter/photos/users/ RP_PHOTO_LIMIT=25 node scripts/photo-storage-backfill.mjs --apply --production | tee batch1.txt
```

It must end `Done: 25 headers set, 25 previews made, 0 failed.` and exit 0. Without `--production`
it refuses; without `--apply` it only lists.

**Step 2: check those 25 (read only).**

```bash
gcloud storage objects list "gs://cookpilot-bbecb.firebasestorage.app/recipeprinter/photos/users/**" --format="value(name,md5_hash,cache_control)" > after.txt
```

For each of the 25 names in `batch1.txt`:

- **bytes unchanged:** its MD5 is the same in `before.txt` and `after.txt`;
- **header set:** `cache_control` is `private, max-age=31536000, immutable`;
- **preview there:** `after.txt` has its `….preview.jpg`, with the same header;
- **still loading:** for three of them, the original's download-token link (the token from
  `gcloud storage objects describe … --format=json`, `custom_fields`) returns 200, and the preview's
  public URL returns 200, checked with `curl -s -o /dev/null -w '%{http_code}'` so no customer
  photo is saved to disk.

Nothing in the app changes yet: the switch is still off, so no customer is asking for these
previews, and the header is invisible except as a longer browser cache.

**Step 3: proof that a re-run skips them.** Run the step 0 dry run again. It must list 25
*different* names, and "previews to make" across `recipeprinter/photos/users/` must be 25 lower
than before the batch.

**If the batch goes wrong:** stop. The originals' bytes and tokens aren't touched by the script,
so there's nothing customer-facing to undo; a bad preview is deleted by name with
`gcloud storage rm` (a production delete: its own go-ahead).

## After the first batch

Each step waits for a go-ahead.

1. Previews for the rest of the account photos:
   `RP_PHOTO_PREFIX=recipeprinter/photos/users/ … --apply --production`.
2. The cache header across the whole prefix (anonymous and legacy photos too, no previews):
   `RP_PHOTO_PREFIX=recipeprinter/photos/ … --apply --production --headers-only`.
3. The same on `cookpilot-bbecb.appspot.com` if step 0 found photos there.
4. Dry run on each bucket: 0 headers, and 0 previews under `photos/users/`. A failed preview is
   named in the run's output and the run exits 1; re-running retries only what's missing.
5. Only then set `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1` in Vercel Production and ship this
   branch's `lib/photoPreview.ts`. Before step 4 says 0, an older photo's miniature could ask for a
   preview that isn't there yet; it would still fall back to the original, one request later.

## A partial run

There's no state file. The script works out what's left from the bucket itself every time, so
resuming is running the same command again. A crash in the header step stops the run; a failed
preview is logged by name, counted, and the run exits 1.

## Rolling back

- **Client:** unset `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED` and redeploy. Miniatures go back to
  originals. No Firestore document or saved book refers to the new objects.
- **Previews:** harmless to leave. If they ever had to go, they're exactly the `.preview.jpg`
  objects whose name without `.preview` is a plain `.jpg` (not `.p.jpg`). Deleting them is a
  production delete and needs its own go-ahead.
- **Cache header:** could be set back with `gcloud storage objects update --cache-control=…`, but
  there's no reason to. Photo paths are never rewritten, so a cached copy is always the right one.

## Cost

About 1,400 previews at 4 to 50 KB is well under 70 MB of extra storage, a few cents a month. The
one-off download of the originals (about 330 MB) is on the machine running it.
