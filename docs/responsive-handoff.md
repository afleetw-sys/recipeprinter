# Responsive design system: handoff

Branch `claude/responsive-foundations`, worktree `rp-responsive`, cut from
production `41ee6f52` (PR 534, Studio). All commits are local, and nothing is
pushed or merged. Pushing means a production deploy, and that's Amelia's call.

This page separates **done** (committed and verified), **committed but
unverified**, and **proposed** (not built). Don't redo the research behind it,
and don't reopen the decisions marked settled.

## Where things are

| What | Where |
|---|---|
| Original audit (measured on a stale checkout; its structural findings were re-checked against production) | Artifact "Responsive sizing audit": https://claude.ai/artifact/QMM92YrBVCaP21RTyUgHZV |
| Step-by-step plan (steps 0–12) | Artifact "Responsive foundations plan": https://claude.ai/artifact/7PyD7NQTE7Ah9jX4f1YoLt |
| Phase 2 visual review (production screenshots beside drawn options, and Phase 1 before/after) | Artifact "Compact layouts review": https://claude.ai/artifact/368ZV1Do2hhpSR9k8pUtZN |
| Measurement tooling | `tools/responsive/` (see "Baselines") |
| Baseline output: JSON and PNG per device and state, before and after | `tools/responsive/out/{before,after}/` in the `rp-responsive` worktree. Gitignored and local only (~70 MB). Regenerate with the commands below. |

## Objectives (from Amelia)

- **Phase 1, design-system foundations.** Breakpoint conventions, typography, spacing, control sizing, touch targets, dialog sizing and maximum widths, plus compact component variants that keep the existing interaction model.
- **Phase 2, compact layouts and interaction changes.** Covers the mobile editor toolbar, theme picker, sheets, tablet sidebars, pricing dialogs and page headers. Each is reviewed visually before it's built.

Rules for both phases:
- Preserve intentional device differences, the visual identity and the hierarchy.
- Prefer reusable patterns over page-specific overrides, and avoid unnecessary abstractions.
- Make small, independently testable changes, with before/after comparisons in real browsers.
- Use container- and available-space-driven layout where it fits.
- **Keep app responsiveness separate from printing:** nothing may change recipe card dimensions, cookbook pagination or PDF output.
- Proportion and density matter. Amelia's example was the pre-Studio cookbook purchase dialog: it fit on a phone but felt oversized. Shared patterns should fix that naturally, not through per-dialog mobile overrides.

## Audit findings that drove this

These were re-verified on production code:
- **Three notions of "phone".** Tailwind `sm:` at 640px, CSS `max-width: 820px`, and `DECK_MOBILE_QUERY` (device size; the 11" iPad gets the phone layout, the 13" iPad the desktop layout). The deck query was hand-copied into 17 `@media` blocks.
- **No spacing tokens in CSS.** `cp-1…7` existed only as Tailwind literals; 8% of paddings and 4% of gaps named a step.
- **Small touch targets.** `.btn` was 34px, header icons 38px, the page toolbar 28px, the account billing toggle 23px.
- **Title jumps at 640px.** Page titles went from 22.4 to 40px and landing H1s from 28 to 53px.
- **Full-width actions on the 11" iPad.** Print and Buy & download spanned 760–800px.
- **13" iPad upright (1024px).** The rail (220px) plus the settings panel (330px) leaves the page about 220px wide.
- **Themes sheet.** 560px tall (69% of an iPhone SE), showing about 4 themes.
- **`components/Dialog.tsx`.** It deliberately shares behaviour only. Six sheet dialogs repeat a 300-character utility string.

## Done: committed and verified

Each line is one commit. `git log 41ee6f52..HEAD` gives the full list.

1. **Baseline tooling** (`912df5bb`, then refined). Covers 8 device profiles, signed out and signed in, against the e2e emulators and CookPilot stub, with decks from hand-off links (no imports, no ScraperAPI).
2. **One source for layouts** (`28b44e75`, fixed in `abc7e076` and `4c47c576`).
   - `lib/breakpoints.json` / `lib/breakpoints.ts` define `compact` (the deck query), `expanded`, `expandedTouch` and `touch`.
   - `DECK_MOBILE_QUERY = COMPACT_QUERY`.
   - Tailwind variants `compact:`, `expanded:` and `touch:` are registered with **`addVariant` in a plugin, screen only**.
   - The design-system audit fails if any hand-written device-size `@media` in `globals.css`/`print.css` stops matching the JSON.
3. **Tokens at today's values** (`3810fe76`).
   - `--cp-space-1…7`, which Tailwind `cp-*` spacing now reads.
   - Control sizes: `--cp-control-h` (34), `-header` (32), `-compact` (30) and `--cp-icon-btn` (40).
   - `--cp-hit-min: 44px`, `--cp-hit-inset`, `--cp-action-max: 28rem` and `--cp-dialog-pad-wide`.
   - No visual change: the full Tailwind output matched production's.
4. **Touch tap areas, a fix** (`146c7919`, screen-scoped in `4c47c576`).
   - Under `screen and (pointer: coarse)`, controls get an invisible `::after` grown to 44px with `inset: var(--cp-hit-inset)`. Selectors use zero-specificity `:where()`; the shared ones are in `globals.css` and the workspace's own in `print.css`.
   - Tight rows are spaced so tap areas never overlap: toolbar glyphs 36px wide on touch, Print's arrow half at least 36px, and the 13" rail's compact buttons 36px tall.
   - **Test:** `e2e/touch-targets.spec.ts` (iphone project). It taps 21px from each control's centre on the phone, 11" and 13" iPad, and failed on 70+ controls before the fix.
5. **Print capped on tablets, a fix** (`a25d278c`). The dock's Print split is `max-width: var(--cp-action-max)` and centred on the phone layout. On the 11" iPad that's 448px, down from 759–802px. **Test:** `e2e/mobile-bar.spec.ts`, "the bar's Print button spans a phone but stays a button's width on a tablet".
6. **Compact plan cards** (`09a6a4c7`).
   - `.plan-choice` is `container: plan-choice / inline-size`, and `@container plan-choice (max-width: 30rem)` tightens card padding (20 → 14/16), price (`--cp-fs-price-compact` 1.3rem), radius and gaps.
   - The Studio-only summary card's wrapper is a container too.
   - The pricing table's padding is fluid (`--cp-dialog-pad-wide`).
   - Verified with screenshots, Studio on, at iPhone SE and 670px width (in the Phase 2 artifact).
7. **Fluid titles** (`61503ba7`).
   - `--cp-fs-page-title` (22.4px at 375 → 40px at 1024) and `--cp-fs-landing-title` (28.4 → 64) replace the `section-sm sm:hero-sm` and compact `hero-sm sm:hero-lg` jumps in account, projects, pricing and `LandingFrame`.
   - Phones at 375px and desktops at 1024px and up keep their exact old sizes.

Verification on `61503ba7` + `abc7e076` + `8ad67dd8`:
- `npm run verify` passed (2041 unit tests, lint, types, design-system audit, print-architecture check).
- The iphone project's `touch-targets`, `page-toolbar` and `mobile-bar` specs: 15 passed, 4 skipped (skipped on that project already).
- Before/after baseline pixel diffs:
  - Desktop at 1024 and 1440 is identical, except account text that differs between emulator accounts.
  - Phone and tablet differences appear only where intended: the toolbar row, the capped Print, the 13" rail button height, and title sizes on phones wider than 375px and on tablets.

## Committed but not verified

- `4c47c576` scoped the touch rules and variants to `screen`. It's CSS-only and type-checked, but neither the e2e specs nor `npm run verify` have run since. **Run them first.**
- **Print-untouched check** (uncommitted when started; committed with this handoff, never run end to end):
  - `tools/responsive/print.spec.ts` records each deck (full-page cards, 4×6, a cookbook) under print media on desktop-1440 and pixel-7: card boxes, card count, printed height, PDF page count and MediaBoxes, and a screenshot.
  - `tools/responsive/print-compare.mjs` diffs before and after, and `tools/responsive/print-untouched.sh [base-ref]` runs both sides (production in a temporary worktree), about 15 minutes.
  - **Unproven:** the MediaBox regex may find nothing if Chromium puts page objects in compressed object streams, and the 4×6 deck may fall back to letter when signed out. Check the JSON before trusting a green result.
  - This check is the only evidence planned for "print untouched". Nothing has measured printed output on this branch yet.

## Outstanding, in recommended order

Phase 1 (safe, no review needed unless noted):
1. Run `npm run verify`, the three iphone specs, and `tools/responsive/print-untouched.sh`. Fix the print check if it reads no PDF pages. It must pass before anything below.
2. **Shared sheet shell.** Replace the six repeated `panel panel--modal mobile-sheet-panel …` strings (`ProUpgradeDialog.tsx` ×3, `CookPilotAuth.tsx`, `ProWelcomeDialog.tsx`, `print/AddMoreChoiceDialog.tsx`, `print/MakeCookbookDialog.tsx`) with one class and size modifiers. Add a pinned footer for the main action (Phase 2 option "sheets B"; Amelia hasn't yet approved the look).
3. **Spacing literals → tokens, with an audit ratchet.** Count the literal px paddings and gaps in `globals.css`/`print.css` and fail if the count rises. Migrate in small commits with a zero baseline diff. Don't touch anything under print or card rendering.
4. The `.billing-toggle` labels on `/account` are 23px tall, but the shared tap area now covers the switch itself. Re-check with the touch test on `/account` signed in.

Phase 2 (proposed; each waits for Amelia's choice in the review artifact):
1. Theme picker: three columns in a half-height sheet (recommended).
2. Sheets: content height with a pinned footer (recommended; shares work with Phase 1 item 2).
3. 13" iPad upright: the settings panel overlays the page below about 1180px (**interaction change, needs her call**), or the rail narrows to thumbnails (the safer alternative).
4. Keep as is (recommended): the two-row phone dock and the page headers. Plan cards are done (compact variant); radio rows and a one-card switch were rejected as hiding the comparison.

## Decisions

Settled (don't reopen):
- Behaviour by kind of size:
  - **fluid:** hero and page titles, gutters, section gaps;
  - **stepped** by pointer or layout: tap area, icon buttons, dialog presentation and padding, `/print` panels;
  - **fixed:** body, labels, dialog and card titles, radii, borders, focus ring, shadows, the printed page.
- Tap size follows the pointer, not the width, so the 13" iPad's desktop layout gets 44px tap areas. Drawn control sizes stay as the product chose them.
- The tablet layout is chosen by device size, not rotation; the 11" iPad stays on the phone layout.
- Keep: the two-row dock, the 2×2 import tiles, the photo-led cookbook welcome, per-plan buttons on plan cards (Amelia, 2026-12-10).
- The `add-more-plan` cards (Add more recipes) stay as they are. They're already compact, and merging them with `plan-choice` is a later cleanup, not a fix.
- Defaults kept, as the parent session asked:
  - pages keep a 16px phone gutter and 20px from 640px, and `/print` keeps its own 12px;
  - the 11" iPad keeps a centred dialog, with sheets below 640px only.

Need Amelia's input:
- Each Phase 2 option (theme grid, sheet footer, 13" panel overlay vs narrow rail).
- Whether the two defaults above stand.
- When, or whether, to push the branch. Nothing is pushed.

## Known issues and risks

- **Tailwind trap:** a `screens` entry written as `{ raw }` silently drops every `max-*`/`min-*` variant in the app. Layout variants must stay `addVariant`.
- **Print isolation.** Every new touch and layout rule is `screen and …`; keep it that way.
  - The plan-card container query and the fluid title tokens never render in print.
  - `--cp-space-*` values equal the old literals, so printed cards that use `cp-*` utilities are unchanged in value.
  - The server-rendered cookbook PDF (headless Chrome, fine pointer) only sees desktop rules.
  - All of this is unproven until the print-untouched check passes.
- **The e2e server runs with `NEXT_PUBLIC_STUDIO_LIVE` unset.** `tools/responsive/playwright.config.ts` turns Studio on (production's launch time); `RESPONSIVE_STUDIO=0` turns it off. The 8-device baseline in `out/` was taken with Studio **off**, so its upgrade and pricing states are pre-Studio. Only the plan-card captures (`out/*/plans`) had Studio on.
- **Not run on real devices.** CLAUDE.md asks for iOS Simulator and Android emulator presses on `/print` for Print changes. The CSS doesn't change what Print does, but its size and position changed on tablets.
- **Not run:** the desktop Chromium and WebKit e2e projects (no mouse-side change was intended).
- **Baseline heading/control lists are noisy** (rail thumbnails render in varying order). Trust the pixel diffs over `compare.mjs` heading moves.

## Other branches

- `claude/legacy-cookbook-dialog` (worktree `rp-legacy-dialog`, `9e39fc05`) edits `ProUpgradeDialog.tsx` and `globals.css`:
  - Its new block reuses the 760px sheet string with `sm:p-cp-7`, which this branch changed to `sm:p-[var(--cp-dialog-pad-wide)]`, so expect a conflict on that line.
  - Its `.plan-choice__head .plan-choice__name { font-size: var(--cp-fs-dialog-title) }` makes plan names title-sized, which is the main reason Amelia's example felt oversized. Suggest a card-title size.
  - Its cards get the compact density automatically, since they're `.plan-choice`.
- `claude/studio-pricing` (`rp-pricing`) is copy-only and doesn't conflict. Its `node_modules` is the one `rp-responsive` symlinks to (`node_modules -> ../rp-pricing/node_modules`). If that worktree is removed, run `npm ci` in `rp-responsive`.

## Baselines: how to regenerate

From `rp-responsive` (uses ports 3210 and the emulators; one run at a time):
- Full sweep, about 18 minutes:
  ```bash
  CI=1 RESPONSIVE_LABEL=after npx playwright test --config tools/responsive/playwright.config.ts tools/responsive/baseline.spec.ts
  ```
- For "before", run the same in a detached worktree at `41ee6f52` with `tools/responsive/` copied in (`print-untouched.sh` shows the pattern).
- Compare with `node tools/responsive/compare.mjs before after` (measurements), and pixel-diff the PNGs with `sharp` (method in the Phase 2 artifact).
- Plan cards: `tools/responsive/plans.spec.ts --project iphone-se --project desktop-1024`.
- Print: `tools/responsive/print-untouched.sh`.
