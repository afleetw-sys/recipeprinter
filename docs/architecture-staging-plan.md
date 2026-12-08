# The architecture on staging: what goes up, what it waits on, what to check

Written 2026-12-08 for Initiative 1 (docs/engineering-roadmap.md, "Now"). This file covers getting
`claude/p1-access` onto staging for comprehensive testing, and for Amelia's own performance and
reliability audit of it. The release order, and why, is in the roadmap ("Integration and release
order"). Environments themselves are docs/environments.md on `claude/environments`.

**Status, 2026-12-08:** on staging. Amelia asked for it there while the final performance runs
finish. `claude/staging-architecture` (staging's own branch with `claude/p1-access` merged in) was
pushed to `staging`, so staging.recipeprinter.com runs the architecture with staging's backend. The
first build failed on Vercel only (a destructured optional parameter in three pane prop types, which
this machine's type check accepts); fixed in `a58fb448`, and `f508f4f9` built. The baseline run
means pointing `staging` back at its own commit (`13c2586a`) for that run.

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

| # | Blocker | Whose | Why it blocks |
|---|---|---|---|
| 1 | E-1 steps 2 to 4: staging secrets, the RevenueCat staging project, Vercel Preview variables, domain and protection | Amelia | Until previews point at staging, a pushed branch's preview runs against **production** Firebase and billing |
| 2 | E-1 merged | Amelia's go-ahead | The environment guard has to be live in the build, so a preview can't pair with production's backend |
| 3 | Staging seed: test accounts; books at 12, 175 and 400 recipes; legacy-shaped documents (inline v1, `stashedCookbook`, an old `users/{uid}` profile) | Me, once staging is up | The capacity guard, A-5, A-6 and the multi-device checks need real documents of those shapes |
| 4 | Pushing `claude/p1-access` (and, for its own run, A-7) | Amelia's say-so | A push creates a Vercel Preview: on staging once 1 and 2 are done, but still an outward-facing deploy |
| 5 | Optional: a stable URL for the audit | Amelia's choice | Either the branch's preview URL (protected), or point the `staging` branch (`staging.recipeprinter.com`) at `claude/p1-access` for the length of the audit |

Nothing else blocks. CookPilot's storage sweep fix (A-5 step 2) is needed only before split writes go
on, which is not part of this run.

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
| `STUDIO_LIVE` | branch `claude/studio` only | Not on this branch | | Paused |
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

- Compare the architecture run with the baseline run, same seed, same device, alternating. The
  method that has worked here is in the roadmap's "How to re-measure", and `e2e/perf.spec.ts`
  measures the active page (fixed 2026-12-07).
- Earlier local comparisons: "Performance: production vs the refactor" and "Performance after A-3's
  providers" in the roadmap. No customer-visible change was found either time.
- One finding to look at on purpose: the deck, rail and config panel still take 95, 64 and 50 props
  (roadmap, "The architecture audit of 2026-12-06, checked"). The page re-renders as often as
  before; the gain so far is ownership, not render counts.
