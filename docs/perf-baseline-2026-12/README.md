# Raw measurements behind the December 2026 architecture report

Every row the report ([../architecture-report-2026-12.md](../architecture-report-2026-12.md)) was
computed from. It's kept as the baseline for the independent performance audit and for later
performance work (real cookbooks with photos, phones, slow networks). The harness that made them is
`e2e/perf.spec.ts`. `scripts/perf-report.mjs` turns them into before/after tables.

## Files

| File | What's in it |
|---|---|
| `runs-12-60-175.jsonl` | 12, 60 and 175-recipe books; production, architecture, A-7; 1x and 4x CPU; 6 pages per build per condition (three rounds of two, in changing order) |
| `runs-400.jsonl` | The 400-recipe stress book. 4 pages per build per condition. At 4x, production and architecture have 4 more pages each (the confirmation round for the load result), so 8; those 4 counted no storage |
| `runs-400-excluded-contended.jsonl` | Four production pages left out of the analysis: they ran while a `next build` was running (load average 5.5 to 6.6 against 3 to 4 for the others). Kept so the exclusion can be checked |
| `print-chunk-by-source-{production,architecture}.json` | Minified bytes of `/print`'s page chunk, attributed to source files through its source map |
| `bundle-budget-output.txt` | `npm run audit:bundle` for each build: first-load JavaScript per route, gzipped |

The builds: production `5158bc15` (Next 14.2.35, React 18.3.1); architecture `claude/p1-access`
`a0e43f59` to `a58fb448` (runtime-identical); A-7 `claude/next15-react19` `c90ed320` (Next 15.5,
React 19). Machine: Apple M3 Pro, 12 cores, 36 GB, Node 20.20, Chromium from Playwright, shared with
other sessions.

## One row

Each line is one scenario on one fresh page: `label` (build), `cpu` (1 or 4), `run`, `recipes`,
`scenario`, then the measures that scenario records:

| Field | Meaning |
|---|---|
| `usableMs` | Load only: navigation until the active deck page and the first rail item are on screen |
| `settleWallMs` | Wall time until the page has been idle three times in a row (each wait gives up after 4 s) |
| `worstInteractionMs`, `medianInteractionMs`, `interactions` | Event Timing durations (the browser's own measure, the one behind INP) |
| `commits`, `componentsRendered` | React commits and components rendered (DevTools hook stub) |
| `longTasks`, `longTaskMs` | Long tasks (over 50 ms) and their total |
| `ScriptDuration`, `TaskDuration`, `LayoutCount`, `LayoutDuration`, `RecalcStyleCount`, `RecalcStyleDuration` | Chrome Performance metrics, ms, for the scenario |
| `heapMB`, `domNodes` | After a forced GC (the two "memory" scenarios) |
| `deck*`, `rail*`, `panel*` | Renders of `PrintDeck`, `PageRail`, `PrintConfigPanel`: `Renders`, `Unchanged` (no prop changed), `CallbacksOnly` (only functions changed), `ChangedProps` (which props changed, with counts) |
| `sessionKB`, `localKB` | "storage after load", 400 recipes: bytes held in each storage |
| `storageKB`, `storageWrites` | Bytes and writes to storage during the scenario (400 recipes) |
| `load1Before`, `load1After`, `otherCpuBefore`, `otherCpuAfter` | Contention record (round 3 and the 400 runs). `otherCpu` never registered: use the load average |

## Where to look for the five open questions

| Question | Rows and fields | What the baseline says |
|---|---|---|
| DOM growth | `memory after load` and `memory after all`, `domNodes` | 15,000 to 29,000 nodes after load (12 to 400 recipes), 11,000 to 81,000 after visiting pages. Pages stay in the DOM once drawn. Same in every build |
| Loading large books | `load`, `usableMs` and `settleWallMs`, by `recipes` and `cpu` | 400 recipes: about 4.2 s to usable on this Mac, about 15 s at 4x. Roughly linear in recipe count |
| Theme switching | `theme switch x6`: `settleWallMs`, `worstInteractionMs`, `componentsRendered`, `RecalcStyleDuration` | Style recalculation, not React, is most of the cost. 400 recipes at 4x: about 50 s to settle six switches. Commit counts depend on timing (see the report) |
| Text-size measuring | `text size x4`: `settleWallMs` against `TaskDuration` | A measurement artifact, not a page problem: after a step down Chrome gives no idle period until the next frame, so `settleWallMs` is mostly the idle wait's 4 s timeouts (12 recipes: 37 s wall, 448 ms of work). Use `TaskDuration` for the work. The harness now asks for a frame first; reruns give about 1.3 s at 12 recipes |
| Bundle growth | `print-chunk-by-source-*.json`, `bundle-budget-output.txt` | `/print` 440 to 460 kB gzipped: +54 kB minified from the page's split into features and stores, +4.6 kB new `lib/book` rules |

## Known artifacts

- `deckRenders` in the architecture rows counts `DeckPane` as well as `PrintDeck` (exactly double).
  Fixed in the harness after these runs.
- Text-size `settleWallMs` measures the idle wait's timeouts more than any work (fixed in the
  harness after these runs). Don't compare it between builds.

## Rerunning

```bash
CI=1 E2E_PERF=1 PERF_SIZES=12,60,175 PERF_CPU=1,4 PERF_RUNS=2 PERF_LABEL=production PERF_OUT=runs.jsonl npx playwright test e2e/perf.spec.ts --project=chromium --workers=1
```

Run that in each build's checkout with its own `PERF_LABEL`, three rounds in changing order. Add
`PERF_STORAGE=1` to count storage. Then:

```bash
node scripts/perf-report.mjs runs.jsonl production architecture
```
