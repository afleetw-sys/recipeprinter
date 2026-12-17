# The architecture on staging: what goes up, what it waits on, what to check

Written 2026-12-08 for Initiative 1 (docs/engineering-roadmap.md, "Now"). This file covers getting
`claude/p1-access` onto staging for comprehensive testing, and for Amelia's own performance and
reliability audit of it. The release order, and why, is in the roadmap ("Integration and release
order"). Environments themselves are docs/environments.md on `claude/environments`.

**Status, 2026-12-08 (afternoon):** E-1 merged to production (PR 481), so every branch's Vercel
preview now runs against staging, and the guard refuses any build that would pair a preview with
production's backend. Each branch was refreshed onto production (`32c6394a`) and pushed. Each one
builds on staging, and nothing was merged:

| Branch | Commit | What it's for | Checked here |
|---|---|---|---|
| `staging` (staging.recipeprinter.com) | `5ec70b8b` | The architecture, at a stable URL for the audit (same tree as `claude/p1-access`) | Built on Vercel |
| `claude/p1-access` | `2bb0a8fd` | The architecture as built | verify (1,914 tests), e2e 116 passed |
| `claude/release-1` (PR 476) | `28f320ca` | Release 1 | PR checks all green: verify, rules, e2e, sweep, Vercel |
| `claude/next15-react19` | `9e71aa98` | A-7 alone, for the framework's own run | verify (1,867), e2e 114 passed |
| `claude/neighbour-ingredient-focus` | `ebebdc90` | The editor-key fix | verify, its e2e spec |

Never mixed: each run is its own branch's preview against the same seed. The baseline run is
production's own preview, or `staging` pointed back at `13c2586a` for that run.

## What goes to staging

**The architecture branch as built:** `claude/p1-access`, on Next 14 and React 18 like production,
with production (`5158bc15`) merged in. It holds:
- P-1: the plan model and one access rule (`lib/access`), the server routes that check purchases,
  and the `Access` store.
- The book capacity guard.
- A-1's identity model, in shadow.
- A-4's render context.
- The `Output` store.
- A-3: every book, output and UI store in `PrintStoresProvider`, with features reading them; the
  page is 1,669 lines.
- A-5's reader for split books. Its writer is off.
- A-6's audit and migration scripts. They are never run by the app.

Not in it: A-7 (Next 15), the editor-key fix, and Studio. Each of those is tested on its own.

**Never mixed on staging.** Each run compares against one baseline:

| Run | What is deployed | Compared with | A difference means |
|---|---|---|---|
| Baseline | Production's commit | (itself) | |
| Architecture | `claude/p1-access` | Baseline, same seed | The architecture |
| A-7 | `claude/next15-react19` | Baseline, same seed | The framework |
| Combined | Production after A-7 ships, merged into the architecture branch | A-7 in production | The architecture on Next 15 |

The combined run waits until A-7 is in production. A trial of it ran locally on 2026-12-08 (below).

## What it waits on (blockers)

| # | Blocker | Whose | State |
|---|---|---|---|
| 1 | E-1: staging secrets, RevenueCat staging, Vercel Preview variables, domain, protection | Amelia | **Done** (staging tested by Amelia 2026-12-08) |
| 2 | E-1 merged | Amelia | **Done** (PR 481) |
| 3 | Staging seed | Me, plus one answer from Amelia | **Built** (`npm run seed:staging`, b8c326c5): 12, 175 and 400-recipe cookbooks, one at 98% of the capacity guard (2,024 recipes since split books went on, stored as 4 `content/part-N` documents like a real save), an inline document from before the content split, a card job with a stashed cookbook. Checked once against the emulator: every book opened from Projects. It creates no accounts. **Seeded 2026-12-14** into the parser-release account (`OR1hsmgDIdTRW7uN5PenSVCHaVG3`, row 41 of the roadmap); the run reads every book back and all six were whole. The old `users/{uid}` profile for A-6 is not seeded, because its entitlement fields would change what that account may print. That waits for A-6's rehearsal, on a separate account |
| 4 | Pushing the branches | Amelia | **Done** for staging previews (above). Merging stays Amelia's call, release by release |
| 5 | A stable URL for the audit | Amelia | **Done**: staging.recipeprinter.com is the architecture |

## Feature flags and switches on this branch

| Switch | Where | On this branch | Staging run | Production |
|---|---|---|---|---|
| `SPLIT_CONTENT_WRITES` | `lib/projectContentParts.ts` (constant) | **Off** | Off. A-5 step 4's rehearsal is a separate build with it on, against the seeded 400-recipe book and one built past 750 KB | Off until A-5 steps 1 to 3 are done, then Amelia's go-ahead |
| A-5 reader | always on | On | On: every existing book must open and save unchanged | Ships with release 1's slot (reader first) |
| A-1 identity model | always on, **shadow only**: reports `book_identity_anomaly`, decides nothing | On | Check that it reports nothing across two browsers on one account. Staging's PostHog is off, so read it in the browser console or with a staging analytics key | The quiet week before release 5 |
| Capacity guard | always on; limit from `contentLimitBytes()` (1 MiB while split writes are off) | On | Seeded 175 and 400-recipe books | Ships in release 1 |
| `migrate:legacy-data --apply` | script | Refuses production | Allowed against `recipeprinter-staging` (`RP_AUDIT_PROJECT`) for the rehearsal | Needs environments' `productionWriteGate.mjs` and Amelia's go-ahead |
| `IMPORT_ALLOWANCE_LIVE`, `IMPORT_METER_DEPLOYED`, `COVER_WRAP_ENABLED` | `lib/` constants | On | On (production's state) | Unchanged |
| `PAGE_SETTINGS_TAB_ENABLED` | constant | Off | Off | Unchanged |
| Studio | always on (permanent since 2026-12-12; no flag) | On | On | Unchanged |
| App environment | `NEXT_PUBLIC_APP_ENV` from `VERCEL_ENV` (E-1) | Arrives with E-1 | `preview` = staging | `production` |

## Already checked locally (2026-12-08)

| Check | Architecture branch | Combined trial (architecture + A-7 + editor fix) |
|---|---|---|
| `npm run verify` (types, lint, 1,905 unit tests, design-system audit, print architecture ratchet) | Green | Types, unit tests and lint green |
| e2e, Chromium, production build | 116 passed, 6 skipped (the usual) | 117 passed, 6 skipped (the extra one is the editor fix's spec) |
| Print presses (Simulator and emulator) | Pressed when the `Output` store and the Print button moved (roadmap, release 3) | A-7 pressed on its own branch |

## What staging must check

Grouped by what the architecture changed. Each line is something no local test reaches: real
Firestore, real sandbox billing, real phones, real redirects, or two devices.

**Money and access (P-1, release 1).** Sandbox purchases of each product: Pro monthly and annual, a
cookbook, a single theme, a gift credit, a partner account. After each: Print and card downloads
work. Without the purchase, `/api/card-export` and `/api/cookbook-pdf` refuse. The RevenueCat
webhook reaches the entitlement mirror, and the access fallback reads it when RevenueCat is slow.

**Which book is this (A-1 shadow, autosave, conflicts).** One account in two browsers, editing the
same book: saves, the conflict choice both ways, reopening from Projects after the tab closed.
`book_identity_anomaly` stays silent throughout.

**Opening, saving, capacity (A-5 reader, capacity guard).** Every seeded book opens and saves exactly
as on the baseline, inline v1 included. The 175-recipe book saves. Adding recipes to the 400-recipe
book stops with the capacity message before the save would fail.

**Rendering (A-4).** The seeded books exported on both runs (interior PDF, cover wrap, card
downloads) match page for page.

**Print (`Output` store, A-3).** `/print` from the hosted URL on a real iPhone (via `/print-check`),
the Simulator, the emulator, and Mac Safari (the Firestore pause before print).

**The stores (A-3).** Import landing and Swap recipe, with the stub-free real parser. Use one import
only, since staging's parse calls are capped. Sign-in follow-ups on a phone with the real redirect: save,
Pro checkout and cookbook purchase pressed signed out. Cookbook purchase, then Add more. Undo and redo
across settings and content.

**Legacy data (A-6).** `npm run audit:legacy-data` and `npm run migrate:legacy-data` (dry run, then
`--apply`) against the staging seed. After `--apply`, every migrated book opens unchanged, and an
open tab on one keeps saving without a conflict.

## What staging can't tell

Real traffic. The A-1 shadow's quiet week, each release's 24-hour `scripts/reliability-report.mjs`,
and A-6's real counts (read only, Amelia's key) all need production. Staging's numbers come from one
person on test data, so performance there is a comparison against the baseline on the same staging,
not a prediction of production.

## For Amelia's performance and reliability audit

- The baseline is [architecture-report-2026-12.md](architecture-report-2026-12.md), with every raw run
  in [perf-baseline-2026-12/](perf-baseline-2026-12/README.md). That folder's README maps fields to the
  open questions: DOM growth, large-book loading, theme switching, the text-size measuring issue and
  bundle growth.
- Expected from the architecture against production: timings within the report's spreads, heap 1 to
  3% higher, `/print` 20 kB more JavaScript. Anything else is new.
- Real cookbooks with photos, phones and slow networks are outside the local baseline on purpose.
  They are the audit's own ground.
