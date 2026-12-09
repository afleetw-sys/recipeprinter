# Performance and reliability audit, December 2026

Independent audit of `/print` after the architecture restructure (staging build
5ec70b8b), then the fixes it led to, on branch `claude/perf-initiative`. This
folder is the baseline: the probes, the raw measurements, and what they showed.

Everything here was measured locally against production builds (`next build` +
`next start`) wired to the Firebase emulators. Nothing touched production,
nothing was imported live, and no session reached PostHog.

## Setup

- MacBook Pro M3 Pro, Chromium (Playwright) unless noted. "4x" is Chrome's CPU
  throttling, the closest stand-in for a mid-range phone.
- The test book: a cookbook of 175 recipes (the p90 of exported books; the
  median is 43) in 8 chapters, every recipe with its own 2560 px photo URL. Some
  runs use 400 recipes.
- Runs are one at a time, each only once the machine is at least 60% idle
  (`probes/runall.sh`), and alternate before/after so drift hits both.
- `before` is `origin/claude/wizardly-brahmagupta-w9htl1` at 991a3392 (identical
  rendering code to staging and production). `step1` / `after` adds the commits
  up to b6aeab85. `step2`/`step3` adds ea93233b and 122bb190.

## What customers were waiting on

In order of how many customers it reaches and how long it costs them.

1. **Page thumbnails never let go** (production issue, fixed). The desktop rail
   and the phone's Pages view mounted a page's miniature when it came near the
   view and kept it forever. One scroll down a 175-recipe rail took the page
   from 8.7k to 48.8k elements and 13 to 33 MB of JS heap, and every later theme
   change restyled all of them.
2. **Every open measures the whole book from scratch** (production issue,
   fixed). Measured splits lived in memory only. 175 recipes: 2.2-3.3 s on a
   fast laptop, 7.5-8 s at 4x CPU, 9.4 s with iPhone emulation at 4x.
3. **Every recipe photo was downloaded at full size on a cookbook's first
   visit** (production issue, fixed for cookbooks, bb22eca9). A print-speed
   prefetch (app/print/page.tsx, "Get the print's work done before the click",
   2026-10-01, written when cookbooks still printed through the browser) fetched
   every photo 1.5 s after the page opened. Cookbooks now render their PDF on the
   server, so for a cookbook it was downloading for a print that never happens.
   On repeat visits Firebase's default `private, max-age=0` makes each photo a
   304 revalidation (141 B, measured on the staging bucket), so the 89 MB is per
   device and per first visit, plus one round trip per photo after that. Recipe
   cards keep the prefetch: they still print through the browser, and Safari's
   `print()` waits for the network (see Step 4).
4. **The hidden measuring copies downloaded every photo too** (production
   issue, fixed, bb22eca9). They sit in the view (hidden), so their photos
   load like visible ones: a print-size photo per recipe, used only to measure
   a box the theme already sizes. They now draw a 1x1 placeholder, which gives
   the same page splits (compared page by page).
5. **A new theme re-measures the whole book** (production issue, partly
   addressed). 2.2-2.7 s per new theme at 175 recipes, 8-10 s at 4x, 6-7.5 s at
   400 recipes. A theme already used this visit is 0.25-0.4 s. Step 3 makes this
   free for a theme used on an earlier visit too; a never-used theme still
   measures.
6. Smaller items: oversized theme art (fixed, lossless), `/projects` reads in
   series (one 5.35 s cold visit seen, not reproduced), RevenueCat subscriber
   fetched three times per page.

None of this is an architecture regression: the rendering code on staging is
identical to production's.

Things looked at and ruled out: removing every `:has()` rule saved about 7% of
style time (not worth it); `content-visibility: auto` on the rail got 3.3 s
against 2.2 s for actually unmounting; WebKit is 1.4-1.8x Chromium on the same
work, no different in kind.

### A correction to the first audit

The first audit reported "5-13 MB of photos downloaded at open". That book was
opened fresh each run, which takes the new-book path: the page measures with
photos on before the new book's "no photos" setting applies, then measures
again. On reopen that pass doesn't happen (0 photo requests from measuring).
The real cost of photos at open is items 3 and 4 above, and only for books with
photos on.

## What changed, and what it bought

Same scenarios, same book, before vs after. Raw rows: `raw/probe.jsonl`,
`raw/ba1.log`, `raw/reopen.jsonl`.

### Step 1: thumbnails unmount, cached photos, field timing (8f273b12..b6aeab85)

After scrolling the rail to the bottom and back:

| | before | after |
|---|---|---|
| Elements on the page (175 recipes) | 48,760 | 10,500 |
| JS heap (175 recipes) | 33 MB | 15 MB |
| Elements on the page (400 recipes) | 107,000 | 13,700 |
| JS heap (400 recipes) | 62 MB | 19 MB |
| New theme, 175 recipes, 1x (3 runs each) | 5.8-7.4 s | 2.4-3.0 s |
| Main thread blocked by long tasks during it | 10.1-12.1 s | 0.11-0.16 s |
| New theme, 175 recipes, 4x | 28.8-30.5 s | 10.4-10.8 s |
| New theme, 400 recipes, 1x | 27.1-30.6 s | 7.8-8.3 s |
| Thumbnails on screen but blank while scrolling back up | 0 | 0 |

Unchanged, as it should be: first layout (2.2-2.3 s / 7.5-8.1 s at 4x / 4.0-4.2
s at 400), cached theme switches (0.23-0.29 s), worst interaction while jumping
around the rail (64-88 ms after vs 80-88 ms before). `/print` stays inside its
445 kB bundle budget.

Also in step 1:

- Photos uploaded from now on carry `cache-control: private, max-age=31536000,
  immutable` (Firebase served `private, max-age=0`, so every visit revalidated
  every photo). Existing photos keep the old header until backfilled.
- Two PostHog events per `/print` visit, so the field can say what this lab
  can't: `book_ready` (time to the first full layout, with recipe count) and
  `book_session_performance` (relayouts, the slowest one, worst interaction and
  long-task time where the browser reports them).
- Theme art re-encoded losslessly: halloween-pumpkin 284 to 237 KB, pumpkins 88
  to 59 KB, leaves 24 to 15 KB (pixels verified identical).

### Step 2: small photo copies for miniatures and measuring (ea93233b)

New uploads store a 640 px preview beside the original (audit set: 38 KB
against 522 KB on average). Only the rail, the Pages view, the organizer list
and the hidden measuring copies use it; the page being edited, print and the PDF
always use the original.

- Photos fetched during a first layout with photos on (30 recipes): 12.8 MB to
  1.1 MB.
- Page splits identical to the previous build in Typewriter, Garden, Heirloom
  and Bistro, with photos off, beside the title and above the recipe (every page's
  text and shrink factors compared, 115-179 pages per book).
- Limits: only photos uploaded from now on have previews. Imported website
  photos, and every photo before this, still draw (and measure) from the
  original.

### Step 3: measured splits kept between visits (122bb190)

| Reopen a 175-recipe book, 1x | before | after |
|---|---|---|
| Default theme | 2.85-3.3 s | 0.45 s |
| Bistro / Typewriter / Garden | 3.0-3.2 s | 0.42-0.47 s |
| Heirloom or Bistro, photos beside title or above | 3.0-3.2 s | 0.46-0.50 s |
| Pages differing from a fresh measurement | 0 | 0 |

Stored as row ranges, about 30-60 KB of localStorage per book and theme, keyed
by build, browser, pixel ratio, every layout setting and a hash of each
recipe's content. A miss is simply the old behaviour.

### Step 4: a cookbook downloads only the photos near the view (bb22eca9)

| 175-recipe photo cookbook, Storage emulator | before | after |
|---|---|---|
| First visit: photo requests / bytes | 262 / 135 MB | 1 preview / 0.1 MB |
| Reopen: photo requests / bytes | 236 / 120 MB | 4 previews / 0.2 MB |
| Reopen until laid out | 1.74 s | 0.49 s |
| Pages differing from the old build (Bistro, Garden x 3 photo layouts) | | 0 |

The emulator sends no cache headers, so its "before" reopen re-downloads what a
real browser would revalidate. Real photo vs 1x1 placeholder in the measurer:
identical splits for Heirloom, Typewriter and Keepsake x 3 photo layouts. A
cook's own Cmd+P on a cookbook still draws every photo (60 of 60, at 4 s and at
15 s, both builds). Card printing is untouched: `printAttempt.test.ts` (every
recording) and the quiet-print / print-button specs pass. Raw:
`raw/firstvisit.jsonl`; probes `probes/firstvisit.mjs`, `probes/cmdp.mjs`,
`probes/cachevisit2.mjs`. Test: `e2e/photo-downloads.spec.ts` (60 of 60 photos
before, fewer than half after).

### Step 5: page splits measured in the real fonts (fb4ed4ba)

The measurer trusted `document.fonts.status`, which only covers fonts already
requested; a theme nothing else on the page draws in reads "loaded" while still
in the fallback font. That was the Garden long-notes clip. It now loads its own
text's fonts before its first pass (`lib/measureFonts.ts`). Long-notes harness:
3 of 8 runs failed before (Garden letter 80 px over, once Winter), 12 of 12 pass
after; full layout sweep 18 of 18. On /print the theme picker's tiles load
every theme font at open, which is why customers weren't hit; the harness
(no picker) was. Raw: `raw/layout-*-fontfix.log`.

### Step 6: older photos get the cache header and a preview, once (branch claude/perf-photo-backfill)

Not part of the performance release: it waits on the production go-ahead, so it
lives on its own branch.

`scripts/photo-storage-backfill.mjs`: sets the one-year immutable header and
writes a 640 px preview beside each original, once per photo (no resizing
service, nothing recurring). Dry run by default; production needs
`--production`. Staging test (three seeded photos): headers set, download-token
links still 200 with identical bytes, previews 45-64 KB against 613-741 KB
originals, readable without a token, a second run finds nothing to do.
Production: 1,378 JPEG originals, 331 MB (read-only count); about 25 minutes
at six previews at a time. The client asks for those previews only where
`NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1`, set after that environment's run.

Imported website photos stay links to the site they came from; most are
already web-sized, and copying or resizing them would add storage or a
per-image bill for little gain. Not changed.

## Decisions that need Amelia

1. **Run the photo backfill on production** (Step 6, branch
   `claude/perf-photo-backfill`). Metadata patch plus a
   new `….preview.jpg` beside each of 1,378 photos in `cookpilot-bbecb`; nothing
   deleted or rewritten. Then set `NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1` on
   Production in Vercel. Ready, not done.
2. **Offline save feedback** (customer-facing). A real "offline" event already
   shows "Offline, changes pending". When the connection is up but goes nowhere
   (hotel Wi-Fi), nothing shows until the 45 s save timeout and its retry, then
   "Couldn't save". Proposed: show the existing "Offline, changes pending" once
   a save has waited 10 s. No new copy. Not built.
3. **Retry an import a reload interrupted** (customer-facing). Today the card
   says the import was interrupted and asks for the link again; that is
   deliberate (lib/queue.ts). Retrying link imports on their own would bill the
   parser again and could count against the free import allowance twice; photo
   imports can't be retried (the file is gone). Not built.
4. **Staging.** This branch has its own preview (staging Firebase), separate
   from the architecture release:
   https://recipeprinter-1zf6-qe2w4togy-amelia-wingers-projects.vercel.app
   It conflicts with `claude/release-1` only in `lib/analytics.ts` (keep both).

## Porting onto the architecture release

Architecture releases 2-4 (`claude/p1-access`) cut app/print/page.tsx to about
1,700 lines, moving its state into app/print/state/ and app/print/features/.
Git won't carry inline page edits across, so this branch keeps them to three,
with the logic in lib/ (which ports as is). Each needs re-homing into whichever
owner holds that code after A-3:

1. The print photo prefetch (`printPhotoUrls`): return no URLs when
   `cookbookMode`.
2. The `?project=` loader: when `newerLocalCopy` finds nothing, open
   `refusedLocalCopy(project, workingCopy)` as "recovered", with the account
   head's revision replaced by the refused copy's own base.
3. "Load that version" in the conflict prompt: `forgetWorkingBase()` before
   navigating.

Production will be on Next 15 / React 19 (A-7) before then. The architecture
release's own measurements (12-400 recipes, 1x/4x, production vs architecture
vs A-7) are in docs/perf-baseline-2026-12/ on that branch.

## Reliability

See `RELIABILITY.md` (rapid editing, autosave, interrupted imports, network
failures, two devices, recovery, printing and exporting).

## Running the probes

The probes are plain Node + Playwright scripts. Run them from the repository
root (they resolve Playwright from `./package.json`) against a `next start`
build wired to the emulators; the photo probes need 2560 px JPEGs at
`public/audit-photos/p1.jpg` to `p30.jpg` (not committed). Results append to
`probe.jsonl` / `reopen.jsonl` in the working folder.

- `probes/probe.mjs <recipes> <photos 0|1> <cpu> <label>`: load, 4 new themes,
  the same 4 again, scroll the rail down and back up (pop-in check), 2 new
  themes after scrolling, rail jumps; DOM/heap snapshots in between. Env:
  `BASE`, `VARIANT` (none, nothumbs, nohasglobal, nohasall, containmeasurer,
  cvrail), `ENGINE=webkit`, `STORAGE_PHOTOS=1` (photos from the Storage
  emulator, seeded by `probes/seedphotos.mjs`).
- `probes/reopen.mjs <recipes> <cpu> <label>`: open, reopen, and compare every
  page's text. Env: `BASE`, `THEME`, `PHOTOS_ON` ("Next to title", "Above
  recipe").
- `probes/photoson.mjs <base> <recipes>`: photo requests and bytes when a
  photos-on book is reopened, with each request's initiator.
- `probes/dbgmeasure.mjs <base>`: measurer and photo activity frame by frame
  on a first open and a reopen.
- `probes/visual.mjs`, `probes/mobile.mjs`: filmstrips of a theme change, and
  the phone Pages view.
- `probes/runall.sh <queue.txt>`: runs a queue of probe command lines, one at a
  time, each once the machine is quiet (`MINIDLE`, default 75).
- `e2e/audit-reliability.spec.ts`: the reliability probes (`CI=1 E2E_AUDIT=1
  npx playwright test e2e/audit-reliability.spec.ts --project=chromium`).
