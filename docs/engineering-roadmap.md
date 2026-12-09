# RecipePrinter engineering roadmap

The one maintained list of engineering work: what is open, what is done, and why each item sits
where it does. Every audit feeds this file instead of starting a new list.

- **Started:** 2026-12-06, reconciling `docs/audit-2026-10-13.md`, `audit-2026-11-02.md`,
  `audit-2026-11-12.md`, `audit-2026-11-30.md`, `audit-status.md` and the two architecture audits
  of 2026-12-06 (static review, then measurement).
- **How to keep it:** change an item's status in place and add the commit. New findings go in the
  right section with where they came from. Don't delete finished items; move them to "Done" so the
  reasoning stays findable. The older audit files are history; this file is the current state.
- **No seasonal freeze (Amelia, 2026-12-07).** Work is ordered by customer impact, risk, effort and
  how well it can be tested, not by the calendar. The 2026-12-06 holiday rule is withdrawn.
- **Release rules:** one PR per step; one change to the print page's state in production at a time,
  each followed by the 24-hour `node scripts/reliability-report.mjs 1` check before the next; risky
  switches land Monday to Wednesday mornings with a one-commit revert, never within 48 hours of a
  peak-traffic day. Changes to stored data ship readers first and state their data rollback
  (CLAUDE.md, "Changes to stored data ship readers first").

Status words: **Wave 1 / 2 / 3** (scheduled, see "Now"), **Done**, **Later** (deliberately after the waves), **Watch** (waiting on a
measured trigger), **Decided** (a product decision closed it), **Leave** (measured and fine).

---

## What the decisions rest on

Production, last 30 days (PostHog, read-only, 2026-12-06): 747 print presses (54% phones and
tablets), 159 card downloads, 19 cookbook exports, 19 purchases, about 1,900 imports.
Largest decks: 47 recipes printed as cards, **175 recipes in one exported cookbook**, one Paprika
user imported 273 recipes in 90 days.

Measured locally on a production build with emulators and a stub parser, 4x CPU throttle
(method under "How to re-measure"):

| Measure | 12 recipes | 60 (book) | 100 (book) |
|---|---|---|---|
| Load to laid out | 1.8 s | 2.7 s | 3.8 s |
| Longest blocking task on load | ~450 ms | ~415 ms | ~475 ms |
| DOM nodes | 3–5.6k | 3.6k | 4.0k |
| Work while idle | none | none | none |
| React commits while typing in a field | 0 | 0 | 0 |
| One committed edit | 7 commits, 8.9k renders, 48 KB to storage | | 7 commits, 5.9k renders, 399 KB to storage |
| Theme switch, visible deck settled | 1.8 s | 1.8 s | 1.8 s |
| Theme switch, background blocking after | 0.8 s | 1.5 s | 2.7 s |

`/print` first-load JavaScript: ~430 kB gzipped, 125 kB of it the page's own chunk (58 kB in
September). Conclusion: the app is not slow at today's sizes. The risks are reliability we can't
see, data that can outgrow its storage, and a print page whose state has no clear owners.

---

## Now: two initiatives, architecture first

Decided by Amelia 2026-12-07 (evening). There are two separate initiatives, and the first is finished
before the second resumes:

1. **Architecture, infrastructure, reliability and technical debt** (this section). Scoped by what a
   clean, reliable, maintainable RecipePrinter needs, not by what any one feature depends on. No
   dates; each step done properly, in dependency order, each its own PR with its tests, under the
   release rules above.
2. **Studio: pricing, entitlements, billing and features.** Paused. Its decisions and its build plan
   live on branch `claude/studio` (commits 69518a5c, 849751f1, the plan model with `STUDIO_LIVE` in
   db5238ee) and in the "Pro and Studio: the plan" Claude Doc. It resumes on top of the finished
   foundation, so its plan, intents, stores and features have owners waiting for them.

Earlier the same day: the waves plan (approved with three decisions: tests wherever judgment says,
A-5 before Studio, A-7 after A-1 to A-3), then a Studio-first re-plan that deferred most of this to
January. The Studio-first re-plan is withdrawn.

**Wave 1: small, contained, each its own commit** (SHIPPED 2026-12-07 10:46 ET, PR 474, merge 9836df8f; every row below is live. Shipped about 2 hours after the reliability release on Amelia's say-so, not after the usual 24 hours, with #472 clean at its 2-hour check)

| Item | Status |
|---|---|
| N4 Closed phone sheets reachable by Tab (`inert`) | Done `01323f03` |
| H3 Cookbook format change doesn't re-measure (fix, with a test) | Done `dcf3a0d6` |
| H4 No limit on parallel photo uploads; a retried save re-uploaded everything | Done `d8ddb046` |
| Print architecture step 0: `docs/print-architecture.md`, the ratchet check in verify and CI, the CLAUDE.md rule | Wave 1 |
| M3 Browser gives up at 75 s, server runs to 85 s | Wave 1 |
| A-12 Toasts carry their own action | Done `8ed5e4e8` |
| A-9 One Projects-list read in flight per account | Done (see commit "One projects-list read at a time") |
| A-8 Bundle size check in CI (`npm run audit:bundle` after the CI build; /print 437 kB first load, budget 445) | Done (see commit "Bundle budgets") |
| Security tidy-ups: `/api/pro/manage` origin check and rate limit; signed-out RevenueCat lookups removed; `X-Content-Type-Options` + `Referrer-Policy` | Done `16351d55` |
| `npm audit` triage | Done 2026-12-07: nothing reachable; refresh with A-7 (security register) |
| `sharedRecipes` readable by anyone: find readers, then restrict (rules deploy needs Amelia's go-ahead) | **Deployed 2026-12-07 10:27 ET** with Amelia's go-ahead, from this branch before it merged (live rules = this file; the previous live file was identical except this line). CookPilot's emulator copy matches (CookPilot 9f88011). Still in use: the CookPilot app's share links read one by id. Rollback: release ruleset `62dc0739-7463-45d9-a1b9-5f1e98c1892e` again, or deploy the old line. Until this branch merges, a rules deploy from the production branch would quietly re-open listing |

**Print page architecture (added 2026-12-07).** Amelia asked for a clear path from the 9,600-line
page to genuine separation of responsibilities, not files moved for line count.
[docs/print-architecture.md](print-architecture.md) defines the destination (domain in `lib/book`,
`lib/access`, `lib/render`; one owner per piece of state in `app/print/state/`; features in
`app/print/features/`; the page as a composition root), the rules, the guardrails that stop it
growing back, and eight steps. A-1, A-2, A-3, A-4, A-12 and P-1 are steps of that path; the waves
below schedule them.

| Step | What | Roadmap item | Wave |
|---|---|---|---|
| 0 | Architecture doc, ratchet check, CLAUDE.md rule | new | 1 |
| 1 | `lib/access` + `Access` store | P-1 | 2 |
| 2 | `lib/book/identity.ts` + `BookSession` | A-1 | 2 |
| 3 | `lib/render` | A-4 | 2 |
| 4 | `Toasts` and `Output` stores | A-12 (toast half done in Wave 1) | 2 |
| 5 | `lib/book/document.ts` + `BookStore` (settings, then content and undo) | new | 3, alongside Studio |
| 6 | `Workflows` | A-2 | 3 |
| 7 | Features read stores; UI state moves with them | A-3 | 3 |
| 8 | Page is a composition root; budgets at their floor | | 3 |

Done when: `app/print/page.tsx` holds no domain state (a few hundred lines, effects for route and
hand-off only), every row of the ownership tables in the architecture doc has one owner, and Studio's
features were built in their owners rather than the page.

**Initiative 1: the order** (architecture steps are in docs/print-architecture.md)

| # | Step | Status |
|---|---|---|
| 1 | P-1 step 1: Print and card downloads ask one rule (`lib/access/cardJob.ts`, parity test) | Built on `claude/p1-access` (52cfb989); not shipped |
| 2 | P-1: a data-driven plan model for today's products (Pro, single themes, per-book unlocks, gift credits, partners); server routes, then every browser purchase check, then the `Access` store. Studio later adds a plan row, not logic | Built on `claude/p1-access`: plan model (b03947a9), server routes (74b9e8ac), browser gates and `app/print/state/access.ts` (03fd30a6); not shipped |
| 3 | Book capacity guard: adding recipes stops with a clear message before a book would pass ~80% of one document; every way a recipe gets in | Built on `claude/p1-access` (lib/projectCapacity.ts); not shipped |
| 4 | A-1: one owner for "which document is this" (shadow, switch, delete the refs) | Shadow built on `claude/p1-access`: `lib/book/identity.ts` (attachment, revision, check, kept) runs beside the page's fields in `app/print/state/bookSession.ts` and reports `book_identity_anomaly`; zero anomalies across the real-page save tests, and every identity event (including emptying a kept card job and opening a link over newer device edits) now has a real-page test that fails if the model disagrees. Ships after P-1's report. Then, in its own release once production stays quiet: model opening (`projectLoading`, `loadedProjectIdRef`, `appliedProjectIdRef`, `projectAccess`), the working id (`projectIdRef`, `meta.projectId`), conflicts (`conflictProjectId`) and `currentProject`'s fallback chain; switch saves to read the model; delete the refs |
| 5 | A-5: split large books across documents (after A-1, which gives the save one owner), with the device backup moved off shared localStorage | |
| 6 | A-4: one render context for every renderer | |
| 7 | `Output` store (the rest of A-12) | |
| 8 | `lib/book/document.ts` + `BookStore`: settings, then content and undo | |
| 9 | A-2: workflows | |
| 10 | A-3: features read stores; the page becomes a composition root, budgets at their floor | |
| 11 | A-6: legacy data cleanup (production count, dry run, go-ahead) | |
| 12 | A-7: Next 15 / React 19 and the dependency refresh | |
| 13 | S7 `frame-ancestors`; M9 recheck | |

On watch with their triggers, not deferred: M1b, A-10, F3/F9/F11, S4, C1.

**`/print` as it shrinks** (`app/print/page.tsx`; budgets in `scripts/print-architecture-check.mjs`
drop with each row; target: a composition root of a few hundred lines)

**Later, on the merits:** A-10, S4, F3/F9/F11, M1b, and "Leave alone". A-7 (Next 15 / React 19)
was built early, on its own branch from production; it ships only after a staging rehearsal (report
below).

### A-7: Next 15.5 / React 19 and the dependency refresh (built 2026-12-07, not shipped)

On `claude/next15-react19`, cut from production (`5158bc15`), two local commits, not pushed. This is
the report for row 12 of the Initiative 1 table on `claude/p1-access`. Ships branch, then staging,
then production, on Amelia's say-so.

**What changed.** Next 14.2.35 → 15.5.29; React and React DOM 18.3 → 19.2 (App Router runs Next's
own bundled React 19.2, and the top-level copy the unit tests use is kept on the same line);
eslint-config-next 15.5.29; React 19 types. Refreshed within existing ranges: Firebase 12.15 → 12.19,
RevenueCat purchases-js 1.46 → 1.81, posthog-js 1.422 → 1.457, libheif-js 1.19 → 1.23,
qrcode-generator 1.4 → 1.5, Playwright 1.63 → 1.65, puppeteer-core, PostCSS, Autoprefixer. Majors,
for the audit: Vitest 2 → 4 and sharp 0.34 → 0.35.6. Kept: ESLint 8 with `next lint` (both still
supported by 15.5; the move to ESLint 9 and the ESLint CLI goes with Next 16), Tailwind 3,
TypeScript 5, `@types/node` 20, Firebase 12 (13 is a major).

**What the upgrade forced, and the fix.**
- Dynamic route `params` are a Promise: `/[slug]`, `/print/[slug]`, `/redeem/[code]` and the `/p`,
  `/partner` and `/welcome` route handlers await them. Nothing used `cookies()`, `headers()`,
  `searchParams` props, `useFormState`, `forwardRef` or `request.geo`.
- Fetch caching: no change needed. Every server `fetch` already says `cache: "no-store"`, and every
  GET route handler already declares `dynamic` or reads the request. The build's route table is
  identical to Next 14's: no route moved between static and dynamic.
- React 19 types: `useRef<T>(null)` is `RefObject<T | null>`, so `useModalFocus` and
  `PrintConfigPanel` accept that; the global `JSX` namespace is `React.JSX` (one test).
- The new hooks lint rule reads any function named `use` as React's `use()`; a test helper in
  `lib/workingDraft.test.ts` is renamed.
- `.eslintrc.json` is `root`: a worktree sits inside the main checkout, and ESLint 8 merged in the
  parent's config, which failed once the two had different eslint-config-next versions.
- Next 15 writes `target` into `tsconfig.json` and a routes reference into `next-env.d.ts` on every
  build; both are committed as a default `.next` build writes them. A build with `NEXT_DIST_DIR`
  rewrites the `next-env.d.ts` path: don't commit that.
- Vite 8 (under Vitest 4) compiles with oxc, not esbuild: `vitest.config.ts` sets oxc's JSX runtime.
- CI's Playwright container follows the installed version (`v1.65.2-noble`, caught by the
  `playwrightImage` guard test).
- Bundle budgets: the framework chunks every page shares went from 88.7 to 104 kB while the pages'
  own chunks did not grow, so every route gained 5 to 9 kB. Budgets raised by that (`/print` 446 kB of
  450, `/projects` 270 of 275, `/` 226 of 230, others 266), with the reason in
  `scripts/bundle-budget.mjs`.
- The lockfile is written with npm 10 (what CI's Node 20 ships); this Mac's npm 9.9 crashes
  resolving Vitest 4's peers.

**Checks run.** `npm run verify` green (1,858 unit tests). (The first run of it passed only because this worktree sits inside the main checkout and borrowed its top-level `vite`; a clean checkout failed `tsc` on `vite/client`. Fixed 2026-12-08 by declaring `vite` directly, 3a6e0972, and re-checked in a checkout outside the main tree.) `CI=1 npx playwright test
--project=chromium`: 114 passed (all of production's specs; `claude/p1-access` adds two).
`npm run audit:bundle` passes. `lib/printAttempt.test.ts` passes (15). Old-Safari scan of the built
chunks (lookbehind, regex `v` flag, static blocks, 16+ methods): the new framework code is clean;
the only hits are pdf.js (lazy, unchanged) and the known `structuredClone`.

**Print.** `lib/printAttempt.ts` and the print output code are unchanged. Print-related files
touched: `lib/useModalFocus.ts` and `components/print/PrintConfigPanel.tsx` (a type each) and
`app/print/[slug]/page.tsx` (awaits `params`). What did change under the Print button is React and
the Next runtime, so it was pressed on the real `/print` from a hand-off link, served from this
branch's production build: iPhone 15 Safari (iOS 17.5 Simulator) opened its sheet on one tap with
the recipe on page 1, and Cancel gave the button back; Android Chrome (rp-pixel) opened its dialog
with the recipe on one Letter page, and Back brought the "Ready to print your next one?" prompt. Both
as production behaves. The second blank sheet on iPhone is the known Safari header spill.

**npm audit, refreshed.** Production dependencies: 6 findings, none reachable. `@grpc/grpc-js` (via
Firebase 12.19, still pinned at 1.9): server-side flaws, we are a client; Firebase 13 is the fix,
its own change with sign-in tested. PostCSS 8.4.31 inside Next: build time, our own CSS; fixed only
in Next 16. Dev only: `glob` via ESLint 8, until ESLint 9. Cleared by this branch: the critical
`tinypool` and the vite/esbuild chain (Vitest 4), sharp's libvips, libheif and librsvg advisories
(0.35.6), `protobufjs`, `websocket-driver`, `source-map-js` and `nanoid` (refreshed), and Next 14's
remaining 26 advisories including the two image optimizer RCEs (15.5.29).

**What staging must cover.** Things no local test reaches:
- Purchases, all of them, in sandbox: RevenueCat purchases-js jumped 35 minor versions. Pro monthly
  and annual, a cookbook unlock, a gift, a discount code, the Pro portal link.
- Sign-in on a phone: Google and Apple redirect, email code, with the Firebase 12.19 SDK.
- Vercel itself: middleware (canonical-host redirect, country cookie, anonymous owner cookie), the
  social bio and partner redirects, the PostHog and Firebase auth rewrites, `/_next/image` on
  landing pages, and ISR on the SEO pages (hourly revalidate).
- The server routes on Vercel's Node runtime: `/api/card-export`, `/api/cookbook-pdf` (one real
  export each), `/api/parse` with one import, `/api/pdf-link`.
- HEIC photo import on an iPhone (libheif-js 1.23).
- Print on a real iPhone and Android phone, and Mac Safari (the Firestore pause before print).
- Analytics on staging's own PostHog project: events still arrive with posthog-js 1.457.
| Step | Lines | useState | useEffect | useRef | What left the page |
|---|---|---|---|---|---|
| Ratchet set (a86a5fe8) | 9,594 | 100 | 76 | 58 | |
| Production 2026-12-07 (Wave 1, 9836df8f) | 9,542 | 97 | 73 | 58 | Toasts carry their own action; reliability fixes |
| P-1 step 1 (52cfb989) | 9,529 | 97 | 73 | 58 | The card job's Pro locks, to `lib/access/cardJob.ts` |
| P-1 browser gates, `Access` store (03fd30a6) | 9,500 | 95 | 72 | 58 | Every feature gate, to `lib/access/plans.ts`; the hand-off pass and effective customer info, to `app/print/state/access.ts` |
| Capacity guard (d365bfa3) | 9,497 | 95 | 72 | 58 | The size warning threshold, to `lib/projectCapacity.ts` (the guard itself lives in the queue) |
| A-1 shadow | 9,458 | 91 | 71 | 56 | Book identity (saved id, revision, last saved, ever kept, attach check), to `app/print/state/bookSession.ts`, with `lib/book/identity.ts` in shadow |

### Shipped 2026-12-07: the reliability release

| # | Item | Why | Status |
|---|---|---|---|
| N-1 | Local `npm run verify` and `next build` fail on the gitignored `tmp/` scratch folder (N6, Nov 30) | Every session sees red locally and learns to ignore it | Done |
| N-2 | Next 14.2.29 → 14.2.35 (patch) | Fixes two high Server Components DoS advisories plus four moderate/low ones, without a major upgrade | Done |
| N-3 | Card downloads drop per-part text sizes, photo crops and other book settings (N2, Nov 30) | Pro customers' downloads don't match the preview | Done |
| N-4 | Undo and Upgrade on toasts are found by matching the toast's words | A copy edit would silently remove Undo | Moved to A-12 (Wave 1): no live failure found |
| N-5 | Links with `srsltid`, `igsh`, `_gl`, `gbraid` count as new imports (H1, Nov 2) | Costs customers free imports and bills a second parse | Done |
| N-6 | A book too big to save keeps retrying and re-uploading photos; no save failure is reported anywhere (M5, Nov 2, plus today) | See "Large cookbooks" below | Done |
| N-7 | 5% of card downloads fail with 502 and nothing says which of four causes | The most common paid-path failure, undiagnosable today | Done |
| N-8 | Errors outside an error boundary (rejected promises) and full device storage are never reported | The 10 exceptions a month we see are only the ones that crash a page | Done |
| N-9 | Characterization tests for the save path's untested branches | Needed before the identity work below; approved 2026-12-06 | Done |

---

## Large cookbooks and bulk imports

We sell unlimited recipes per book and bulk imports (Paprika up to 5,000 recipes, CookPilot
libraries). Investigated 2026-12-06.

**Where each copy of a book lives, and its ceiling**

| Copy | Size per recipe | Ceiling | Recipes at the ceiling | What happens past it |
|---|---|---|---|---|
| Account: `printProjects/{id}/content/main` (Firestore) | Paprika ~1.2 KB, website ~2.3 KB, after `slimIngredients` | 1 MiB per document | **~450 website / ~860 Paprika** (~610 for large Paprika recipes) | Every save fails. Before N-6 it failed the same way on every autosave, re-uploading unsaved photos each time, with a generic error |
| Tab: `sessionStorage` queue | ~2.5 KB (unslimmed) | ~5 MB per origin | ~2,000 | Queue stops persisting; a reload loses edits since |
| Device backup: `localStorage` working draft | same as queue | ~5 MB, **shared** with the device shelf (up to 40 whole books) | lower, depends on the shelf | Backup silently stops (console only, until N-8) |
| Cookbook PDF request body (Vercel) | ~2.3 KB | 4.5 MB | ~1,900 | 413, export fails |

Measured: Paprika sizes from `test-files/Test Paprika Export (37 recipes).paprikarecipes` run
through `adaptPaprikaRecipe` and `slimIngredients`; website size from the 80-recipe figure in
`lib/printProjects.ts`. Today's largest real book (175) is about 40% of the account ceiling.

These sizes are JSON lengths. Firestore's own count (`lib/projectSize.ts`, which the save guard
uses) came out about 25% lower on a synthetic 450-recipe book (714 KB), so the account ceilings
above are on the safe side. `project_size_warning` reports the real figure.

**Decision:** not urgent this month, real within months, and the fix is a storage-format change, so:

1. **Done (N-6):** check the size before saving. A book over the limit doesn't attempt the doomed
   write or the photo uploads and reports `project_save_failed` with `reason: "too_large"`. The
   cook still sees the same "Couldn't save" and Retry as any failed save: new copy for this case
   belongs with A-5, when there is something better to tell them. Every other save failure is reported with its
   reason too, and books past 60% of the limit report `project_size_warning` once per session,
   which is the trigger below.
2. **Initiative 1, step 5 (A-5):** split recipe content across several documents in the same transaction
   (`content/main` + `content/part-N`). Only books over the threshold use the new form, so every
   existing book keeps its exact format. Needs: a reader that understands both forms, deletion of
   stale parts when a book shrinks, a Firestore rules check for the new document ids, and a
   guard so a tab on an older release can never load half a book and autosave it. That last
   one is why it gets a design pass first.
3. **Watch:** start A-5 as soon as any `project_size_warning` appears, or a book passes 300
   recipes.
4. **Done (Initiative 1, step 3):** the capacity guard (`lib/projectCapacity.ts`). Adding stops at
   80% of the document, in the queue, for every way a recipe gets in: an import is refused before
   it's metered or parsed, a batch keeps what fits, and the cook is told the book has reached its
   current capacity and their recipes are saved. Nothing already in a book is taken out. `project_capacity_reached` reports each
   stop, and is a second A-5 trigger.

---

## Security register

Every security finding from every audit, current state verified 2026-12-06.

| ID | Finding | Status |
|---|---|---|
| S1 | Cookbook unlocks server-authoritative (RevenueCat webhook) | Done (webhook live; rules deny client writes) |
| S6 | Two `firestore.rules` for one backend | Done: this repo's rules are deployed to cookpilot-bbecb. Last byte-compared with live 2026-09-04; **re-compare after the next rules deploy** |
| N5 | `recipe-images/` accepted any file | Done (`69ad3ba9`, deployed) |
| M1a | Paid routes callable from other websites | Done (`1b129069`, Origin check) |
| M1b | Rate limits are per server instance (`lib/server/rateLimit.ts`) | Watch: ~1,900 imports/month; move `/api/parse` and `/api/cookbook-pdf` to a shared counter (Vercel KV) if ScraperAPI or Vercel usage shows abuse |
| — | Next.js advisories | **Fixed on `claude/next15-react19` (Next 15.5.29), not shipped; see "A-7" under "Now".** 14.2.35 patch is N-2 (done). 26 advisories remain with no 14.x fix; the rest need 15.5.28+ (A-7, after the season). Three are critical RCEs: GHSA-p293-qw3h-jr36 needs a Windows-hosted server (Vercel runs Linux, so it doesn't apply); GHSA-2xp9-vwfh-vxw4 (AVIF) and GHSA-2464-fhr4-w9xw (SVG, glibc Linux) are in the Image Optimization API, which this app uses through `next/image` for local images. On Vercel `/_next/image` is served by Vercel's own optimizer rather than the app's sharp, but the advisories don't say Vercel is unaffected, so treat these as the reason A-7 is first after the season, and confirm with Vercel if it can't wait. The repo's own `sharp` (0.34.5; 0.35.5+ fixes the SVG one) is only used by the local dev PDF renderer. The RSC DoS ones do apply, and the patch covers the two highest |
| — | Other dependency advisories (`npm audit --omit=dev`, triaged 2026-12-07) | None reachable. `@grpc/grpc-js` (via firebase): a gRPC *server* auth flaw, we are a client. `dompurify` (via posthog-js only): needs `IN_PLACE` mode with a node-removing hook. `websocket-driver`: a WebSocket *server* flaw, we are a client. `protobufjs`: parsing attacker `.proto` files, never done. `postcss`, `source-map-js`: build time. `nanoid`: negative or zero sizes, never passed. `npm audit fix` would move the Firebase SDK 12.15 → 12.19 and `re2js` a major version, so it goes with A-7's dependency refresh, tested with sign-in, not as a lockfile tidy-up. **Re-run with A-7 (2026-12-07):** six left, none reachable; see "A-7" under "Now" |
| S7 | No security headers | `X-Content-Type-Options` and `Referrer-Policy` done `16351d55`. Later: `frame-ancestors`. Not now because `frame-ancestors` has to allow PostHog's heatmap view (it frames the site) and any partner embeds, and a wrong header on every response is a bad holiday surprise. CSP report-only first |
| C1 | Cookbook PDF prints whatever is sent | Decided (Amelia, 2026-11-30): no rule. Optional hardening (refuse an id with no saved project) later |
| M2 | localStorage edit lifts the cookbook preview cap and watermark (the PDF stays protected) | With Studio (its preview rules decide it); downloads stay gated on the server |
| — | `sharedRecipes` readable and listable by anyone (`firestore.rules:172`) | Done 2026-12-07: `get` only, deployed (Wave 1 notes). Was: check whether anything still reads it; then restrict to `get` or remove. Rules deploy needs a go-ahead |
| — | `/api/pro/manage` has no rate limit or origin check | Wave 1 (it only returns the caller's own portal link) |
| — | Signed-out RevenueCat lookups still live in `/api/card-export` and `/api/print-pass` | Wave 1 (purchases need sign-in now) |
| S4 | SSRF check resolves DNS then fetches (rebinding window) | Leave: `lib/server/publicAddress.ts` checks every hop and redirects are capped at 3; covered by `parseRouteSsrf.test.ts`. Revisit only with a pinned-IP fetch if the route ever fetches more than HTML |
| — | Session replay records recipe text (only inputs masked) | Check the privacy page says so (copy task, not engineering) |

---

## Architecture items: detail (scheduled under "Now")

Measured runtime is fine; the order is by how many recurring bugs each item removes. Schedule and status live under "Now".

| # | Item | Why this order | Notes |
|---|---|---|---|
| A-1 | **One owner for "which document is this"** | The print page tracks identity in 8 places (`?project=`, `savedProjectId` + ref, `meta.projectId`, `projectIdRef`, `everKeptProjectId`, `loadedProjectIdRef`, `appliedProjectIdRef`, `conflictProjectId`) and the save picks one by a fallback chain (`app/print/page.tsx`, `currentProject`). Overwritten books, saves into the wrong account and duplicate projects all came from here | A pure state machine: draft, loading, attached (id + revision), conflicted; events open, first save, saved, conflict, account changed, leave. Unit-test every transition. N-9's tests (`lib/printPageSave.test.tsx`, last four describes) are its safety net. Found while writing them: when a `?project=` read fails, the tab's own earlier working copy is still adopted as a separate project under its own id (it never touches the linked book). Decide in the state machine whether a failed open should keep that copy |
| A-2 | **Workflows as explicit steps, not state + effects** | About 10 "pending" states and refs (print after checkout, add after buying, open on arrival, swap, replace, focus after import) fire from effects; 35 effects have hand-kept dependencies and depend on source order | Convert the ones with bug history first; `untilBookSettled` is the pattern |
| A-3 | **Domain contexts with stable actions** | PrintDeck takes 95 props, PageRail 66, the config panel 50; every commit re-renders 6–9k components. Not slow yet, but nothing can be reasoned about alone | Falls out of A-1 and A-2. Don't split files for line count |
| A-4 | **One render context for every renderer** | `/print`, `/export`, the harness and `/api/card-export` each assemble theme, fonts, scales and page looks by hand; N2 came from that | N-3 fixed today's gap: downloads send every `BOOK_SETTING_KEYS` setting, and the pure page-look rules moved to `lib/pageLookRules.ts` so a route can use them. This removes the pattern |
| A-5 | **Split large books across documents** | See "Large cookbooks" | Initiative 1, step 5 (after A-1) |
| A-6 | **Legacy data cleanup** | `stashedCookbook` (nothing writes it, six readers), pre-split v1 project documents, old recovery keys in `lib/workingDraft.ts` | Count in production first (`scripts/legacy-collections-audit.mjs` pattern), dry run, go-ahead, then delete the read paths |
| A-7 | **Next 15.5 / React upgrade and dependency refresh** | Remaining Next advisories, including two critical Image Optimization RCEs with no 14.x fix (fixed in 15.5.28+); Next 14 is out of support | Built on `claude/next15-react19` (Next 15.5.29, React 19.2), not shipped: waits on a staging rehearsal. See "A-7" under "Now" |
| A-8 | **Bundle budget in CI** | `/print` own chunk 58 → 125 kB gzipped in three months | A failing size check, not a refactor |
| A-9 | **Library reads** | `loadPrintProjectSummaries` reads the whole collection from the server for six callers, no shared cache (F5/F6 related) | Small; one in-flight read per account |
| A-10 | **Theme-switch re-measure** | 2.7 s of background blocking at 100 recipes (PF1 leftover) | Only if books over ~100 recipes become common |
| A-11 | **Security headers** (S7) | See register | |
| A-12 | **Toasts carry their own action** (was N-4) | Undo and Upgrade are shown by matching the toast's words (`app/print/page.tsx`: `startsWith("Deleted ")`, `endsWith("part of Pro.")`, `linkedToast.message`). Checked 2026-12-06: only the page's own two messages match today, so nothing is broken; the risk is a future copy edit silently dropping an action | Moved out of Now because it is a print-page state change with no current failure. Do it with A-2: one `{ message, tone, action? }` value in `useToast`, set in one call, so an action can't outlive or miss its message |

---

## Open correctness and speed items carried from earlier audits

| ID | Item | Status |
|---|---|---|
| H2 | Full-page recipe measured with a header photo | Done (`44dc84b9`) |
| H3 | Changing the cookbook format doesn't re-measure (format not in `faceKey`, `lib/usePrintSheets.tsx`) | Wave 1, with one jsdom `usePrintSheets` test |
| M9 | Description setting not passed to the measurer | Recheck: "Show on recipes" was removed 2026-12-06, so this may be moot |
| F2 | Opening a project could hang forever | Done (read deadlines in `printProjects.ts` and `cookbookUnlocks.ts`) |
| M3 | Browser gives up at 75 s, server runs to 85 s | Wave 1 |
| N4 | Hidden phone sheets reachable by Tab (accessibility; matters at high zoom) | Wave 1: `inert` on closed sheets. Manual check at 400% zoom |
| F3, F9, F11 | First card waits for all measuring; Firestore on `/print` for everyone; homepage prefetches `/print` | Leave for now: measured load is fine at real sizes (see table); revisit with A-8 |
| H4 | No limit on parallel photo uploads | Wave 1 |
| — | Rate of failed imports ~10% (`no_recipe`, `blocked`) | CookPilot's parser, not this repo |

---

## Leave alone (measured, 2026-12-06)

- Layout engine and deck virtualization: DOM size flat from 12 to 100 recipes, idle cost zero.
- Inline editing: typing in an open field causes no React work at all.
- Save transaction: revision check, recipes in a separate document, unchanged content skipped.
- Autosave fingerprint (0.6 ms on 60 recipes, earlier measurement).
- Print button rule and its recordings.
- Server routes (lean, tested), theme registry, dialog system, SEO data in TypeScript.
- Legacy $1.99 theme entitlements: customers paid for them.

---

## Done

| Item | Commit |
|---|---|
| Roadmap: both audits reconciled into this file | `49c38cfd` |
| N-1 Type check skips the gitignored `tmp/` | `508fe734` |
| N-2 Next 14.2.35 (6 advisories); remaining ones recorded in the register | `668c8b31` |
| N-3 Card downloads keep text sizes, photo crops, photo position; per-card text size locked on the server. Test: `lib/server/cardExport.test.ts` | `0b4bbf2a` |
| N-5 Import meter and queue drop the full tracking list. Test: `lib/importUrl.test.ts` | `f2982840` |
| N-6 Too-large save guard; `project_save_failed`, `project_size_warning`. Test: `lib/printSaveWrite.test.ts` | `e28c6cec` |
| N-7 Card-export failure reasons on every error and in `card_download_failed` | `cbeb648d` |
| N-8 Uncaught errors to PostHog (production, deduplicated, five per load); `working_draft_backup_failed` | `13a77c15` |
| N-9 Characterization tests: link open, failed open, cookbook first save, both conflict answers | `701ac042` |

| Found in the pre-ship review: a reload after a failed save called the book saved, and reopening it from Projects after the tab closed opened the account's older copy over the device's edits (all failures; a too-large book lost them for good). Test: `lib/printPageSave.test.tsx` "writes the device's edits against the version they came from" | `0b583857` |
| Card downloads leave out the upload list (legacy base64 uploads could pass the 4 MB route limit) | `c452a0ff` |
| Monitoring plan and `scripts/reliability-report.mjs` | `e272c7ef` |

Shipped as PR #472 (merge `8eacc8f5`), live 2026-12-07 08:26 ET. Hashes above are the shipped commits.

**Next.js advisories, checked 2026-12-07 (no action before A-7):** the Windows one needs a Windows host.
The two image-optimizer ones need an attacker's AVIF or SVG to reach the optimizer: SVG is refused
before decoding (`dangerouslyAllowSVG` is off), there are no `remotePatterns`, nothing in `public/` is
AVIF, and no same-site route returns user-supplied image bytes, so only our own files are ever
optimized. Third-party write-ups also report Vercel disabled AVIF decoding in its central optimizer.
Re-check if `remotePatterns`, `dangerouslyAllowSVG` or an image-serving route is ever added before A-7.

**Monitoring:** [docs/reliability-monitoring.md](reliability-monitoring.md) has the baseline, the
thresholds, the check-ins after shipping, rollback per commit, and the line in the Growth Lead's Sunday
digest. `node scripts/reliability-report.mjs` gives every number.

**After shipping, check in PostHog:** `card_download_failed` by `reason` (which of the four 502s
it is), `project_save_failed` by `reason`, any `project_size_warning` (the A-5 trigger), and
`$exception` events with `uncaught` set (new; expect a burst of extension and third-party noise at
first, which may need adding to the ignore list in `lib/analytics.ts`).

---

## How to re-measure

- **Build:** export HEAD to a scratch folder (`git archive HEAD | tar -x -C <dir>`), link
  `node_modules`, build with every `.env.local` variable blanked plus the emulator settings from
  `playwright.config.ts` (`firebaseTestEnv`), then `next start` on a spare port. Nothing reaches real
  Firebase, ScraperAPI or PostHog, and the main tree is untouched.
- **Deck:** seed `recipeprinter:queue:v1`, `recipeprinter:print-job:current:v1` and
  `recipeprinter:project-meta:v1` in session storage before `/print` loads (no parsing, no billing).
- **Browser:** Playwright with `Emulation.setCPUThrottlingRate` 4; count commits with a stub
  `__REACT_DEVTOOLS_GLOBAL_HOOK__`, long tasks and event timing with `PerformanceObserver`, storage
  writes by wrapping `Storage.prototype.setItem`. Wait on `.recipe-print-shell--measuring` clearing.
- **Production numbers:** read-only HogQL (see the PostHog access note); never load the live site.
