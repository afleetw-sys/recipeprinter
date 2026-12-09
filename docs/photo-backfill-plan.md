# Photo backfill: the safest way to run it

> **BLOCKED (2026-12-09, after batch 1).** Previews can't be read in production: App Check is
> enforced on production Storage and the client asks for previews without a download token, so every
> preview, including the ones new uploads have written since PR 494, gets HTTP 401. The remaining
> preview batches are on hold until one of the options in
> [Batch 1 result and what blocks the rest](#batch-1-result-and-what-blocks-the-rest) is chosen and
> built. Nothing else is to run against production.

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
- **Production:** batch 1 (25 photos) ran on 2026-12-09 in the codebase audit session, with Amelia's
  approval, and checked clean. Then it showed every preview returns 401 in production (App Check).
  **Remaining batches blocked**; see the next section.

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

This is now committed as `lib/photoPreviewFallback.test.ts` (Amelia asked for it to be covered
permanently). It fails if `fallBackFromPreview` stops putting the original back (checked by breaking
that line). The existing `lib/photoPreview.test.ts` already pins the switch-off behaviour.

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

## Batch 1 result and what blocks the rest

### What happened (2026-12-09)

Batch 1 ran in the codebase audit session with Amelia's approval: `RP_PHOTO_LIMIT=25` under
`recipeprinter/photos/users/`, `--apply --production`. It reported **25 headers set, 25 previews made,
0 failed**. All 25 were checked: bytes, download tokens and content type unchanged, header set,
preview present, nothing else touched, and each original still returns 200 through its token link.

Then the unexpected part: **every preview returns 401 in production when fetched without a token**,
the 25 new ones and also every `….p.preview.jpg` that uploads have written since PR 494. A tokenless
original is refused the same way. Confirmed read only:

- **App Check is enforced on production Storage** (since 2025-10-13) and **not enforced on
  `recipeprinter-staging`**.
- `previewUrlFor` (`lib/photoPreview.ts`) builds `…/o/<preview path>?alt=media`, with **no `token=`**.
  It relies on `storage.rules` (`allow get: if true`), but with App Check enforced a request also needs an
  App Check token, which a plain `<img>` request can't send. A URL carrying the object's download token
  skips both rules and App Check, which is why every saved photo link (`getDownloadURL`, with
  `token=`) works.
- The live Storage ruleset matches the repo, so the rules aren't the cause.

**Why nothing caught it.** The staging rehearsal read previews from a bucket without App Check
enforcement, and the browser checks ran on emulators, where the app doesn't start App Check
(`lib/firebase/client.ts`). No test reads production.

**What it means for customers today:**

- **PR 494's previews have probably never loaded in production.** For a photo uploaded since then, each
  miniature asks for its preview, gets 401, and falls back to the original (`fallBackFromPreview`). So
  the thumbnails are right, but each costs one wasted request and a short delay first, once per visit.
  That's a little worse than before PR 494. It's small because it only affects photos uploaded since
  then.
- **The 25 batch-1 previews are inert.** Production's switch is off, so nothing asks for them. They're
  harmless to leave.
- **The cache header half of the backfill isn't affected.** Originals are read through token links,
  which App Check doesn't block, and the header was verified on all 25. A `--headers-only` run
  could go ahead on its own if Amelia wants the caching win without previews. That's a separate
  decision, and it's on hold with everything else.

### Options (not implemented)

**1. The preview carries the original's download token.** Give each preview the *same* download
token as its original (`firebaseStorageDownloadTokens` can hold more than one, comma-separated). The
client then copies the `token=` from the original's URL onto the preview's
(`previewUrlFor` keeps the query instead of dropping it).

- *Cost per thumbnail:* none. Still one plain image request, cached by the browser.
- *Security:* the token opens the preview, a smaller copy of a photo it already opens. Nothing new
  is exposed.
- *Since-494 uploads:* their previews have their own, different token, so they need a one-off
  metadata patch: add the original's token to the preview. A production write, but metadata only,
  idempotent (skip if already present), and the backfill script can do it beside its other work.
  The 25 batch-1 previews get the same patch.
- *New uploads:* the client must give the preview that token. Upload the original first, read its
  token (`getMetadata` or `getDownloadURL`), then upload the preview with
  `customMetadata: { firebaseStorageDownloadTokens: <token> }`. **Unverified:** whether the
  Storage backend accepts a client-set token. That needs a staging test before anything else, because
  if it refuses, this option needs a server step (a Cloud Function on finalize, or the backfill run
  regularly) and gets much less attractive. It also turns the upload order around (today the preview
  goes first so an original named `.p.jpg` always has one), so the failure handling changes too.
- *Older builds:* unaffected. They never ask for previews of plain `.jpg` files, and today's
  build asks for `.p.preview.jpg` without a token (still 401, still falling back) until it's replaced.
- **Recommended**, if the client-set token works on staging.

**2. The app asks for preview addresses through the SDK, with App Check.** The miniature calls
`getDownloadURL(ref(previewPath))`. The SDK sends the App Check token, and the answer is a URL with the
preview's own token, which the `<img>` then loads.

- *Cost per thumbnail:* one extra metadata round trip to Storage before each preview (charged as a
  Storage operation), so first paint of a miniature waits on two requests instead of one. A
  175-recipe book loads the miniatures near the view, so tens of extra requests per visit. Answers
  can be kept in memory for the visit, not across visits unless stored. A missing preview costs a
  404 on that call instead of on the image.
- `getBlob` instead would fetch the bytes through the SDK into a `blob:` URL. That loses the
  browser's HTTP cache, so the one-year header is wasted, and it's slower. Not worth it.
- It also brings `firebase/storage` into the rail's first render, where it's deliberately lazy today.
- *Since-494 uploads:* work as they are, no data change (each preview already has its own token).
  Same for batch 1 and the rest of the backfill.
- *Older builds:* unaffected.
- Workable, but it gives back much of what previews were for: fewer, faster requests.

**3. Store the preview's address in the book.** At upload, save the preview's `getDownloadURL`
beside the photo's URL. The client uses it when present.

- No extra request per thumbnail. But it adds a field to every saved photo (one more shape the
  compatibility paths carry), and backfilled photos would need their saved books rewritten to point
  at their previews, which is a Firestore migration across customers' books. Amelia just chose not
  to migrate books unnecessarily (A-6). **Not recommended.**

**4. Keep previews off.** Make `previewUrlFor` stop deriving previews (or leave the switch off and
also stop deriving for `.p.jpg`). Uploads can keep writing previews or stop.

- *Cost:* none. Miniatures go back to downloading originals, exactly as before PR 494.
- *Since-494 uploads:* the wasted 401 per thumbnail goes away. Their previews sit unused.
- **Worth doing now whatever is chosen**, as a small fix that stops the wasted request. A fix gets
  its test: it fails today because a `.p.jpg` derives a tokenless preview. Then option 1 or 2 turns
  previews back on properly.

(A server proxy route that reads previews with admin credentials was considered and set aside. It
moves photo bandwidth onto Vercel and works around App Check rather than with it.)

### Should staging enforce App Check like production?

**Yes, for Storage**, and for anything else production enforces. This failure exists only because
staging was looser than production. With enforcement on, staging needs:

- a reCAPTCHA Enterprise key for staging;
- App Check **debug tokens** for anything that reads staging from a machine (local `next dev` against
  staging, the staging monitor, e2e runs that opt into staging), as the production monitor already
  needs;
- a check after switching it on that `staging.recipeprinter.com` still loads photos and signs in.

It's a console setting on the staging project, so no customer is affected, but it changes how every
session tests against staging. Amelia decides when. Whichever option is chosen, its rehearsal must
run on staging *with enforcement on*, and with one real browser read of a production preview,
which needs Amelia's approval, before any more preview batches.

### Confirming the 401 in a browser

Not done. The 401 was confirmed with read-only requests. Loading production in a browser needs
Amelia's approval (and never in a way that reaches PostHog). It adds little beyond what the requests
showed.

## Checks before the first production batch (2026-12-09)

Amelia asked for three things before any production write. All three **pass**, but the browser
check ran without App Check (emulators, and a staging bucket that doesn't enforce it), so it couldn't
see the production 401 described above. The fallback it proved is what has kept production's
thumbnails correct since PR 494.

| Check | Result | Evidence |
|---|---|---|
| Fallback-to-original regression test committed | **Pass** | `lib/photoPreviewFallback.test.ts` |
| Switch on, real browser: thumbnails, missing and failed previews, full-page images, print, PDF export | **Pass** | below, `docs/photo-backfill-evidence/` |
| Replacing or editing a photo can't leave a stale image under the one-year cache | **Pass** | below |

### Switch on, in a real browser

**How it ran.** A local build of this branch with `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1`, in the
e2e harness (Playwright's Chromium, Firebase emulators, the CookPilot stub; nothing billed, no
production, no shared deployment touched). The book's photos are the **real staging rehearsal
photos** in `recipeprinter-staging.firebasestorage.app`, read by path the way the app reads them:

- 5 backfilled photos (`rehearsal-2026-12-09/…reh0-4.jpg`, previews made by the backfill);
- 2 with **no preview** (`rehearsal-2026-12-09-batches/…reh10, reh11`, deliberately left undone);
- 1 whose preview **exists but fails** (`rehearsal-2026-12-09-broken/…`, its `.preview.jpg` is not
  an image).

Not a Vercel preview: a branch-scoped Vercel env var is a change to the shared project's settings,
which needs Amelia's own go-ahead, and there's no staging sign-in to use. The app code and the
staging objects are the same either way. The specs that ran are kept beside the evidence
(`*.spec.ts.txt`) and not committed (features get no new tests).

| What | Result |
|---|---|
| Desktop rail | the 5 backfilled photos drew their `.preview.jpg` (640 px, HTTP 200); `desktop-rail.png` |
| Missing preview | rail asked for `reh10.preview.jpg` and `reh11.preview.jpg`; Storage's 404 (blocked by Chrome as `ERR_BLOCKED_BY_ORB`, which an `<img>` sees as an error); the rail then drew the originals (1,800 and 1,820 px wide) |
| Failed preview | rail asked for `broken.preview.jpg` (HTTP 200, not an image), then drew the original (1,660 px) |
| Full-page images in the deck | every deck image was an original, never a preview, including the missing- and broken-preview pages opened from the rail; `desktop-deck-1700000002000-broken.png` |
| Print | with print media emulated, every visible photo was an original (the rail is `no-print`); `desktop-print-media.png` |
| Cookbook PDF export page | `/export` driven the way the PDF renderer drives it (`window.__RP_EXPORT__`): `data-export-ready`, every image an original, **no preview requested at all**; `export.png` |
| Phone Pages view (Pixel 7 size) | thumbnails drew previews (HTTP 200); `phone-pages.png`. The view shows the first 4 pages of a chapter, so the missing/failed cases were exercised on desktop only (the same code path, `usePhotoFocus`) |

Raw network log: `docs/photo-backfill-evidence/desktop-network.json`.

**Not covered:** the real browser print dialog (print media was emulated), and the hosted PDF
renderer itself (the export page it loads was checked instead). Neither has a path to a preview:
both render outside the rail and the Pages view, the only places a preview is asked for
(`PhotoPreviewContext` is set to `"preview"` only in `PageRail` and `MobilePagesPanel`).

### No stale images under the one-year cache

Every writer under `recipeprinter/photos/`, in this repo and CookPilot's (`functions`,
`functions-pdf`):

| Writer | Path | Overwrites with different bytes? |
|---|---|---|
| Upload: every new photo, replace, cover, chapter art, dedication, imported photos, the save/export materialize sweep (`lib/photoStorage.ts` `uploadBlob`) | `newPhotoPath`: `photos/users/{uid}/<Date.now()>-<8 random>.jpg` or `.p.jpg` | **No.** New name every call |
| Its preview (`lib/photoStorage.ts`) | `….p.preview.jpg`, from that new name | **No.** Written once, before its original; if it fails the original takes another new name |
| Adoption copies (`lib/anonymousProjectAdoption.ts`) | `photos/users/{uid}/adopted/{project}/<hash of source URL>.jpg` | **No in practice.** Re-adoption rewrites the same bytes (the sources are closed to writes). Only a 32-bit hash collision between two photos in one project could differ (about 1 in 200,000 for a 200-photo book), and both would already show the same image |
| The backfill | `….preview.jpg` | **No.** Skips any name that exists |
| Crop, focus, zoom | none: `focusX`/`focusY`/`zoom` saved on the book | No bytes written |
| Rotate, other editing | none exists | n/a |
| CookPilot server writers | `recipeprinter/exports/` (PDFs), `recipe-images/` | not under `photos/` |

**In the browser:** signed in to an emulator account, a recipe photo was added (landscape, red) and
then replaced (portrait, blue). The saved book's photo changed from
`…/1796857005625-8tqzf3jh.p.jpg` to `…/1796857013718-3cxjzd55.p.jpg`, the page showed the portrait
image after a reload, and the saved book holds only the new address (`replace.json`,
`replace-1-first.png`, `replace-2-second.png`). A different address can't be answered from a cached
copy of the old one.

**One hardening option, not a blocker:** `storage.rules` allows `create, update` on
`photos/users/{uid}/**`, so an account could overwrite its own photo with a hand-written SDK call.
No app code does, and the only person who'd see a stale copy is that account's owner. Making it
`allow create` with `resource == null` would have the platform enforce write-once; it's a rules
deploy to the shared bucket, so it's Amelia's call.

## First production batch (ran 2026-12-09 as batch 1; later batches BLOCKED)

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

## After the first batch (BLOCKED, see above)

On hold until a preview option is chosen, built and rehearsed on staging with App Check enforced.
Each step then waits for a go-ahead.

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
