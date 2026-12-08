# Reliability: what happens to a cook's work when things go wrong

Part of the December 2026 audit (README.md). Probes are in
`e2e/audit-reliability.spec.ts` (opt-in: `CI=1 E2E_AUDIT=1 npx playwright test
e2e/audit-reliability.spec.ts --project=chromium`), run against a production
build and the Firebase emulators. Each asserts the one thing that must hold (no
edit vanishes without the cook being told) and logs what the cook sees, which
is what this records. Raw output: `raw/e2e-reliability.log`.

## Results

| Situation | What must hold | Result |
|---|---|---|
| An edit made while the connection is down | Saved once it's back | **Holds.** Saved 1.9 s after reconnecting. While offline (8 s observed) nothing on screen said the edit wasn't saved yet. |
| Typing during a slow save (every request delayed 4 s, three edits across two fields while the first save is in flight) | Every edit kept | **Holds.** The server ends with the last value of each field, and a reload shows them. |
| Two devices editing the same book (phone saves servings, then a laptop opened earlier edits cook time) | Neither edit vanishes silently | **Holds, with a gap.** The laptop shows "Newer version found" and doesn't overwrite the phone's edit. The laptop's own edit stays unsaved until the cook answers, and reloading the laptop without answering drops it. |
| An import interrupted by a reload (parse held mid-flight) | No stuck "importing" page | **Holds.** No placeholder left behind; the page says the import couldn't finish. The recipe isn't retried, so the cook pastes the link again. |
| A saved book opened with no connection | Says so, and recovers | **Holds.** "That project didn't load... Your project is safe" with Try again, which recovers once the connection is back. |

## Layout

- **Garden, long notes, text size 1 clips intermittently** (production issue,
  not new). The layout harness's long-notes check fails 3 runs in 4 on the
  current production code (991a3392) as well as on this branch: a Garden letter
  page with long notes, photo on or off, measured into a split that overflows
  its card. Intermittent clipping is the bug class the measuring system exists
  to stop; it needs its own fix, with the harness case as its test.
- The rest of the layout harness (every recipe at every text size, at 0.47x, 1x
  and 1.4x, cards and cookbook pages) passes on this branch.

## Printing and exporting

- The every-push suite's print and export specs pass on this branch
  (`raw/e2e-chromium.log`).
- Print's photo prefetch (README, "Decisions", 1) is the reliability cost on the
  other side of print speed: on a phone it downloads the whole book's photos on
  every visit. A 175-recipe book is 89 MB.
- Known open, not reproduced here (needs a real or simulated iPhone): the first
  print after Safari launches can be blank.
- No print code was changed by this initiative. The thumbnail, preview and
  layout-cache changes leave the printed deck's own photos (originals) and page
  splits (identical, see README) as they were.

## Worth doing next

1. Say when an edit isn't saved yet because the connection is down (today the
   cook sees nothing for at least 8 s).
2. Keep a two-device conflict's unsaved edit across a reload, or ask before the
   page is left.
3. Fix the Garden long-notes clipping with the harness case as its test.
4. Retry an import that a reload interrupted, instead of reporting it failed.
