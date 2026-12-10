# Closeout review: architecture, reliability and performance initiatives (December 2026)

Written 2026-12-09, evening, after PR 500 (R1 + R2) reached production. An independent review of
what the initiatives that began with the 2026-12-06 audits actually changed, checked against the
production code, its tests, the recorded measurements and production telemetry. It closes the
initiative and is the baseline future work is measured against.

**What was checked:** the production tree (`b9ff2e75`, identical to `f0827605`); the pre-initiative
production commits `a304355e` (before PR 472) and `5158bc15` (before the architecture releases);
`docs/engineering-roadmap.md`, `docs/architecture-report-2026-12.md`, `docs/print-architecture.md`,
`docs/perf-audit-2026-12/`, `docs/perf-baseline-2026-12/`, `docs/reliability-monitoring.md`;
`npm run verify` on the production tree (green: 240 test files, 1,933 tests, design-system and
architecture checks pass); about 20 targeted unit test files rerun; PR 500's CI (verify, rules,
e2e x3, layout sweep x4, all green); read-only PostHog queries. Four reviewers read save and data
integrity, payments and access, architecture quality, and blind spots independently. Every
finding they made that is used here was re-checked against the code.

**Labels:** **Confirmed** = traced in code or measured. **Theoretical** = plausible from the code
but not reproduced. File references are to the production tree.

---

## 1. Verdict

- **The initiatives were worth doing, but not for the reason most of the effort went into.** The
  biggest wins customers will feel came from the smaller pieces: the reliability release, the
  performance release, A-5 (big books save) and A-7 (Next 15). The `/print` decomposition was
  most of the effort and is mostly invisible to customers by design. Measured, it's neutral on
  speed and slightly negative on bundle size and total code.
- **The domain extraction is genuine; the page decomposition is mostly relocation.** `lib/access`
  (one purchase rule, parity-tested browser against server) is the best piece of the work.
  `lib/render`, the print-job edits and the import-landing and follow-up rules are real too. The
  UI state that left the page mostly still has several writers. It's spread across 85 files
  instead of one, passed through hooks that take up to 25 parameters.
- **Data safety is at least as good as before and better in three specific ways**: books over 1 MiB
  save, edits refused by a conflict survive a reload, and save failures are reported with a reason.
  The architecture's own safety claims (stores, the A-1 identity model) aren't true yet. Saves
  still pick their target from the same refs, and the identity model only reports.
- **Two data-loss paths the audits missed are worth fixing before new feature work** (section 6,
  B1 and B2). Both are small fixes. One predates the initiative, and A-5 makes the other more
  likely.
- **The biggest open risk is how the releases landed, not the code.** On 2026-12-09, five
  significant releases reached production between 12:04 and 15:35 ET: the performance release,
  split-book writes, the big-library fix, Next 15 / React 19, and R1 + R2. That was Amelia's
  decision to make, and every one passed CI and its staging checks. But no production signal
  can now be attributed to a single release, and the combined build was never performance-measured
  as a whole. The next seven days of `scripts/reliability-report.mjs` are the real acceptance test.
- **The initiative can close.** What's left is a short list of bounded fixes (section 7). None of
  them justifies reopening a refactor.

---

## 2. Before and after

Before = production on 2026-12-06 (`a304355e`) unless noted. After = production now.

| Area | Before | After | Verdict |
|---|---|---|---|
| `/print` page | 9,567 lines, 98 useState / 73 useEffect / 59 useRef | 1,665 lines, 7 / 15 / 12 | Real, but see the next three rows |
| All `app/print` code | 11,380 lines in 12 files | 14,039 lines in 85 files (+23%) | More code, not less |
| Hooks across `app/print` | 317 (useCallback 42) | 351 (useCallback 72) | Higher |
| `exhaustive-deps` suppressions | 35 in `app/print` (68 repo-wide) | 39 (72) | Unchanged in substance |
| Domain rules outside React | none | `lib/book`, `lib/access`, `lib/render`: 1,069 lines, 960 lines of tests | Genuine improvement |
| Purchase decision | page plus three server routes, drifted | one rule, `cardJobParity.test.ts` | Genuine improvement |
| Unit test files / e2e specs | 215 / 47 | 240 / 56 | +25 / +9 |
| CI required checks | verify only, effectively | verify, rules, e2e x3 required | Better |
| `/print` first-load JS | 437 kB gzipped (budget 445) | 475 kB (budget 480) | **+38 kB, +8.7%** |
| Book size ceiling (account) | 1 MiB: ~450 website / ~860 Paprika recipes, every save failed past it | 3 MiB, capped at 80%: ~1,100 website / ~2,000 Paprika | Real; the device copy is now the limit (B2) |
| Next.js | 14.2.29, 26 advisories with no 14.x fix | 15.5.29, React 19.2; 6 audit findings, none reachable | Real |
| Save failure visibility | none reported | `project_save_failed` by reason, size warnings, uncaught errors | Real |

**Performance** (lab, 175-recipe book, `docs/perf-audit-2026-12/README.md`; the architecture
alone was measured neutral in `docs/architecture-report-2026-12.md`):

| Measure | Before | After |
|---|---|---|
| Reopen a 175-recipe book until laid out | 2.85-3.3 s | 0.45 s |
| Elements after scrolling the rail | 48,760 | 10,500 |
| JS heap after scrolling the rail | 33 MB | 15 MB |
| New theme, 175 recipes | 5.8-7.4 s (10-12 s of long tasks) | 2.4-3.0 s (0.1 s) |
| New theme, 175 recipes, 4x CPU | 28.8-30.5 s | 10.4-10.8 s |
| Photo cookbook, first visit, photo bytes | 135 MB (emulator; ~89 MB with real caching) | 0.1 MB |
| Architecture vs production, any timing, 12 to 400 recipes | | No difference; heap +1-3% |

**Production signals**, last 7 days against the 7 before (read-only PostHog, 2026-12-09):

| Signal | Before | After |
|---|---|---|
| Card downloads failed | 8 of 48 (one person) | 0 of 60 |
| Errors caught by a crash screen | 4 | 1 |
| Account saves failed | not reported | 19: 18 `too_large` from one 681-recipe book (all before A-5 shipped), 1 conflict |
| Since R1 + R2 (about 3 hours, low evening traffic) | | 17 prints, 0 save failures, 0 crashes, 0 identity anomalies |

The numbers are small and the post-release window is hours, not days. They show nothing is
visibly broken. They don't show the architecture releases are safe.

---

## 3. What customers should notice

**Will notice:**
- Big books reopen in about half a second instead of three, and theme changes on big books take
  roughly a third of the time. Phones use far less memory and data on photo cookbooks.
- Books past about 450 website recipes now save. The 681-recipe customer was failing every save
  on 2026-12-09 morning and hasn't failed since.
- Card downloads match the preview (per-part text sizes, photo crops). Card-download failures went
  from 5% (one customer's repeated failures) to zero this week.
- Tracking-parameter links no longer cost a free import.
- Home, End and the Page keys edit text instead of scrolling the deck; Garden's long notes no longer
  clip.
- A conflict ("Newer version found") no longer loses the edit if the cook reloads.
- A book too big to add to says so before importing, rather than failing later.

**Won't notice:** the architecture (by design), the identity shadow, the ratchets, or the render
context, except as fewer drift bugs between preview and export over time.

**Still feel:** iPhone Safari's first print after launch can print page 1 blank, and Letter cards
on iPhone spill a second sheet (both open). A new Pro subscriber can be refused a card download
for a short while (B5).

---

## 4. Reliability: protection against critical failures

| Failure | Protection now | Tested | Assessment |
|---|---|---|---|
| Edit lost on reload, tab close or `pagehide` | Session copy, device backup, flush on hide, base-revision rewrite on reopen | `lib/printPageSave.test.tsx` (576-697) | Good; unchanged by the architecture |
| Lost save reply or timeout | Own-save stamps turn it into "saved"; retried once | `printProjectOwnWrites.test.ts`, `printSaveWrite.test.ts` | Good |
| Two tabs or devices | Revision check refuses; prompt; refused edits now survive reload | `e2e/conflict-reload.spec.ts`, `printPageSave.test.tsx` 1109-1150 | Good. The prompt is a `window.confirm` whose OK discards the edit (`saveActions.ts:283-292`) |
| Offline | "Offline, changes pending" (`components/AccountControl.tsx:79`), retry on reconnect | `printPageSave.test.tsx` 493 | Good for a real offline event. A Firestore "unavailable" error shows "error" and isn't retried automatically |
| Book too big | Capacity guard at 80% of 3 MiB; split documents | `bigBookSave.test.ts`, `printProjectContentParts.test.ts` | Good for the account copy; weak for the device copy (B2) |
| Older tab meets a split book | Refuses to open; its saves conflict | Traced against `5158bc15` code | Safe. An "overwrite" from an old tab orphans parts (storage only) |
| **Wrong book overwritten** | Revision check; generation guard per save | Not tested for book switching | **Gap (B1)**. The A-1 model would only report it |
| Book crosses accounts | Account reset ordered first | `printPageSave.test.tsx` 732 | Good, but rests on hook order enforced by comments and this one test |
| Mobile sign-in redirect | Save, cookbook purchase and Pro checkout resume (`lib/book/followUps.ts`) | `saveIntent.test.ts`, `printPageSave.test.tsx` 714 | Good. `work-survives.spec` runs on Chromium only, never in the iPhone project |
| Purchase access, server | Mirror-only, one rule, 503 rather than "no" when Firestore is unreadable | `cardExport.test.ts`, `cookbookAccess.test.ts` | Good, except webhook lag on Pro (B5). `activeEntitlements`, the server's only ownership source, has no test |
| Purchase access, browser | RevenueCat live, mirror fallback with a deadline | `proAccessFallback.test.ts` | Good |
| Cookbook bought, then export | Waits up to 2 min for the unlock, retries | `useCookbookPurchase.test.tsx` | Good on the same device; a second device gets misleading "different email" copy |
| Data deleted by our own code | Duplicate sweep on /projects | Its test asserts the risky case | **Gap (B4)** |
| Unrecoverable data loss | Hard deletes, no trash; shared backend | n/a | **Not documented anywhere (B3)** |

---

## 5. Regressions, new complexity and new failure points

**Confirmed**
- **`/print` JavaScript grew 38 kB (+8.7%) in three days, and the budget moved four times**
  (445, 450, 465, 480). Each raise is written down with a reason, which is better than drift. But
  the ratchet stopped acting as one: every release raised it. No timing cost was measured.
- **More code and a second layer of prop drilling.** The page spreads about 105 values into
  `DeckPane`, which hands 95 to `PrintDeck`, and 56 into `RailPane`. The panes aren't budgeted.
  `useAddFlow` takes 25 parameters, `usePrintActions` 20, `useOpenProject` 14. Page lines over 200
  characters went from 1 to 30 (longest 1,858). These one-line wiring calls are hard to review and
  flatter the line budget.
- **Effect order is now load-bearing and only comments enforce it.** `StoreLifecycles` must
  render first (`app/print/state/stores.tsx`), and 12 hooks are pinned "where the page's effects
  used to run". `printPageSave.test.tsx` would catch a reordering in the save and account paths.
  Only e2e covers import landing, sign-in follow-ups and print listeners.
- **The A-1 shadow can't serve as the gate it's meant to be.** Switching books on `/print`
  attaches B while attached to A, with nothing detaching first, so ordinary use reports
  `switched_document`. Anomalies are also deduplicated once per page load
  (`bookSession.ts:44-50`), so a harmless report hides a harmful one later in the same visit.
  `saveTarget` (`lib/book/identity.ts:119`) has no production caller. A quiet shadow week
  therefore proves less than the release plan assumes.
- **Split-book writes went live the same day as their reader** (PR 496), skipping the planned
  week for old tabs to age out. Traced against the pre-release code: an old tab refuses to open a
  split book and its saves conflict, so this is safe from corruption. The cost is orphaned parts
  if an old tab chooses "overwrite" (storage only). CookPilot's sweep fix is committed
  (`16877d8`) and was deployed first: `recipePrinterStorageSweep` deployed 2026-12-09 12:23 ET,
  before split writes went live at 13:12 (verified afterwards).

**Not regressions:** no timing measure got worse; DOM and interaction latency match production;
the save transaction, print rule and inline editing are unchanged.

---

## 6. Architecture quality: separated, or moved?

**Genuinely separated (confirmed):**
- `lib/access`: one rule used by the print page, `/api/card-export` and `/api/cookbook-pdf`, with
  a parity test across the whole matrix. Studio's gates are one plan row here.
- `lib/render/context.ts`: one render context for `/print` and `/export`. It removed two live
  drifts and found a paywall gap (`35b4081e`).
- `lib/book/landing.ts`, `followUps.ts`, `deletion.ts`, `sort.ts`, `settings.ts`: real rules,
  characterization-tested against the code they replaced. These are where the recurring import
  and swap bugs came from.
- `lib/book/identity.ts`: a real, tested state machine, but it decides nothing yet.
- Guardrails: nothing imports the page, features don't import each other, and domain modules stay
  free of React.

**Moved, not separated (confirmed):**
- **Save status** has a store but 16 writes across 5 files, including `lib/printSaveWrite.ts`. The
  store hands out the raw setter and 10 mutable refs.
- **Identity** has three live copies (state, refs, shadow) plus `meta.projectId`;
  `printSaveWrite.ts:214-215` writes past the store's named calls.
- **Book settings**: every raw setter is exported; `setCardSize` is called from 7 files.
- **Dialogs**: about 20 booleans in `uiState.ts`; the sign-in dialog's open flag and reason are
  set separately from 4 files.
- **Refs**: 127 `.current =` writes before, 118 after.
- **Auth and access aren't stores**, so `cookbookMode`, `cookPilotUser`, `proLocked` and
  `openProUpgradeDialog` are threaded through 4 to 5 hooks each.
- **Re-renders**: unchanged. The page still reads every store, so the per-store contexts buy
  reasoning, not runtime.
- **Testing**: the architecture doc's testing rule (stores driven without React, features rendered
  with stores) is mostly unmet. One test file lives in `app/print`.

**Net:** the business rules are in a far better place than before. The UI wiring is about as
coupled as before, spread more widely, with more ceremony. That's acceptable as an end state if
no more effort goes into moving it around. The remaining coupling should only be paid down where
a bug or Studio has to touch it anyway (section 7).

---

## 7. Blind spots: what the audits missed or under-weighted

Ranked by customer impact x likelihood.

| # | Finding | Status | Impact | Likelihood | Effort |
|---|---|---|---|---|---|
| B1 | **A slow save of book A can overwrite A with book B.** Opening another project on `/print` is a client navigation that doesn't bump the save generation (`printSaveWrite.ts:123-127`; `openProject.ts` attaches B without cancelling). A's save lands, re-points the saved id, revision and meta at A while the deck holds B, and the next autosave writes B's recipes into A. Predates the initiative | Confirmed by trace, not reproduced, untested | High | Low (needs a slow save, often photo uploads, then a switch) | Small: test first, then drop a landing save whose id isn't the attached one |
| B2 | **A failed session write can bring back a stale copy and save it over newer work.** `lib/queue.ts:180-186` and `lib/project.ts:540-545` ignore a failed `sessionStore.set`. The device backup then stores the stale value while the small working-base record keeps advancing, so on reload `newerLocalCopy` treats the stale copy as recovered edits and autosaves it. A-5 allows books of about 2.4 MiB slimmed, roughly 3-4 M characters unslimmed, which meets the ~5 MB origin quota shared with the shelf | Confirmed path, untested | High | Low now; rises with big books | Small: a failed session write marks the copy unreliable and stops the base advancing |
| B3 | **No Firestore backup or point-in-time recovery is documented.** Deletes are hard, the backend is shared with CookPilot, rules deploy from a laptop, and one sweep deletes automatically | Not in any doc; may be on in the console | High | Low | About an hour to check, then enable PITR and a daily backup |
| B4 | **The duplicate sweep can delete a real pre-August book.** `lib/duplicateProjects.ts` deletes a project made before 2026-08-15 when a newer one holds 90% of its recipes, even if the newer one is a deliberate new book. Its own test asserts this. Only recipes are kept (best effort); chapters, covers and dedication go | Confirmed. Zero `duplicate_projects_cleaned` events in 120 days | High per case | Very low | An hour: retire the module (its population is cleaned) |
| B5 | **A new Pro subscriber can be refused a card download.** The browser unlocks on RevenueCat's answer; the server waits for the webhook mirror. A download in that window gets "needs Pro" with no retry (`useExportActions.tsx`). Cookbooks already wait and retry | Confirmed | Medium (a paying customer at the moment of purchase) | Low-medium | Half a day |
| B6 | **Session replay records recipe text and the account email; the privacy page says it doesn't.** Only inputs are masked (`lib/analytics.ts:1112`); the deck is contenteditable and the email is page text (`app/privacy/page.tsx:237-249`). Listed as a "copy task" in the roadmap and still open | Confirmed | Medium (trust, legal) | High while replay is on | 1-2 hours |
| B7 | **iPhone print bugs are under-weighted.** First print after launch can print page 1 blank, and Letter cards spill a sheet. Most cooks print once per visit, and `print_attempt` can't see a blank page. 34 of about 820 presses in 30 days ended at the time cap (22 in Safari) | Confirmed open; size unknown | Medium-high | Unknown | Physical-device confirmation, then a recording and fix |
| B8 | **No alerting on browser-side critical events.** A `permission` save failure is "urgent" in the monitoring doc, but only a manual report reads it. The report omits `cookbook_export_failed`, `recipe_import_failed` and how prints end. Vercel routes log nothing server-side | Confirmed | Medium | n/a | 1-2 hours of PostHog alerts |
| B9 | **The free-import allowance isn't enforced on the server.** `/api/parse` has no meter check, and the meter fails open; a direct POST gets unlimited imports at ScraperAPI cost (rate-limited per instance, 30 per 10 min) | Confirmed | Low-medium (cost) | Low | 1-2 days across both repos; defer to a cost trigger |
| B10 | **One cookbook unlock renders any content under that project id.** `/api/cookbook-pdf` checks the id, then renders the request body | Confirmed | Low (revenue) | Low | Product decision first |
| B11 | **Account deletion has no runbook; failed-import photos are kept forever**, while the privacy page promises "until reviewed and resolved" | Confirmed | Medium (compliance) | Low | Half a day for a runbook and a Storage lifecycle rule |
| B12 | **Signed-out uploads to Storage** (`debug/failed-imports/**` accepts any type up to 12 MB, no sign-in, no cleanup); `/api/gift-card` has no origin check or sign-in; rate limits are per instance; the origin check passes requests with no Origin header | Confirmed rules; abuse theoretical | Low-medium | Low | About an hour for gift-card and Storage; the shared limiter waits on a trigger |

**Assumptions that turned out wrong (good news):** the "Offline, changes pending" indicator exists;
interrupted imports become retryable failures; every route has an error boundary that reports;
the Vitest teardown flake is gone (`ovenTemp` is a static import now); e2e is now a required check
(the memory note saying otherwise is stale).

**Operational, outside the code:**
- `docs/engineering-roadmap.md` contradicts itself. A-7 still says "not shipped"; the security
  register lists S7 and both advisory rows twice; release statuses lag production; the A-7 report
  is pasted into the middle of the "/print as it shrinks" table.
- The main checkout is 175 commits ahead and 394 behind production. `npm run unshipped` finds 5
  genuinely unshipped commits (partner terms and payouts) and an uncommitted `lib/analytics.ts`.
- 46 worktrees and 258 branches.
- A production Firebase admin key for the shared backend sits as a plain file in `~/Documents`.

---

## 8. Remaining work: what to finish, what to defer, what to drop

**Do next, before Studio work starts (about 3 to 4 days in total)**

| Item | Why | Effort |
|---|---|---|
| B3 Check PITR and backups in the Firebase console; enable them if off | Everything else assumes data can be recovered | 1 hour |
| B1 Switch-mid-save overwrite: failing test, then fix | Only path found that writes one book over another | 0.5-1 day |
| B2 Failed session write: failing test, then fix | Large books are now allowed to reach the quota | 0.5-1 day |
| B4 Retire the duplicate sweep | Removes an automatic hard delete that no longer has work to do | 1 hour |
| B5 Retry a Pro card download straight after purchase | Paying customers at the worst moment | 0.5 day |
| A-1 shadow signal: detach on switch, report per transition rather than once per load | Otherwise the A-1 switch gate (~2026-12-16) proves little | 0.5 day |
| B6 Mask the deck and account details in replay, or correct the privacy page | Policy says otherwise today | 1-2 hours |
| B8 PostHog alerts: `permission` and `too_large` save failures, `cookbook_export_failed`, card-download failure rate | Turns the monitoring doc's "urgent" into an alert | 1-2 hours |
| Watch the next 7 days of `scripts/reliability-report.mjs` | The only test of the combined 12-09 releases | Daily, 5 minutes |
| Clean up the roadmap: remove duplicates, mark shipped work, point to this report | It's the one roadmap and it misleads today | 1 hour |

B1 and B2 are fixes under CLAUDE.md's rule: one failing test each, then the fix.

**Worth doing, scheduled with the work that touches them**

| Item | When |
|---|---|
| Auth and access as stores; replace raw setters on save status, settings and the sign-in dialog with intent actions | Inside Studio, which has to change exactly these parameters |
| Derive `MIRRORED_ENTITLEMENT_IDS` (`lib/recipePrinterUserProfile.ts:29`) and CookPilot's list from `PLAN_ENTITLEMENTS` | First Studio commit; otherwise a Studio subscriber gets nothing from the mirror fallback |
| A test for `activeEntitlements` (the server's only ownership source) | First Studio commit |
| Budget `DeckPane` and `RailPane` in the architecture check | The next change to either |
| A-1 switch, then delete the refs | After the fixed shadow has a quiet week |
| A-6 legacy data count | When Amelia runs it (her key) |
| iPhone first-print blank; Letter spill on iPhone | After the physical-device check; each with a recording |
| S7 headers; gift-card origin check and limit; Storage upload rules | One small security PR |
| Account deletion runbook; Storage lifecycle for failed imports | Before the next privacy page change |

**Defer, with the trigger that brings each back**

| Item | Trigger |
|---|---|
| IndexedDB device backup | `working_draft_backup_failed` from 3+ people a week, or B2's fix shows quota failures in practice |
| Shared rate limiter; server-side import meter | ScraperAPI or Vercel cost anomaly |
| Cookbook content bound to its unlock | A product decision that a bought book is fixed |
| Photo storage backfill | Amelia's go-ahead; benefit is modest (repeat visits already revalidate in ~141 B) |
| A-10 theme re-measure; DOM growth at 400 recipes | Books over ~300 recipes becoming common |
| `print.css` split, `heic2any` removal, `lib/parser.ts` rename | The next bug in that file or area |

**Drop**
- Further extraction from `app/print/page.tsx`, or moving prop lists into contexts for their own sake.
- Shrinking the bundle back under an older budget for its own sake.
- Stabilizing the settings panel's callbacks (measured: no latency cost).

---

## 9. Readiness for future work, including Studio

- **Gates are ready.** If Studio re-bundles existing capabilities, it's one row in `PLANS` and a
  `PlanId` case (`lib/access/plans.ts:55,64`); the server routes need no change. A new capability
  (custom layouts) adds a `Capability`, its gate and server enforcement, all in one place.
- **Billing and the UI are Pro-shaped.** References a new tier would have to touch outside the
  plan model: `ProLock*` (54 in 14 files), `ProBillingCycle` (49 in 14), `openProUpgradeDialog`
  (46 in 11), `computeProLocks` (17 in 12), `hasProEntitlement` (14 in 7), plus offering ids,
  the purchase hook, analytics product types, gift products, discount rules, the mirrored list
  and CookPilot's copy of it. Estimate: about half a day for the gate layer, 3 to 5 days for
  purchase, dialog, mirror, CookPilot and analytics.
- **Custom layouts have the right seam** (`lib/render/context.ts`), but anything the deck needs
  beyond the theme still flows page → `DeckPane` → `PrintDeck`. Read stores inside the deck
  instead of adding props.
- **Overall:** RecipePrinter is in a stronger position than before for features that are rules
  (pricing, access, rendering, import landing). It's in about the same position for features that
  are UI wiring. The cheapest way to improve that is to make auth and access stores as part of
  Studio, not as a separate initiative.

---

## 10. Permanent baseline

Compare future audits against these numbers (production `b9ff2e75`, 2026-12-09).

| Measure | Value | How to re-measure |
|---|---|---|
| `app/print/page.tsx` | 1,665 lines; 7 useState / 15 useEffect / 12 useRef | `node scripts/print-architecture-check.mjs` |
| `app/print` total | 14,039 lines, 85 files, 351 hooks, 39 `exhaustive-deps` suppressions | `git ls-files app/print`, grep |
| Prop surfaces | PrintDeck 95, PageRail 64, PrintConfigPanel 50, DeckPane ~105 and RailPane ~56 (unbudgeted) | architecture check; read the panes |
| Tests | 240 unit files / 1,933 tests; 56 e2e specs | `npm run verify`; `ls e2e/*.spec.ts` |
| `/print` first-load JS | 475 kB gzipped (budget 480) | `npm run audit:bundle` after `next build` |
| Book ceiling | 3 MiB account content, capacity at 80% | `lib/projectContentParts.ts`, `lib/projectCapacity.ts` |
| 175-recipe book, lab | reopen 0.45 s; new theme 2.4-3.0 s (1x), 10.4-10.8 s (4x); 10,500 elements after rail scroll | `docs/perf-audit-2026-12/` probes |
| 12 to 400 recipes, lab | `docs/architecture-report-2026-12.md` tables | `e2e/perf.spec.ts` with `E2E_PERF=1` |
| Production, 7 days to 2026-12-09 | 227 prints; 60 card downloads, 0 failed; 19 save failures (18 one big book, pre-A-5); 1 crash screen; 0 backup failures | `node scripts/reliability-report.mjs` |
| Print endings, 30 days | ~820 presses; 34 ended at the time cap; 20 threw (Google app and unknown) | HogQL on `print_attempt` `endedBy`, `browser_app` |

## Limitations of this review

- No phone or Simulator presses, and no live performance runs. Performance figures are the
  recorded lab measurements, read and cross-checked, not reproduced.
- Production telemetry after R1 + R2 covers about three hours of evening traffic.
- Firestore PITR and backups and App Check enforcement on Storage weren't checked in the cloud
  consoles at review time (both since settled: B3 done 2026-12-10; staging App Check enforced).
- B1 and B2 are traced in code and not reproduced. Each fix starts with a test that has to fail
  first, which is also the reproduction.
