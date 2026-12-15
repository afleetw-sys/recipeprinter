# Workstreams, ownership and approvals

How engineering work on RecipePrinter and its shared parser (CookPilot) is divided, who may decide
what, and how any session picks up a piece of work from the repository alone. No workstream depends on
a particular Claude conversation staying open: everything a session needs is in this file, the
roadmap and the documents each brief names.

- **What is open:** [engineering-roadmap.md](engineering-roadmap.md), "Where everything stands" and
  the closeout checklist. **Parser work:** CookPilot `Documentation/PARSER_ROADMAP.md` (§0 state, §4.1
  owner tracker, §4.2 release order). **OpenAI spend and keys:** CookPilot
  `Documentation/OPENAI_SPEND.md`.
- **Written:** 2026-12-14, from the consolidation of that day's sessions. Keep it current: when a
  workstream's state changes, update its brief in the same PR as the work.

---

## Standing approval rules (Amelia, 2026-12-14)

Amelia doesn't approve routine merges, staging deploys or work she has already approved one by one.
These rules replace "merging is Amelia's call, PR by PR" (CLAUDE.md before 2026-12-14) and the
calendar rules withdrawn on 2026-12-09.

| | Proceeds without asking (report after) | Needs Amelia |
|---|---|---|
| **Git** | Commit, push branches, open and update PRs, rebase, resolve conflicts | Force-push to a shared branch; rewriting history; deleting branches or worktrees |
| **RecipePrinter production** (merging into `claude/wizardly-brahmagupta-w9htl1` deploys) | Merging a PR that is a fix, previously approved work, docs or tooling, when `npm run verify` and CI are green, its staging check is done if it touches sign-in, purchases, print or stored data, and no other release is mid-deploy. Then the 2-hour report (`docs/post-release-evaluation.md`) and a revert if it's red | A new feature or redesign nobody approved yet; customer-facing copy or design direction; pricing, plans or checkout behaviour; anything whose gate isn't green |
| **CookPilot** (merging into `main` deploys nothing) | Merging docs, tooling and reviewed PRs once their tests pass. Staging deploys (`scripts/deploy-staging.sh`, `parser-release-check.sh --staging`) | — |
| **CookPilot production deploys** | A release Amelia has approved deploys once its release check, staging run and §1.4 gates pass, from the deploy clone `~/Desktop/CookPilot-deploy` (PARSER_ROADMAP §1). The production guard still asks on this Mac; that prompt is the confirmation, not a new review | A release she hasn't approved; the M6 to M8 checks only a real phone gives (photo, PDF, cookbook print) when the release changes those paths |
| **Configuration, data, money** | Read-only production reads that the production guard allows (PostHog HogQL, logs, `gcloud ... describe/list`) | Credentials, keys, secrets, IAM; Vercel, Firebase, RevenueCat, Stripe and OpenAI settings; Firestore rules and index deploys to production; deleting data, functions or storage; purchases and refunds; customer emails and announcements |

Never, whatever the approval: production imports from a script (they bill ScraperAPI and OpenAI),
loading recipeprinter.com in a browser, reading production secrets for local runs, and turning off
or working around the production guard (`docs/production-guard.md`).

**Approved implementation work, as of 2026-12-14** (proceeds through its gates with no further
approval): RecipePrinter release A and B (roadmap rows 34 to 37, 41), PR 545, the monitor branch
(row 9), Release 5 / PR 501 (row 8, approved 2026-12-10 once its evidence gate holds), CookPilot
release 2c (approved 2026-12-14), 2a and 3 (PARSER_ROADMAP §4.2), PR 20.

## How a session picks up work

1. Read this file, then the roadmap's "Where everything stands". Pick **one** workstream.
2. **Claim it in the repository, not in a conversation:** check `gh pr list`, the workstream's
   branches below, and `git worktree list` for work already under way. If a branch exists, continue
   it rather than starting another.
3. Work in a fresh worktree from production (RecipePrinter) or `origin/main` (CookPilot). Never in the
   main checkout: it has drifted (roadmap row 46).
4. Before stopping, update the workstream's brief and the roadmap row: state, branch, commit, what's
   next. That record, not a handoff file, is what the next session reads.
5. If the work belongs to another workstream, add a roadmap row or a line in that brief. Don't do it.

**Starting a session on a workstream.** Open it in the RecipePrinter repository (CookPilot for
workstream 5) with:

> You own workstream N of `docs/workstreams.md`. Read it from production
> (`git fetch && git show origin/claude/wizardly-brahmagupta-w9htl1:docs/workstreams.md`), then the
> roadmap's "Where everything stands" and the rows your brief names. Work in a fresh worktree, under
> the standing approval rules, and keep the brief and rows current as you merge, deploy and verify.
> Start with: [the brief's next step].

---

## The workstreams

Each brief: scope, where its work is, what can proceed now, what is blocked, and what needs Amelia.
Priority order is the order below.

### 1. Monitoring and alerts (complete 2026-12-14)

**Scope:** the `afleetw-sys/recipeprinter-monitor` repository, `scripts/reliability-report.mjs`,
`scripts/pricing-report.mjs`, `docs/post-release-evaluation.md`, `docs/reliability-monitoring.md`.
CookPilot's Cloud Monitoring alerts belong to workstream 5.

**State (2026-12-14, monitor PR #1 merged):** `daily` (12:00 UTC: export, import, sign-in, purchase
over offerings `pro`, `plans_2027`, `gift_2027`, `gift`, `cookbook`) and `reliability` (12:40 UTC,
mode `daily`: every PostHog signal over the last 25 hours). Any missing secret fails the run, and a
red run is the alert (GitHub emails Amelia). Hourly runs and healthchecks.io heartbeats were built
and dropped: Amelia's call, sized to the product. A skipped day is covered by the next day's run.

**Proceeds without Amelia:** when a run goes red, find the cause (`node scripts/reliability-report.mjs 1`)
and hand it to the workstream that owns it; tune a signal's threshold in `checks/reliability.mjs` when
`replay 30` shows it is noise, never to silence a real failure.

**Needs Amelia:** nothing routine. After any change to secrets or notification settings, run
`gh workflow run reliability --repo afleetw-sys/recipeprinter-monitor -f mode=alert-test` and she
confirms the email arrives.

**Done (2026-12-14).** Monitoring is not an ongoing engineering project (Amelia, 2026-12-14): no new
alerts, checks or monitoring changes. Revisit only when the current setup demonstrably fails to catch
a meaningful problem. What stays routine: a red run's cause goes to the workstream that owns it.

Event alerts that don't wait for the daily run are listed in roadmap row 51 (CookPilot's Google Cloud
alerts). The one further alert considered there is deferred, not open work.

### 2. Production credential safeguards (priority 1)

**Scope:** both repositories and this Mac. Plan and runbook: CookPilot `OPENAI_SPEND.md` §5; roadmap
rows 22, 31, 43; `docs/production-guard.md`; `docs/environments.md`.

**State:** the Claude Code production guard is live on this Mac (source on `claude/production-guard`,
row 34). OpenAI limits and alerts are set; the Development OpenAI project exists with no key. Still
possible today: a script reading production secrets through the SDK, the main checkout's `.env.local`
holding production values, and 4 production admin key files on disk.

**Needs Amelia, in this order:**
1. Create the key in the OpenAI "Development (evals and scripts)" project, store it in the Keychain,
   and put it in the RecipePrinter `.env.local` files as `OPENAI_API_KEY` (sessions can't read those
   files, by design). Then revoke "Test for custom design".
2. Approve the Google Cloud IAM deny on tagged production secrets (`OPENAI_SPEND.md` §5) and grant
   yourself `roles/iam.denyAdmin` for the change; a session applies and verifies it, then you remove
   the role.
3. Point the main checkout's `.env.local` at staging (`docs/environments.md`). Production values live
   in Vercel and Secret Manager; nothing local needs them.
4. Revoke or move the 4 admin key files (row 22) into a password manager.
5. With release 2c's deploy: the restricted production OpenAI key and the parser-secret rotation
   (`OPENAI_SPEND.md` §5 step 4), then revoke "Recipe App".

**Proceeds without Amelia:** applying step 2 once approved; verifying that a session is refused a
production secret (`gcloud secrets versions access` must fail); pointing CookPilot's live corpus tests
at staging (they read the production parser secret today; workstream 5).

**Done when:** a session on this Mac can't read a production secret or key without Amelia, enforced
by IAM, and no local file holds a production credential.

### 3. RecipePrinter post-release fixes (releases A and B)

**Scope:** roadmap rows 34 to 37, 40, 49, 50. **Release A** (PR 547, `716b76da`, 2026-12-14 16:23 UTC):
live and healthy at its 2-hour report. **Release B** (PR 550, `e5c0a9b4`, 18:43 UTC): live. Also
live: the settings-panel e2e fix (PR 552) and the dropped-connection fix (PR 554).

**Proceeds without Amelia:** release B's 2-hour report (`node scripts/reliability-report.mjs 1`, about
20:45 UTC) and next-day check that the uncaught "reading 'call'" errors fall.

**Needs Amelia:** Skew Protection (row 38); the customer cancel before 2026-12-19 12:44 ET (row 39).

**Done when:** release B's reports are recorded and the "reading 'call'" errors have fallen.

### 4. Release 5 (PR 501, one owner for book identity)

**Scope:** roadmap row 8; `claude/release-5-identity-switch` (PR 501).

**Done 2026-12-14: PR 501 is live and its 2-hour report is clean.** Merged `b577931e` 20:44 UTC; Vercel refused that build (daily build limit), so it went live with PR 558 on top, `a62e6bef`, at 20:57 UTC (the live `/print` chunk carries `saveTargetFor`, checked with curl). Below is what came first. The switch was to wait for a
week of a quiet shadow report (`book_identity_anomaly`, PR 509); that was an evidence gate, not a
release slot, and Amelia approved releasing once it held (2026-12-10).

1. **Rebased** onto production `92cafa36`: PR 501 head is now `1da6ec3a` (was `97b3fc7d`). The
   conflicts with PR 525 and later save fixes kept production's behaviour (no first-save toast, no
   `quietFirstSave`); the write reads `attachedId()` and reports `noteSaved(id, revision, ownerUid)`.
   Every production test kept.
2. **`npm run verify` green** (262 files, 2,069 tests); CI on PR 501.
3. **Staging rehearsal passed** on `staging` `6defe4cb` (production + 501): one account, two tabs on
   one cookbook. A stale tab's save raised "Newer version found"; overwrite (Cancel) landed on the same
   book, and the other tab's load-that-version (OK) took it; reload reattached to the same book; switching
   to another book and back saved only to the book in front. Revisions 3 to 9 on one document, the
   other book untouched, no duplicate books, no console errors. Done in Amelia's staging account in
   Chrome on a new test cookbook, not on the seeded books: the parser-release account's password is in
   the Keychain, and staging's Vercel protection blocks a script browser.
4. **Anomalies still 0:** none since PR 509 went live, none in the last day (PostHog, read-only).

5. **Released alone after release B's clean 2-hour report.** 501's 2-hour report (23:00 UTC,
   `reliability-report 1` plus reads from 20:57 UTC): 0 failed saves, downloads, crash screens;
   0 uncaught errors since the deploy (1 in the day, before it, vs 4); 0 `book_identity_anomaly`
   since the deploy and since PR 509; 104 `/print` events from 9 people after it. 2 device backups
   failed, both from one signed-out Android in-app WebView at 21:03 UTC with a 0 KB draft: storage
   unavailable there, not quota, and not code 501 touches.

**Next:** the next-day report (`node scripts/reliability-report.mjs 1` and the anomaly count) on
2026-12-15, then row 8's week of `book_identity_anomaly` at zero and the 7-day report.

### 5. Parser (CookPilot)

**Scope:** CookPilot `functions/src/recipe/`, the parser functions, `PARSER_ROADMAP.md`,
`OPENAI_SPEND.md`, Cloud Monitoring alerts in cookpilot-bbecb, T3 to T8 of PARSER_ROADMAP §1.4.2.

**State (2026-12-14):** release 1 is in production (bundle `870f8dd2`, 15:00 UTC). Open PRs: #16
(phase 1 handoff, records the deploy), #19 (spend docs; includes #16 and is reconciled with the live
settings), #17 (2a security), #18 (3, draft), #20 (staging live tier). Release 2c is `614e992` on
`claude/ai-cost-protection`, pushed 2026-12-14, no PR yet.

**Proceeds without Amelia:** merging #16, then #19, then #20 (docs and tooling; #17, #18 and #20
rebase onto the roadmap afterwards); the 48-hour check of release 1 (2026-12-16, RecipePrinter
PostHog, read-only) and the 7-day check (2026-12-21), recorded in §1.7; finishing 2c (open its PR, rebase
against #18, full jest, staging, release check) and 2a and 3 through staging. Production deploys of
2a, 2c and 3 once their gates pass (approved releases). 2c and 3 touch the same files, so one merges,
then the other rebases.

**Needs Amelia:** the M6 to M8 phone checks when a release changes photo, PDF or print paths; 2c's
production step pairs with the credential rotation (workstream 2, step 5); `firebase functions:delete
callOpenAI` after 2c ships (destructive); the PARSER_ROADMAP §4.1 owner tracker (O1 to O4, O8, O12).

### 6. RecipePrinter and parser integration

**Scope:** RecipePrinter's side of parser contracts: `app/api/parse/route.ts`, `lib/parser.ts`,
`lib/importFailureReason.ts`, the R1 to R6 adoption prompts (CookPilot
`RECIPEPRINTER_SESSION_PROMPTS.md`), roadmap row 42.

**State (2026-12-15, 01:15 UTC):**
- **Parser release 3 adoption (R7): live.** PR 562 (`9fa24976`), production since 2026-12-14 23:01 UTC.
  PR 561 went live 2 minutes later (23:03), so the report window holds both.
  - A partial import lands and says once what's missing and where the rest may be. `completeness` is
    never stored; `recipe_imported` carries `completeness`, `completenessMissing` and `completenessHint`.
  - `recipe-in-video` / `recipe-in-photos` offer "Import a screenshot"; `login-required`,
    `recipe-by-message` and `recipe-in-comments` offer "Paste the recipe". `ai-unavailable` shows our
    generic sentence; the reason stays on `recipe_import_failed`.
  - 2-hour report (23:01 to 01:01 UTC): 0 failed downloads, saves or crash screens; 1 uncaught error
    (3 the day before); 2 device-backup failures from one person (0 before). Imports: 9 started, 9 landed, 0
    failed (the 2 hours before: 5, 4, 1); all 9 carried `completeness: "complete"`.
- **G9: PR 564.** `ai-unavailable` and `ai-busy` failures stay out of the debug inbox, still counted
  on the event; test `lib/outageDebugInbox.test.ts`, written first. Checked against 2c's answer shapes
  (CookPilot main bf1f4dd: `resource-exhausted`/429 and `unavailable`/503); `ai-busy` is only thrown
  for photos and AI edits. Merges after 562's report, then its own 2-hour report.
- **Queue after G9** (Next actions row 23; Amelia 2026-12-15: this session owns RP's side of the
  prompts in CookPilot `Documentation/RECIPEPRINTER_SESSION_PROMPTS.md`, the CookPilot session owns the
  parser roadmap; coordinate only through the roadmaps and `RECIPEPRINTER_CONTRACT_PROPOSAL.md`):
  1. R1 events: PR 568 (`fileKind`/`pageCount`, image `recipe_import_corrected`, `parserVersion`).
  2. R2 with R3: `category`/`final`, `details.vendor`/`status`, paste with `followLinks: false`.
  3. R4 fractions, then R6 `line` at original scale.
  4. R5: reply in `RECIPEPRINTER_CONTRACT_PROPOSAL.md` first; no code until both sides agree.
  One release each (R2 and R3 together), each with its 2-hour report. AI outages stay generic to customers.

**Proceeds without Amelia:** the above; R1 to R4 and R6 (release 3 is what makes `final` honest).
**Needs Amelia:** whether to forward the client IP to CookPilot (row 42); whether to turn
`METER_TICKETS` on.

### 7. Environments, staging and the repository

**Scope:** `docs/environments.md`, the staging branch and project, the shared staging test setup
(T1/T2, row 41), the main checkout's drift (row 46), worktree hygiene (row 22), staging re-sync
(row 47), the backup-restore drill (row 3).

**Proceeds without Amelia:** re-sync `origin/staging` with production; the backup-restore drill on
staging; turning the worktree inventory (roadmap) into a list of archive candidates.
Moving the main checkout onto production (roadmap row 46's steps; everything is already on backup
branches) once no session has it as its folder.
**Needs Amelia:** deleting any worktree or branch, including the main checkout's backup branches.

**Done 2026-12-14:** `npm run seed:staging` writes a book past one document the way the app saves it
(`content/part-0` … `part-3`, parent at `contentVersion: 3`), then reads every book back. Re-run
against staging: all six seed books whole in the parser-release account, the nearly full one at
2,024 recipes. The backup-restore drill passed on staging (roadmap row 3, firestore-recovery.md).

### 8. Product work in flight

Feature work owned by whoever Amelia starts it with. Each has a roadmap row or a branch:
PR 545; `claude/photo-unavailable-crown` (started 2026-12-14, unpushed); the pricing announcement
(row 32); partner terms (row 23); custom layouts (`claude/layout-poc`); recipe collections
(`claude/recipe-collections`); gifts; 3×5 cards (`claude/card-3x5`). A feature session reads this
file's approval rules and doesn't touch workstreams 1 to 7's files without adding a row.
