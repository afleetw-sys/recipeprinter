# Architecture report, December 2026: production against the finished architecture

Written 2026-12-08 at the end of Initiative 1's build work (docs/engineering-roadmap.md, "Now"). It
compares production as it was before the refactor with the architecture branch as built, keeps
Next 15 / React 19 (A-7) separate, and is the baseline for Amelia's independent performance and
reliability audit on staging.

## The short version

- **Customers won't notice a speed difference, either way.** On books of 12, 60, 175 and 400
  recipes, at full speed and at 4x CPU throttle, time to usable, every interaction's latency and
  every "until idle" time measured the same as production. The differences that do clear the test
  are memory (+0.1 to 0.4 MB of JS heap, 1 to 3%), DOM size (34 fewer nodes) and about 2% more
  components rendered per change, which cost nothing measurable.
- **One regression is real: `/print` loads 20 kB more JavaScript** (440 to 460 kB gzipped, +4.5%).
  It is the cost of splitting one 9,500-line component into about 60 modules, not new behaviour.
  It shows up in no timing. The bundle budget was raised to 465 kB with the reason written down.
- **What the architecture bought is structure, not speed.** The page went from 9,542 lines, 98
  `useState`, 73 `useEffect` and 59 `useRef` to 1,669 lines, 8, 15 and 13. Book, output and UI state
  each have one owner in `app/print/state/`. Domain rules sit in `lib/` with characterization tests.
  That is what the work was for: fewer places for the bugs that kept coming back, and owners for
  Studio's features to be built in.
- **A-7 on its own is neutral to slightly better:** 1 to 4% less heap, no timing regressions, and
  `/print` 7 kB larger.
- **Re-renders:** the deck, rail and settings panel render exactly as often as in production. The
  remaining long prop lists cause no extra renders anyone can feel. They are kept under a ratchet
  rather than refactored (see "The deck, rail and panel props").

## What was compared

| Build | Commit | Framework | What it is |
|---|---|---|---|
| Production | `5158bc15` | Next 14.2.35, React 18.3.1 | The live site before any architecture release |
| Architecture | `claude/p1-access` at `a0e43f59` (rounds 1 to 3) and `a58fb448` (the 400-recipe runs; that commit only renames three type parameters) | Next 14.2.35, React 18.3.1 | P-1, capacity guard, A-1 shadow, A-4, Output, A-3 complete, A-5 reader, A-6 scripts |
| A-7 | `claude/next15-react19` at `c90ed320` | Next 15.5, React 19 | Production's code on the new framework, nothing else |

All three ran from the same lockfile family, each in its own checkout with its own installed
`node_modules`.

## Method

**Harness.** `e2e/perf.spec.ts` (opt-in, `E2E_PERF=1`) on a production build (`CI=1`, port 3210),
Firebase emulators, the stub parser. Nothing is imported, billed or sent to PostHog. Each page opens
a synthetic cookbook from session storage (8 chapters, recipes with ingredients, steps and servings,
no photos), waits until it is usable, then runs, in order:

| Scenario | What it does | Why it's there |
|---|---|---|
| Load | Navigate; "usable" = the active deck page and the first rail item are on screen; then until idle | The first thing every customer waits for |
| Memory after load | Forced GC, then JS heap and DOM nodes | Baseline size of an open book |
| Theme switch x6 | Six themes from the picker | The slowest everyday interaction (style recalculation) |
| Text size x4 | The Customize slider two steps up and back | Customization that re-measures every page |
| Rail navigation x8 | Eight rail jumps spread through the book | Editing and navigation across a large book |
| Typing 40 characters | Into an ingredient on the active page | Editing latency |
| Memory after all | Forced GC after everything | DOM growth while browsing |
| Storage after load | Bytes in session and local storage (400 recipes only) | The device-backup limit large books meet |

**Measures.** Event Timing (the browser's own interaction latency, the measure behind INP): worst and
median interaction. React commits and components rendered (a React DevTools hook stub), plus
re-renders of the deck, rail and settings panel, each split into "nothing changed", "only callbacks
changed" and which props changed. Long tasks. Chrome's script, style and layout time. Heap after GC,
DOM nodes, storage writes.

**Conditions.** CPU 1x (this Mac) and 4x throttle (CDP; roughly a mid-range phone or an older laptop).
Books of 12, 60 and 175 recipes (small, medium, large) and a 400-recipe stress book. Every page is a
fresh browser context.

**Repetitions, and why these.** The verdict is non-overlapping ranges: a build is "better" or "worse"
only if every run of it beat every run of the other. That is a Mann-Whitney U of 0.
- With 6 runs each, the chance of that happening by luck is 2/924, about 0.2%. Across this report's
  576 comparisons at 12 to 175 recipes, about one false verdict is expected.
- With 4 each it is 2/70, about 3%. 4 is the fewest at which the test can give a verdict at all
  (3 against 3 gives 10% at best).

So 12 to 175 recipes ran 6 pages per build per condition, as three rounds of two:
- round 1: production, architecture, A-7
- round 2: the reverse
- round 3: architecture, production, A-7

Changing the order each round spreads drift in the machine across builds. The 400-recipe book ran 4
per build per condition (two rounds, reversed), because each page takes minutes at 4x. The one 400
result that came out "worse" (load at 4x) got 4 more pages per build to settle it.

**What was left out, and why.**
- Chromium only, one machine: a timing difference between builds is the same JavaScript on the same
  engine, so a second engine adds cost but no attribution. Safari and Firefox are covered for print
  separately (cross-browser print checks).
- No photos in the books: photo loading is network and decode time that the architecture didn't
  touch, and it would add the largest variance there is.
- No separate "slow device" run beyond 4x CPU: 4x is where the earlier rounds already showed the
  page-to-page spread (10 to 20% at 4x) that limits what any slower setting could resolve.

**Contention.** This machine is shared with other sessions. Every 400-recipe page recorded the
1-minute load average before and after. One stray production run that overlapped a `next build`
(load 5.5 to 6.6 against 3 to 4 elsewhere) was set aside before analysis, which is why production
has 4 pages there like the others. The "other CPU" reading never registered anything, so the load
average is the contention record.

**Tools.** `node scripts/perf-report.mjs runs.jsonl <baseline> <candidate> [--fields ...]` prints
every comparison with each build's median, spread and the verdict.

## Results: production against the architecture (and A-7)

Median (run-to-run spread as (max-min)/median, n). "Same" means the ranges overlap: within
variation, whatever the medians say. Times in ms.

**12 recipes**

| Measure | Production 1x | Architecture 1x | A-7 1x | Production 4x | Architecture 4x | A-7 4x |
|---|---|---|---|---|---|---|
| Time to usable | 668 (±15%) | 669, same | 627, same | 2,436 (±17%) | 2,638, same | 2,198, same |
| Load to idle | 933 (±13%) | 942, same | 970, same | 3,091 (±16%) | 3,219, same | 2,829, same |
| Theme switch: worst interaction | 92 (±26%) | 92, same | 96, same | 292 (±49%) | 296, same | 272, same |
| Theme switch x6: to idle | 1,975 (±6%) | 2,009, same | 1,989, same | 4,042 (±14%) | 4,055, same | 3,859, same |
| Rail navigation: median interaction | 44 (±18%) | 48, same | 40, same | 152 (±16%) | 156, same | 148, same |
| Typing: worst keystroke | 40 (±0%) | 40, same | 36, same | 144 (±22%) | 156, same | 136, same |
| Heap after everything (MB) | 13.3 | 13.7, **+3% worse** | 13.4, same | 13.3 | 13.7, **+3% worse** | 13.2, -1% better |
| DOM nodes after everything | 11,431 | 11,397, -34 better | 11,453, +22 worse | 11,431 | 11,397, -34 better | 11,453, +22 worse |

**60 recipes**

| Measure | Production 1x | Architecture 1x | A-7 1x | Production 4x | Architecture 4x | A-7 4x |
|---|---|---|---|---|---|---|
| Time to usable | 1,336 (±9%) | 1,362, same | 1,370, same | 4,135 (±20%) | 4,172, same | 3,757, same |
| Load to idle | 1,584 (±7%) | 1,618, same | 1,633, same | 4,696 (±22%) | 4,796, same | 4,371, same |
| Theme switch: worst interaction | 92 (±17%) | 88, same | 92, same | 288 (±22%) | 280, same | 276, same |
| Theme switch x6: to idle | 2,663 (±9%) | 2,658, same | 2,473, **-7% better** | 8,535 (±6%) | 8,211, same | 8,415, same |
| Rail navigation: median interaction | 56 (±0%) | 56, same | 56, same | 212 (±23%) | 216, same | 216, same |
| Typing: worst keystroke | 64 (±38%) | 64, same | 56, same | 220 (±36%) | 224, same | 212, same |
| Heap after everything (MB) | 21.7 | 22.1, **+2% worse** | 21.2, -2% better | 21.8 | 22.2, **+2% worse** | 21.4, -2% better |
| DOM nodes after everything | 34,261 | 34,227, better | 34,283, worse | 34,261 | 34,227, better | 34,283, worse |

**175 recipes**

| Measure | Production 1x | Architecture 1x | A-7 1x | Production 4x | Architecture 4x | A-7 4x |
|---|---|---|---|---|---|---|
| Time to usable | 2,384 (±24%) | 2,407, same | 2,319, same | 7,690 (±15%) | 7,787, same | 7,277, same |
| Load to idle | 2,682 (±23%) | 2,703, same | 2,605, same | 8,361 (±14%) | 8,485, same | 7,982, same |
| Theme switch: worst interaction | 108 (±15%) | 112, same | 108, same | 328 (±37%) | 356, same | 348, same |
| Theme switch x6: to idle | 5,012 (±19%) | 4,735, same | 4,296, same | 19,134 (±19%) | 20,101, same | 18,663, same |
| Rail navigation: median interaction | 80 (±20%) | 80, same | 72, same | 276 (±12%) | 268, same | 248, same |
| Typing: worst keystroke | 80 (±40%) | 72, same | 64, same | 272 (±38%) | 268, same | 264, same |
| Heap after everything (MB) | 32.6 | 32.9, +1% worse | 32.0, same | 32.8 | 33.0, same | 32.0, -2% better |
| DOM nodes after everything | 63,544 | 63,510, better | 63,566, worse | 64,089 | 63,510, same | 64,027, same |

**Every comparison that cleared the test**, at 12 to 175 recipes (576 comparisons, n=6 each):

| Build against production | Better | Worse | What they are |
|---|---|---|---|
| Architecture | 11 | 44 | Better: DOM nodes (-34, every size). Worse: heap +1 to 3% (0.1 to 0.4 MB); components rendered +1 to 2% in rail navigation, typing and some theme switches (the extra provider and pane components); and the deck's render count, which is a counting artifact (below). **No timing measure in either list.** |
| A-7 | 9 | 11 | Better: heap -1 to 2%, theme switch to idle -7% at 60 recipes, style recalculation -18% in one text-size run. Worse: DOM nodes +22 to 24 (React 19's own markers). No timing measure worse. |

**A measurement artifact in the deck's render count.** The harness spots the deck by two of its props
(`singleRecipePrintView`, `previewMeasuring`). In the architecture `DeckPane` takes those same props
and hands them to `PrintDeck`, so it counts both and reports double (16 against 32 for rail
navigation, exactly). Counting `PrintDeck` alone, it renders as often as in production. The
harness now also requires `showCutLines`, which `DeckPane` reads from its store rather than taking,
so reruns count the deck alone.

**Text size "to idle" isn't a usable measure in these runs, in any build.** After a text-size step
down, Chrome hands out no idle period until it draws another frame, so the harness's idle wait ran
to its 4 s timeouts on a page that was about 1% busy: 37 s of wall time for 448 ms of work on a
12-recipe book. It isn't app behaviour, and it costs customers no CPU or battery (investigated
2026-12-08: the measuring passes after a step stop; one frame ends the wait). The harness now
requests a frame before each idle wait, which brings the 12-recipe steps to about 1.3 s with the
same work. The 400-recipe text-size times at 4x are real work; the 12, 60 and 175-recipe ones at
4x partly include the same stall. Text size "to idle" is left out of every verdict above.

## Results: the 400-recipe stress book

n=4 per build per condition (n=8 for the confirmed load row). At this n each comparison has about a
3% chance of a false verdict, and there are about 190, so about six chance verdicts are expected. Each
verdict below was checked against the raw runs.

| Measure | Production 1x | Architecture 1x | A-7 1x | Production 4x | Architecture 4x | A-7 4x |
|---|---|---|---|---|---|---|
| Time to usable | 4,246 (±12%) | 4,521, same | 4,007, same | 15,017 (±9%, n=8) | 15,246 (±4%, n=8), same | 14,554, same |
| Load to idle | 4,587 | 4,844, same | 4,351, same | 15,910 (n=8) | 16,168 (n=8), same | 15,462, same |
| Theme switch: worst interaction | 128 | 136, same | 136, same | 436 | 448, same | 472, same |
| Theme switch x6: to idle | 11,034 (±42%) | 6,166, see below | 6,344, see below | 51,579 | 49,679, same | 48,311, same |
| Rail navigation: median interaction | 96 | 128, same | 100, same | 308 | 308, same | 288, -6% better |
| Typing: worst keystroke | 92 | 92, same | 84, same | 316 | 320, same | 312, same |
| Heap after everything (MB) | 39.5 | 39.6, same | 38.1, -4% better | 39.8 | 40.1, same | 38.7, -3% better |
| DOM nodes after everything | 81,363 | 81,329 | 81,387 | 81,636 | 81,602 | 81,385 |
| Session / local storage after load | 1,258 / 1,253 KB | same | same | | | |

- **Load at 4x was "worse" by 3% in the first 4 pages** (14.8 s against 15.2 s). Four more pages per
  build, alternating, put both at about 15.2 s with overlapping ranges. Not a difference.
- **Theme switching at 400 recipes, full speed, halved in both the architecture and A-7** (607 to
  about 300 commits, 11 s to 6 s). That can't be the architecture, because A-7 is production's code
  and shows the same drop. At 4x all three builds do the same work (about 630 commits). How many
  commits a theme switch takes depends on timing (work batches differently when the main thread is
  free), and production's four pages ran under the highest load average of the set. Reported as
  unexplained, not claimed for either branch.

**Scalability limits, as measured at 400 recipes:**
- About 4.2 s to usable on this Mac and about 15 s at 4x.
- 81,000 DOM nodes and 40 MB of heap after browsing.
- A 6-theme sequence takes about 50 s to settle at 4x.
- The device backup holds about 1.25 MB in each of session and local storage. The capacity guard
  stops a book at about 80% of one Firestore document (1 MiB while split writes are off) before a
  save would fail.
- The next limits are the DOM (pages are kept once drawn) and style recalculation on theme changes.
  Neither moved, because the architecture didn't touch rendering. They are where a future
  performance initiative would start, if real customers' books get this large.

## Bundle sizes

First-load JavaScript, gzipped, as `npm run audit:bundle` measures it (every script the route and
the root layout load):

| Route | Production | Architecture | Change | A-7 |
|---|---|---|---|---|
| `/print` | 440 kB | 460 kB | **+20 kB, +4.5%** | 447 kB (+7 kB) |
| `/projects` | 262 kB | 265 kB | +3 kB | 270 kB |
| `/account` | 254 kB | 257 kB | +3 kB | 262 kB |

`/print`'s page chunk went from 135.0 to 151.6 kB gzipped. Its source maps show where:

| Where | Minified, production | Minified, architecture | Change |
|---|---|---|---|
| `app/print` (the page, now page + features + stores) | 109 kB | 163 kB | +54 kB |
| `lib/book` (new domain rules: landing, identity, deletion, settings, recipe edit, sort, follow-ups) | 0 | 4.6 kB | +4.6 kB |
| Components, other `lib`, packages | | | +1.2 kB |

The same logic grew by half when it left one function. Inside one component the minifier shortens
every local name to a letter. Once a value crosses a hook's return, a hook's arguments or a pane's
props, its name is an object key it can't touch, and each module gets its own wrapper. New behaviour
is under 5 kB of it.

**What it costs customers:** nothing the harness could see. Load timings match production at every
size, at full speed and at 4x, and parsing about 60 kB more minified code takes a few milliseconds.

**What was done:** the `/print` budget (A-8, which fails CI when exceeded) went from 445 to 465 kB.
The reason is written in `scripts/bundle-budget.mjs`, so the growth is a recorded decision, not
drift. Shrinking it means collapsing modules or prop lists back together, which is refactoring for a
number. **At the A-7 merge** the two add up (about 467 kB expected): re-measure there and decide again.

## The deck, rail and panel props (95, 64 and 50)

**What was measured** (175 recipes, full speed; production and architecture alike):
- The deck, rail and panel each have one caller and none is memoized. Most of their props are handed
  down by the page (deck 74 of 95, rail 45 of 64, panel 25 of 50), largely callbacks it rebuilds on
  every render. The rest come from stores, are inline, or are derived.
- The **rail** and **deck** re-render only when data they show changes (zero renders with nothing
  changed or only callbacks changed). Their prop count costs nothing in renders.
- The **settings panel** re-renders on every page render, and 94% of those renders change only
  callback identities (95 of 101 during six theme switches), because `themeBackgroundShown`,
  `resetThemeLook`, `setPartSize` and others are rebuilt each time. `React.memo` alone would do
  nothing. It would need every callback it takes made stable first.
- Theme switching's time is style recalculation, not React (roadmap, 2026-12-07). The panel's extra
  renders don't show up in any interaction latency.

**Conclusion: no change.** Stabilizing the panel's callbacks to save renders that cost nothing measurable is
the speculative optimization this work was told not to do. Meanwhile, the long prop lists are a
maintenance cost, not a performance one: a field added to a pane has to be threaded from the page.

**What protects Studio from it:**
- `scripts/print-architecture-check.mjs` now budgets props (95, 64, 50), so the lists can only shrink.
- The architecture doc's rule is that new features read the stores directly rather than taking props
  from the page.
- Studio's features (plans, intents, stores) get owners they read from, so they don't need to touch
  these lists.

**If a Studio feature ever needs one of these panes to stop re-rendering, the fix is known:** move the
callbacks it takes into the store that owns their state (as A-3 did for every store's functions),
then memoize.

## State ownership and complexity

| | Production | Architecture |
|---|---|---|
| `app/print/page.tsx` | 9,542 lines | 1,669 lines |
| `useState` / `useEffect` / `useRef` in the page | 98 / 73 / 59 | 8 / 15 / 13 |
| Files under `app/print/` | 10 | 81 |
| State modules (`app/print/state/`) | none: everything in the page | 19 plus the provider: print job, book settings, history, sort, pending delete, linked recipes, recipe choice, recipe edit, BookSession (identity and save state), opening, autosave, save actions, import landing, follow-ups, output (Print and cookbook export), access, account profile, UI state. The queue, project meta and toast already had owners in `lib/` and are provided from `stores.tsx` |
| Domain rules outside React (`lib/book`, `lib/access`, `lib/render`) | none | landing, identity, deletion, settings, document, sort, recipe edit, follow-ups; the plan model and one access rule; one render context. Each characterization-tested against the code it replaced |
| Who decides "may this person print or download this" | Separate checks in the page and in three server routes, which had drifted | One rule (`lib/access`), with a parity test, shared by browser and server |
| Who decides "which document is this" | Refs and fields across the page (`loadedProjectIdRef`, `appliedProjectIdRef`, `projectIdRef`, `meta.projectId`, `conflictProjectId`) and `currentProject`'s fallback chain | `lib/book/identity.ts`, in shadow (reports `book_identity_anomaly`, decides nothing until release 5); the refs go in release 5 |
| Guardrails | none | `print-architecture-check` (page lines, hooks, props, imports) in verify and CI; bundle budgets in CI |

What stays in the page on purpose: sign-in and what hangs off the user (profile, access, purchases),
undo (it waits on the page's loading and build state), the layout shell's own state, and the route
and hand-off effects.

## Bugs, reliability and scalability: what's live and what's waiting

**Live in production**

| What | Shipped |
|---|---|
| Reliability release N-1 to N-9: verify no longer fails on `tmp/`; Next 14.2.35 (two high DoS advisories); card downloads keep per-part text sizes and photo crops; tracking-parameter links no longer cost a free import; a book too big to save stops retrying and says so; card-download 502s report which of four causes; unhandled rejections and full device storage are reported; characterization tests for the save path | PR 472, 2026-12-07 |
| Wave 1: closed phone sheets out of the Tab order; a cookbook format change re-measures; parallel photo uploads limited and retried saves don't re-upload; browser and server time limits agree; toasts carry their own actions; one Projects-list read at a time; bundle budgets in CI; `/api/pro/manage` origin check and rate limit; signed-out RevenueCat lookups removed; two security headers | PR 474, 2026-12-07 |
| `sharedRecipes` no longer listable by anyone (Firestore rules) | Deployed 2026-12-07 with Amelia's go-ahead |

**Built, waiting for release** (order and gates in the roadmap, "Releases: staging first")

| Release | What | Bugs and limits it addresses |
|---|---|---|
| Fix | Home, End, Page Up and Page Down move the caret in every field on the deck (`claude/neighbour-ingredient-focus`) | The open field closing and the deck scrolling on a Mac. Tested for lines, titles and details |
| E-1 | Environments: previews are staging; the guard | A preview can no longer write production data |
| A-7 | Next 15.5, React 19, dependency refresh | Next 14 leaves support (26 advisories open, none reachable today) |
| 1 (PR 476) | P-1 plan model and access rule; capacity guard; A-1 shadow; card-download size fix (35b4081e) | Purchase checks drifting between browser and server. A book growing past what one document can save. Card downloads printing the request's size instead of the theme's |
| 2 | A-4 render context | `/export` turning photos on for an own-photos book with none added; the cover wrap falling back to Classic where the interior used Document |
| 3 | `Output` store | Print state's one owner (no behaviour change; pressed in the Simulator and emulator) |
| 4 | A-3: the page as composition root | The god file that each recurring bug (blank pages, clipped cards, one field clearing another) came out of |
| 5 | A-1 switch, refs deleted | Not built; waits on the shadow's quiet week |
| Inactive | A-5 split books (reader on, writer off); A-6 legacy data audit and migration | The 1 MiB document limit for very large books; old document shapes. CookPilot's storage sweep fix must deploy before split writes go on |
| Inactive | Device backup in IndexedDB | Designed, waits on its trigger (`working_draft_backup_failed` recurring, or A-5 needing more than 3 MiB) |

Found and fixed along the way, in the releases above: the card export size (35b4081e, tested), the
`/export` photo drift and cover wrap fallback (A-4), A-7's clean-checkout `vite/client` failure
(3a6e0972), and the CookPilot storage sweep hazard (its own branch, not deployed).

## Limitations

- **One machine, shared.** Other Claude sessions ran builds and tests at the same time. Alternating
  build order, recording the load average and dropping the one contaminated run reduce this; they
  don't remove it. The spreads in the tables are the honest size of it.
- **Synthetic books, no photos, no network.** Real books have photos and real Firebase latency. This
  setup isolates the page's own work, which is what the architecture changed; it is not a prediction
  of a customer's load time.
- **Chromium only.** iPhone Safari and Android were pressed for print behaviour, not timed.
- **Resolution.** At 4x, page-to-page spread is 10 to 20% for times. A real difference smaller than
  that in a time measure would read "same". Counts, heap and DOM are steady (spread 0 to 2%), so
  differences of 1% show there.
- **Theme switch commits are timing-dependent** (the 400-recipe row above), so counts in that
  scenario compare builds only when their pages ran under similar load.

## The baseline for the staging audit

- **Raw measurements:** every run behind this report is in
  [perf-baseline-2026-12/](perf-baseline-2026-12/README.md), with what each field means and where to
  look for DOM growth, large-book loading, theme switching, the text-size measuring issue and bundle
  growth.

- **Compare like with like.** Staging runs production's commit (`13c2586a` on branch `staging`, the
  E-1 base) and the architecture (`claude/staging-architecture`, currently on `staging`) on the same
  seed and device, alternating. A difference between them is the architecture. A-7 runs on its own
  against the same baseline.
- **Expect these from the architecture:** timings within the spreads above. Heap 1 to 3% higher. DOM
  nodes 34 fewer. About 2% more components rendered per change. `/print` 20 kB more JavaScript.
  Anything outside that is new and worth reporting.
- **Rerun locally:** `E2E_PERF=1 PERF_SIZES=12,60,175 PERF_CPU=1,4 PERF_RUNS=2 PERF_LABEL=<build>
  PERF_OUT=runs.jsonl npx playwright test e2e/perf.spec.ts --project=chromium --workers=1` in each
  build's checkout, three rounds in changing order. Then
  `node scripts/perf-report.mjs runs.jsonl production architecture`. Add `PERF_STORAGE=1` to count
  storage writes.
- **Known quirks in the baseline runs** (both fixed in the harness since): text size "to idle"
  measures the idle wait's timeouts, not work; the architecture rows double the deck's render count.
