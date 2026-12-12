# The print page's architecture

Where `/print` is going, why, and the rules that keep it there. The roadmap
(`docs/engineering-roadmap.md`, "Print page architecture") schedules the steps; this file defines
the destination. Decided 2026-12-07.

## Where it stands (2026-12-10: the architecture audit is closed)

The architecture work is finished, and no further architecture work is planned. Steps 0 to 8 below
are in production, except step 2's switch: saves reading the identity model and the old refs being
deleted. That is Release 5 (PR 501), which waits on its quiet week (closeout checklist row 8 in
`docs/engineering-roadmap.md`). The closeout review (`docs/closeout-review-2026-12.md`) is the
baseline: what got truly separated, what only moved, and what that costs.

What this means for new work:

- **The rules below still hold.** New state, effects and behaviour go in their owner, never the
  page. `npm run audit:print-architecture` still fails a PR that grows the page or crosses a layer.
- **No more extraction for its own sake.** Further splitting of `app/print/page.tsx`, bundle-size
  targets as goals in themselves, and stabilizing the settings panel's callbacks were dropped at
  closeout.
- **Known leftovers are accepted, not scheduled.** Save status still has several writers, book
  settings export their raw setters, and auth and access aren't stores (review section 6). Tidy one
  only inside work that already has to change it. Studio is the expected one, for auth, access and
  settings.

## Why

`app/print/page.tsx` is one component: 9,594 lines, 100 `useState`, 76 `useEffect`, 58 `useRef`,
39 `useCallback`, about 100 inner functions. It grows about 1,400 lines a month (5,422 in September,
7,129 in October, 8,620 in November).

The 2026-08/09 decomposition moved markup out (`PageRail`, `PrintDeck`, `PrintConfigPanel` and
smaller pieces) and the page grew back, because the **state** stayed. Every new feature needs some of
that state, so it lands in the page, and the extracted components take it back as props: `PrintDeck`
takes 95 props and grew from 1,502 to 2,440 lines, `PageRail` takes 66 and grew from 1,203 to 2,270.
The recurring bugs (overwritten books, duplicate projects, saves into the wrong account, a toast's
Undo lost, clipped pages after a setting change) all come from state with no single owner, kept in
step by effects that depend on source order.

Moving code into more files doesn't fix that. The goal is **one owner per piece of state, logic
that can be tested without rendering the page, and a structure where a new feature has an obvious
home that isn't the page.**

## The shape

Five layers. Dependencies point down only.

```
app/print/page.tsx              composition root: providers, route params, the layout shell
app/print/features/<feature>/   UI features: own their UI state, read stores, call actions
app/print/state/                stores and services: the page's state, each with one owner
lib/book/, lib/access/,         domain: pure TypeScript, no React, no Firebase, no DOM
lib/render/
lib/ (existing services)        Firestore, Storage, RevenueCat, PostHog adapters
```

### Domain (pure, unit-tested, shared with the server where it applies)

| Module | Owns | Replaces |
|---|---|---|
| `lib/book/document.ts` | The book: sections, items, settings and the edit operations on them (add, remove, move, rename, set a setting, link and unlink), each a pure function from book to book | Edit logic spread through page handlers and `useQueue` / `useProjectMeta` callers |
| `lib/book/identity.ts` (A-1) | Which document this is: a state machine with states draft, loading, attached (id, revision), conflicted, and events open, first save, saved, conflict, account changed, leave | The 8 identity notions and the fallback chain in `currentProject` |
| `lib/book/savePlan.ts` | Given the identity state and the book, what a save should do (nothing, first save, update, refuse as too large, ask about a conflict) | Decisions inside `printSaveWrite.ts` and the page's save effects |
| `lib/access/` (P-1) | What this account may do: entitlements and cookbook unlocks → capabilities. Used by the browser **and** the API routes | ~15 files checking entitlements their own way |
| `lib/render/` (A-4) | One render context (theme, fonts, scales, page looks, field switches) built from book settings: `renderContext` in `lib/render/context.ts`, read by `/print` and `/export` (card downloads render through `/export`; the harness sweeps sizes on purpose) | Four hand-built assemblies |
| `lib/usePrintSheets` layout core | Pagination, already mostly separate | Stays; only its inputs change to the render context |

### Stores and services (`app/print/state/`)

Plain TypeScript classes with a `subscribe` / `getSnapshot` pair, read in React through
`useSyncExternalStore` and provided by context. No new dependency. Each can be driven in a unit test
without rendering anything.

**How they're provided (built).** `PrintStoresProvider` (`app/print/state/stores.tsx`) creates
every store above the page and gives each its own context and read hook (`useQueueStore`,
`useProjectMetaStore`, `usePrintJobStore`, `useBookSettingsStore`, `usePendingDeleteStore`,
`useToastStore`, `useBookIdentityStore`, `useSaveStateStore`, `useCookbookExportStore`,
`usePrintOutputStore`, and the page's UI state in `app/print/state/uiState.ts`: `useAddDialogStore`,
`usePageDialogsStore`, `useDeckFocusStore`). A feature calls the hook for the store it uses and
nothing else. Two rules keep it behaving as it did inside the page:

- **Effect order.** A provider's own effects run after its children's, so stores with effects are
  split: `useXState` (state, called in the provider) and `useXLifecycle` (effects, called in a
  `StoreLifecycles` component rendered as the provider's first child). Passive effects run
  child-first and siblings in order, so the stores' effects still run before the page's, in the
  page's old order (queue, print job, project meta, output). Sign-in stays in the page: its
  redirect effect orders the page's sign-in follow-ups.
- **Re-renders.** Each context value keeps its identity until one of its fields changes, so a pane
  that reads project meta doesn't re-render for a queue change.

The old `useQueue`, `useProjectMeta`, `usePrintJob` and `usePrintOutput` still compose both halves
for the other routes that use them.

| Store | Owns | Today in the page |
|---|---|---|
| `BookStore` | The working book and its undo history (settings: `useBookSettings` in app/print/state/bookSettings.ts with `lib/book/settings.ts`; the print job: `usePrintJob` in app/print/state/printJob.ts with `lib/book/document.ts`; pending deletes: `usePendingDelete` in app/print/state/pendingDelete.ts with `lib/book/deletion.ts`; the sort: `useBookSortState` with its standing A–Z effect in `useBookSortLifecycle`, app/print/state/bookSort.ts with `lib/book/sort.ts`; undo and redo: `useBookHistory` in app/print/state/bookHistory.ts; linked recipes: `usePrintLinkedRecipes` in app/print/state/linkedRecipes.ts; editing a recipe and what the edit reveals on it: `useRecipeEdit` in app/print/state/recipeEdit.ts with `lib/book/recipeEdit.ts`); applies `lib/book/document.ts` operations; writes the working copy (same keys and shapes as today) | `useQueue`, `useProjectMeta`, `useEditHistory`, `useLinkedRecipes`, `jobIds`, `settlingIds`, `customOrderUndo`, `pendingDelete` and the settings states (`cardSize`, `template`, `doubleSided`, `showCutLines`, `twoPerSheet`, `showPhoto`, `showSourceUrl`, `showDescription`, `themeLooks`, `brandHidden`) |
| `BookSession` | Identity: `lib/book/identity.ts` is the one owner of which saved document the book is, its revision, the account check and what it was kept as; `useBookIdentity` (app/print/state/bookSession.ts) applies events to it, and saves, autosave and conflicts read it (A-1 switched 2026-12; the save target is `saveTarget`, the working id `workingId`). Where saving stands (status, the open-by-link outcome, the save refs) is `useSaveState`, beside it. Opening a project and the autosave policy are `useOpenProject` (app/print/state/openProject.ts); Save, the write and conflict recovery are `useSaveActions` (app/print/state/saveActions.ts); keeping it saved is `useAutosave` (app/print/state/autosave.ts). The account's profile (the Pro fallback, the first-cookbook marker) is `useAccountProfile` (app/print/state/accountProfile.ts). Autosave, attach and reattach, conflicts, sign-in changes, the save write | `savedProjectId`, `saveStatus`, `lastSavedAt`, `everKeptProjectId`, `projectLoading`, `projectAccess`, `projectAttachChecked`, `mirrorSyncedAtMs`, and about 16 refs (`lastSavedFingerprintRef`, `saveInFlightRef`, `queuedSaveRef`, `saveGenerationRef`, `loadedProjectIdRef`, `appliedProjectIdRef`, ...). Gone with A-1's switch: `savedProjectIdRef`, `projectRevisionRef`, `projectIdRef`, the `savedProjectId` / `everKeptProjectId` / `projectAttachChecked` state (now read from the model) and the save's `?? accountProjectId` fallback. `loadedProjectIdRef` and `appliedProjectIdRef` stay in `useOpenProject`: they say which project is asked for and on screen, not which document a save writes |
| `Access` | The current account's capabilities, from `lib/access/`. Built as `useAccountAccess` (app/print/state/access.ts): a hook, not a class, because every input already arrives through one (RevenueCat, the Firestore mirror, the hand-off pass); it owns the pass | `useProPurchase` / `useCookbookPurchase` results read ad hoc, `hasProRef`, `firstCookbookGrantedAt` (`arrivalPass` moved) |
| `Output` | Print (wrapping `lib/printAttempt.ts` unchanged), cookbook export, card download: their progress and errors. Built as `usePrintOutput` and `useCookbookExport` (app/print/state/output.ts); the page hands in the title, the report and what follows a print | (moved) `printAwaitingBrowser`, `printPending`, `renderAllPages`, `exportingPreset`, `lastCookbookExport`, `cookbookExportError`, `cookbookExportNeeds*`, `cardDownloadBusy`, the print refs |
| `Workflows` (A-2) | Intents that outlive one handler: print after checkout, add after buying, open on arrival, focus after import, swap, replace. Each is a serializable value, so the ones that must survive mobile sign-in (a redirect, the page dies) are kept in sessionStorage | (moved) the sign-in follow-ups (`app/print/state/followUps.ts`); where a cookbook purchase stopped for sign-in goes (`cookbookPurchaseThenRef`, `usePageDialogsStore`); what follows a print closing (`usePrintReadiness`); print once on arrival (`useAutoPrintOnArrival`); the job's arrival snapshot (`isOursToAwait`, `usePrintJobStore`) and the handoff taken once (`useOpenProject`). Still provided UI state in `uiState.ts`: `openAddOnArrival`, `pendingFocus*`, `followImportTick` |
| `Toasts` (A-12) | One `{ message, tone, action? }` value | `useToast` plus `linkedToast` and text-matched actions |

### Features (`app/print/features/<feature>/`)

Each feature owns its own UI state, reads stores through hooks, and changes things only by calling
store actions. The deck, rail and config panel stop taking 50 to 95 props.

`rail`, `deck`, `config`, `add` (the add dialog and import following), `cookbook` (make, welcome,
ready, export dialogs), `print-button` (primary action, download menu), `upgrade` (Pro checkout, the Pro dialog and "a cookbook instead", the cookbook
purchase dialogs, book cap), `mobile` (sheets, drawer, pages panel), `organize`, `photos` (every
page's photo control and picker, the book-wide Photos choice; built first, as `usePhotoControls`).

UI-only state moves with its feature: `addMenuOpen`, `editingSectionId`, `railShake` and
`railWidths` belong to the rail; `deckZoom` and `focusedSheetIndex` to the deck; `phoneMenu`,
`sizeMenuOpen`, `bookSheet` and `pagesPanelOpen` to mobile. Dialogs open through one host keyed by
an intent, not 20 booleans in the page.

### The page

Reads route params, mounts the providers, lays out the shell (rail, deck, panel; or the phone
layout), and nothing else. No domain state, no save logic, no purchase logic, and no workflow
ownership. That is the finish line, not a line count (Amelia, 2026-12-09): what the page keeps is
layout and UI state (panel widths, drawers, a font preview, the logo's re-entrancy guard), which may
move to its feature when that feature is next touched, never as work of its own.

## Rules

1. **Dependencies point down.** `lib/book`, `lib/access` and `lib/render` import no React, no
   Firebase, no DOM and nothing under `app/` or `components/`. Stores import domain and adapters,
   never features. Features import stores and their own files, never another feature's internals
   (only its `index.ts`). Nothing imports `app/print/page.tsx`.
2. **Every piece of state has one owner**, listed above. A second copy (a ref mirroring state, a
   "pending" flag kept in step by an effect) is a bug in waiting: derive it, or move it to the owner.
3. **New behaviour goes in its owner, never the page.** A new book setting is a `BookStore` setting
   and a `config` control; a new purchase rule is `lib/access`; a new "after X, do Y" is a workflow.
4. **Stored data doesn't change shape because code moved.** Stores read and write the same
   localStorage, sessionStorage and Firestore keys and shapes as today. A shape change is a separate
   step under CLAUDE.md, "Changes to stored data ship readers first".
5. **Print stays on its recordings.** `Output` wraps `lib/printAttempt.ts`; it doesn't reinterpret
   it.
6. **Tested at the layer that owns it.** Domain: unit tests for every operation and transition.
   Stores: driven without React. Features: rendered with stores provided. The page: e2e only.

## Guardrails

- `scripts/print-architecture-check.mjs`, run by `npm run verify`, fails when:
  - `app/print/page.tsx` has more `useState`, `useEffect`, `useRef` or lines than its budget, or
    `PrintDeck` / `PageRail` have more lines than theirs. Budgets only go down: the PR that moves
    state out lowers them in the same commit (a ratchet).
  - `PrintDeck`, `PageRail` or `PrintConfigPanel` take more props than today (95, 64, 50). Each has
    one caller, and most of their props are handed down from the page through a pane. New work
    (Studio's included) reads the stores it needs inside them, or in a child, instead of adding a
    prop; a prop that moves to a store lowers the budget in the same commit.
  - Raised once: `PrintDeck` 2440 to 2442 (2026-12-08), for the editor-key fix. The deck element is
    `PrintDeck`'s own, so the capture handler has to be attached there. The behaviour lives in
    `lib/caretKeys.ts`, and the deck gets only the import and the attribute.
  - a domain module imports React, Firebase, the DOM or app code, or a feature imports another
    feature's internals.
- CLAUDE.md says where new print-page code goes.

## How we get there

Each step ships on its own, keeps behaviour identical, and lands with the tests named. Order follows
risk and what each unblocks; the roadmap tracks status.

| Step | What | Safety net |
|---|---|---|
| 0 | Guardrails (the check above, CLAUDE.md rule); this document | Nothing customer-facing |
| 1 | `lib/access` + `Access` (P-1) | Characterization table of every purchase combination, browser and server agree |
| 2 | `lib/book/identity.ts` + `BookSession` (A-1): shadow, then switch, then delete the refs | Transition tests; `lib/printPageSave.test.tsx`; shadow-mode disagreement event for a few days |
| 3 | `lib/render` (A-4) | Harness sweep, `cardExport` tests, cookbook PDF comparison |
| 4 | `Toasts` (A-12) and `Output` | Existing print recordings replay; download and export tests |
| 5 | `lib/book/document.ts` + `BookStore`: settings first, then content and undo | Characterization tests of each edit and undo before moving it; working-copy keys and shapes byte-compared |
| 6 | `Workflows` (A-2), the ones with bug history first | One test per intent, including surviving a redirect |
| 7 | Features read stores (A-3): deck, rail, config lose their prop lists; UI state moves with them | Component tests with stores provided; e2e |
| 8 | The page is a composition root; budgets at their floor | e2e, real-device print checks |

All of these steps have shipped except step 2's switch (Release 5, see "Where it stands"). Studio's
features are built in their owners from the start.
