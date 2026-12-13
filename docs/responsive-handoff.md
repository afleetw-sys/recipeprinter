# Responsive design system: handoff

Branch `claude/responsive-foundations`, worktree `rp-responsive`, cut from
production `41ee6f52` (PR 534, Studio), with production merged in since. The
branch is pushed under its own name and merged into `staging`
(staging.recipeprinter.com). It is **not** in production: that merge is
Amelia's call. The rules it leaves behind are in [design-system.md](design-system.md).

## Staging review (2026-12-13)

What to look at on staging, and what's still open.

**Built in the closeout**
- **Dialog sizes.** Seven hand-set widths (400 to 820px) are now two: `sheet--sm` 420px (sign-in, Pro welcome, "Not upgrading today?", the gift upgrade, the FAQ question) and `sheet--lg` 800px (plans, Add more, the Pro upgrade with its picture, Make a cookbook). Large dialogs' padding grows with the window (20 to 32px). Visible change: Add more gets more padding, and the Pro upgrade is 20px narrower.
- **Pinned footer** (`sheet__footer`, optional). The Pro upgrade a locked choice raises (for example a 4×6 card at Print) and Make a cookbook. On iPhone SE the benefits scroll under "Get Pro and print", which stays on screen.
- **FAQ ask bar** is a full sheet now: it slides up on a phone and has no side borders or home-indicator clash.
- **Settings over the page** (`expandedNarrow`, 821 to 1119px wide, by width only). The page gets the settings column's room; the corner button slides the settings over it; Escape or a press outside closes it. 1120px and wider is unchanged. This covers a 13" iPad upright (1024px) and small laptop windows.
- **Spacing.** Gaps between separate items moved onto the scale (10px → 12, plus a 7, 9 and 14px); gaps inside a control (an icon and its label) stay as tuned. The audit's px limits dropped to 82 and 87.
- **Docs and checks.** `docs/design-system.md` (linked from CLAUDE.md). The audit now fails a sheet with its own width or no size, a hand-built modal panel outside two named exceptions, and any layout query not in `lib/breakpoints.json`.

**Density review of upgrade, purchase and onboarding dialogs**
- Studio plans (the home page's upgrade): well proportioned at every size. Each plan's button sits under its price, above its list, so a phone never hides it.
- Pro upgrade from a locked choice: right on a computer. On a phone the main action could scroll away: fixed by the pinned footer. The space above its button on a tall phone is deliberate (the list keeps the longer plan's height, so switching plans never moves the dialog).
- Add more recipes: dense, small type, and on a phone the second plan's button is below the fold. Left as is, per the settled decision on `add-more-plan`; the 800px size and wider padding give it more air on a computer.
- Sign-in, Pro welcome, FAQ question: one decision each at 420px, well proportioned.
- Cookbook welcome (onboarding): its own stepped tour panel, recently tuned; an audit exception, not changed.

**Tested** (probes run against a production-like build with Studio live; not committed, per "features get no new tests")
- Widths 360, 390, 430, 600, 640, 700, 768, 820, 821, 900, 1024, 1119, 1120, 1280 and 1440 on /print (cards and cookbook), /, /pricing and /faq: no sideways overflow; the right layout on each side of 820/821 and 1119/1120; the page never under 380px.
- The overlay in Chrome, Safari and a 13" iPad by touch: opens, stays open while choosing a theme, closes on a press outside, Escape and the button, covers the deck's zoom control, and gives way to the column at 1280.
- Dialogs at every width above plus iPhone 15, iPhone SE, Pixel 7 and the 11" iPad: width exactly 420/800 (full width below 640px), inside the screen, no sideways overflow, the pinned button on screen without scrolling.
- Phone Themes sheet by touch on iPhone 15, SE, Pixel 7 and the 11" iPad: half height, three columns, Customize inside its tile and opening Text size, picking a theme closing the sheet.
- e2e (chromium, webkit, iphone): config panel scroll, Pro, paywall free way, upgrade title, sign-in, Pro welcome fits, cookbook welcome, confirm dialog, mobile bar, page toolbar, touch targets: 87 passed.
- `npm run verify`: 2048 unit tests, the design audit and the print architecture budget pass.
- Print: `tools/responsive/print-untouched.sh`, 6 decks identical to production (cards Letter, cards 4×6, cookbook; desktop and Pixel 7).

**Known limitations**
- `e2e/mobile-bar.spec.ts` "the bar's Print button spans a phone but stays a button's width on a tablet" fails in the desktop chromium and webkit projects, on this branch's previous commit too. It came from production (`a25d278c`, 2026-12-12) and assumes 834px is the phone layout, which is true only on a touch screen. Not caused by this work; the test needs a touch-only guard.
- Not tested on real hardware: the simulator and emulator presses of the tablet Print size, and the overlay on a physical 13" iPad. Both were covered in emulation only.
- The overlay's 1120px switch is a judgement: a rail (180px+), settings (260px+) and a page of about 560px. Easy to move in `lib/breakpoints.json`.

**Decisions for Amelia**
- Whether the overlay's 1120px switch is right, after trying /print at 1024 and 1200px on staging.
- Add more recipes on a phone: leave the second plan's button below the fold (current, settled), or give it the same treatment as the upgrade.
- Merging to production.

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

## Verified 2026-12-12 (on `4c47c576` + the print-check fixes)

- `npm run verify`: types, lint, design-system audit and print-architecture check pass; 2040 of 2041 unit tests pass. The one failure is `lib/seoLandingPageMetadata.test.ts` › `../app/print/page.tsx`, a 5s timeout while importing the `/print` page under full-suite load (1.2s alone). Production `41ee6f52` fails it identically on the same machine, so it isn't this branch; it's a load flake in a production test, left untouched here.
- iphone project `touch-targets`, `page-toolbar`, `mobile-bar`: 15 passed, 4 skipped (as before `4c47c576`).
- **Print untouched: 6 decks identical** (cards-letter, cards-4x6, cookbook × desktop-1440, pixel-7): printed card boxes, card counts, printed height, PDF page count and MediaBoxes, and print-media screenshots.
  - The 4×6 deck does *not* fall back when signed out: its cards are 552×360px (5.75×3.75in). `proOnly` gates the action, not the rendering.
  - PDF pages are read by regex (Chromium writes page objects uncompressed; pdfjs-dist needs Node 22 for `Promise.withResolvers`). The compare now fails if the pages read differ from the page tree's `/Count`, if none are read, or if a deck prints no cards.
  - Every deck's PDF is 3 Letter pages (612×792), including 4×6 and the cookbook: `page.pdf()` of the print-media DOM, not what the real Print press produces after its snapshot. It proves the CSS doesn't reach print media; it isn't a check of the customer's printed sheet.
  - Fixed in the tooling: the default base is now the merge-base with production (`41ee6f52`), not production's tip, which carries unrelated later changes (PRs 535, 536). Decks open from `about:blank`, not `/`: the homepage's arrival navigation aborted the hand-off load and `goto` hung to the test timeout.

## Outstanding, in recommended order

Phase 1 (safe, no review needed unless noted):
1. ~~Run verify, the iphone specs and the print check~~ Done 2026-12-12, see "Verified". Rerun `tools/responsive/print-untouched.sh` after every later step.
2. **Shared sheet shell.** Done 2026-12-12: `.sheet-scrim` (backdrop) and `.sheet` / `.sheet--split` (panel) in `globals.css`. The six dialogs now pass `sheet` plus their own width; the FAQ ask bar shares only the backdrop. Proved identical by compiling `globals.css` before and after and comparing every computed style of each dialog's backdrop and panel, old classes vs new, at 375, 639, 640, 700, 820, 1024 and 1440 wide, with short and tall content and reduced motion: no difference except `gap: normal` → `0px` (the same in flex). Print check, verify and the dialog e2e specs (sign-in, Pro, upgrade, paywall, cookbook welcome; chromium and iphone) pass. Not done, each needs Amelia:
   - the pinned footer (Phase 2 "sheets B"), not built;
   - widths stay per dialog (400, 420, 440, 448, 760, 770, 820): snapping them to two or three sizes is a visible change;
   - ~~`ProWelcomeDialog` kept `max-h-none overflow-visible`~~ Fixed at Amelia's request: it now has the sheet's 92dvh limit and scrolls inside. Test: `e2e/pro-welcome-fits.spec.ts`;
   - the FAQ ask bar's panel isn't a `.sheet` (no slide-up, no safe-area padding, side borders on a phone). Moving it is a visible change.
3. **Spacing literals → tokens, with an audit ratchet.** Done 2026-12-12 (`f943f074`, `bb8aaccd`, and the print.css commit after them):
   - `scripts/design-system-audit.mjs` counts paddings/gaps written in px in application CSS (the audit's UI ranges, not printed artwork) and fails if a file's count rises, or falls without its limit being lowered. Now globals.css 90 (from 143), print.css 93 (from 160).
   - Converted: 53 declarations in globals.css, and 67 in print.css's workspace chrome, image picker and add/success dialogs. Only declarations made wholly of scale steps (4/8/12/16/20/24/32px, and 0); mixed ones like `6px 9px 4px` stay literal. Never under `@media print`, a card, `@page`, `.recipe-spread` or `.recipe-page-deck`.
   - Proof: put each `var(--cp-space-N)` back as its px value and print.css is byte-identical to before; globals.css's compiled stylesheet is identical the same way. The tokens are set once, on an unconditional `:root`, and `/export` (the PDF renderer) loads globals.css through the root layout. Verify, 2041/2041, and the print check pass.
   - Left: the off-scale values (6, 10, 14px...). Moving those onto the scale is a visible change and needs a review.
4. ~~`.billing-toggle` labels~~ Checked 2026-12-12, no defect, no change. A probe tapped the toggle on iPhone SE, Pixel 7 and the 11" and 13" iPads (`/pricing`, which renders the same `PlanColumns` → `BillingToggle` that signed-in `/account` does with Studio live). The switch is 28×16 with a 44px tap area (`inset: -14px -8px`); the labels are `aria-hidden` helpers, 20.6px tall, 8px either side. Sweeping each word's box, "Yearly" is never covered by the switch's tap area and "Monthly" only in a 1px column at its trailing edge. Real taps 3px inside each word's inner end pick that word's period on every device. Signed-in `/account` itself can't be rendered in e2e: its Plan section waits on RevenueCat customer info, which isn't available there, and shows Retry. Optional, a design call: a tap just above or below a word (it's 20.6px tall) does nothing, which is harmless but could be padded to 44px.

Phase 2 (items 1 to 3 built; 4 kept as is):
1. Theme picker: three columns in a half-height sheet (recommended). **Built 2026-12-13** (`66b74afe`), in print.css's phone block only:
   - columns floor at a third of the drawer (`minmax(min(130px, (100% - 20px) / 3), 1fr)`), so phones get three and the 11" iPad keeps five;
   - the Themes drawer stops at `min(52dvh, 560px)`; other drawers keep 70vh;
   - cells under 105px (iPhone SE, 84px) give Customize the tile's foot without its arrow, by container query.
   - Measured (cell, columns, card visible above the sheet): iPhone 15 168→108px, 2→3, 90→208px; iPhone SE 84px, 3, 167px; Pixel 7 115px, 3, 295px; iPad 11" unchanged.
   - Checked: print check identical; Themes → Customize opens Text size and the chip stays inside its tile (chromium, SE and iPhone 15); touch-targets passes. `mobile-bar.spec.ts` could not be run here: the harness build timed out under load, and run against a plain `next start` its WebKit clicks are taken by `<html>` on the build without this commit too.
2. Sheets: content height with a pinned footer. **Built 2026-12-13** as the optional `sheet__footer` (see "Staging review").
3. Settings overlay when space is short. **Built 2026-12-13**, by width (`expandedNarrow`, under 1120px), at Amelia's request, no device rule.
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
- Approved by Amelia 2026-12-13:
  - pages keep a 16px phone gutter and 20px from 640px, and `/print` keeps its own 12px;
  - the 11" iPad keeps the compact editor and a centred dialog, with sheets below 640px only.

Need Amelia's input: see "Decisions for Amelia" in the staging review above.

## Known issues and risks

- **Tailwind trap:** a `screens` entry written as `{ raw }` silently drops every `max-*`/`min-*` variant in the app. Layout variants must stay `addVariant`.
- **Print isolation.** Every new touch and layout rule is `screen and …`; keep it that way.
  - The plan-card container query and the fluid title tokens never render in print.
  - `--cp-space-*` values equal the old literals, so printed cards that use `cp-*` utilities are unchanged in value.
  - The server-rendered cookbook PDF (headless Chrome, fine pointer) only sees desktop rules.
  - The print-untouched check passed on 2026-12-12 (see "Verified" for what it does and doesn't cover).
- **The e2e server runs with `NEXT_PUBLIC_STUDIO_LIVE` unset.** `tools/responsive/playwright.config.ts` turns Studio on (production's launch time); `RESPONSIVE_STUDIO=0` turns it off. The 8-device baseline in `out/` was taken with Studio **off**, so its upgrade and pricing states are pre-Studio. Only the plan-card captures (`out/*/plans`) had Studio on.
- **Not run on real devices.** CLAUDE.md asks for iOS Simulator and Android emulator presses on `/print` for Print changes. The CSS doesn't change what Print does, but its size and position changed on tablets.
- **Not run:** the desktop Chromium and WebKit e2e projects (no mouse-side change was intended).
- **Baseline heading/control lists are noisy** (rail thumbnails render in varying order). Trust the pixel diffs over `compare.mjs` heading moves.

## Other branches

- `claude/legacy-cookbook-dialog` (worktree `rp-legacy-dialog`, `9e39fc05`) edits `ProUpgradeDialog.tsx` and `globals.css`:
  - Its new block reuses the 760px sheet string with `sm:p-cp-7`, which this branch changed to `sm:p-[var(--cp-dialog-pad-wide)]`, so expect a conflict on that line. **It merged to production as PR 535**, so this branch now conflicts with production there.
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
