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

### 1. Monitoring and alerts (priority 1)

**Scope:** the `afleetw-sys/recipeprinter-monitor` repository, `scripts/reliability-report.mjs`,
`scripts/pricing-report.mjs`, `docs/post-release-evaluation.md`, `docs/reliability-monitoring.md`.
CookPilot's Cloud Monitoring alerts belong to workstream 5.

**State:** scheduled runs are green but check nothing: `POSTHOG_PERSONAL_API_KEY` isn't a secret, so
reliability SKIPs; GitHub ran the "hourly" schedule 2 to 3 times a day; the purchase check reads
RevenueCat's "current" offering, not Studio's. The fix is built on monitor branch
`claude/monitor-gaps` (`6c5ca47`, `68b3929`, worktree `../rp-monitor-gaps`): missing secrets fail,
healthchecks.io heartbeats (which also catch a run GitHub skipped), an `alert-test` mode, and the
purchase check over offerings `pro`, `plans_2027`, `gift_2027`, `gift`, `cookbook`.

**Needs Amelia (about 10 minutes):**
1. The PostHog key as a monitor secret. In the main checkout run
   `grep '^POSTHOG_PERSONAL_API_KEY=' .env.local | cut -d= -f2- | tr -d '"' | gh secret set POSTHOG_PERSONAL_API_KEY --repo afleetw-sys/recipeprinter-monitor`
2. healthchecks.io: check "daily" (period 1 day, grace 6 h) and check "reliability" (period 1 h,
   grace 2 h), alerts to your email. Then `gh secret set HEALTHCHECK_PING_URL --repo afleetw-sys/recipeprinter-monitor`
   and `gh secret set HEALTHCHECK_RELIABILITY_PING_URL --repo afleetw-sys/recipeprinter-monitor`,
   pasting each check's ping URL when asked.
3. Confirm the two test emails arrive (step below).

**Proceeds without Amelia, once those secrets exist:** open `claude/monitor-gaps`'s PR (the branch is pushed);
`gh workflow run reliability --repo afleetw-sys/recipeprinter-monitor --ref claude/monitor-gaps -f mode=alert-test`;
`gh workflow run daily --repo afleetw-sys/recipeprinter-monitor --ref claude/monitor-gaps` (its
purchase job reads the real offerings, read-only); merge after both behave; then confirm the next
scheduled runs ping healthchecks.io. Release A's analytics (row 36) add the events the reports read.

**Done when:** a deliberately failed run emails Amelia from both GitHub and healthchecks.io, a skipped
hourly run raises a healthchecks.io alert, and the purchase check passes against live offerings.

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

**Scope:** roadmap rows 34 to 37, 40, 49. **Release A is live** (PR 547, `716b76da`, 2026-12-14
16:23 UTC): production guard, G1 outage fix, analytics, staging-token doc. **Release B is PR 550**
(`claude/release-b-2026-12-14`, stale-build recovery, verify green).

**Proceeds without Amelia:** release A's 2-hour report (`node scripts/reliability-report.mjs 1`,
`node scripts/pricing-report.mjs 1`, about 18:25 UTC) and next-day report; if clean, merge PR 550
(re-verify if production moved), then its reports. The flaky settings-panel e2e (row 49), as a fix.

**Needs Amelia:** Skew Protection (row 38); the customer cancel before 2026-12-19 12:44 ET (row 39).

**Done when:** releases A and B have their reports recorded, the uncaught "reading 'call'" errors
fall after release B, and row 49 is fixed.

### 4. Release 5 (PR 501, one owner for book identity)

**Scope:** roadmap row 8; `claude/release-5-identity-switch`, worktree
`recipeprinter/.claude/worktrees/release-5-identity-e66145`.

**Why it waited, and why the date no longer matters:** PR 509 put a shadow of the new identity model
beside the old save path in production, reporting `book_identity_anomaly` whenever the two disagree.
The switch was to wait until that report had stayed quiet for a week (to 2026-12-16 22:19 ET). That
was an evidence gate, not a release slot, and Amelia approved releasing once it held (2026-12-10). On
2026-12-14 the evidence is: **0 anomalies in 498 book sessions from 89 people** since PR 509 went live
(PostHog, read-only). The remaining gate is the work itself, not the calendar:

1. rebase onto production after release B (it conflicts today in `app/print/state/saveActions.ts`,
   `lib/printSaveWrite.ts` and its test);
2. `npm run verify` and CI green;
3. a staging rehearsal on seeded multi-device books (switching books, a conflict, reload);
4. anomalies still 0.

**Proceeds without Amelia** once those hold (previously approved). Ship alone; 2-hour and next-day
reports.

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

**Proceeds without Amelia:** G9 (the debug inbox floods during an AI outage), with a test; R1 events;
R2/R3 after parser release 3. **Needs Amelia:** whether to forward the client IP to CookPilot
(row 42); whether to turn `METER_TICKETS` on.

### 7. Environments, staging and the repository

**Scope:** `docs/environments.md`, the staging branch and project, the shared staging test setup
(T1/T2, row 41), the main checkout's drift (row 46), worktree hygiene (row 22), staging re-sync
(row 47), the backup-restore drill (row 3).

**Proceeds without Amelia:** re-sync `origin/staging` with production; the backup-restore drill on
staging; turning the worktree inventory (roadmap) into a list of archive candidates.
Moving the main checkout onto production (roadmap row 46's steps; everything is already on backup
branches) once no session has it as its folder.
**Needs Amelia:** deleting any worktree or branch, including the main checkout's backup branches.

### 8. Product work in flight

Feature work owned by whoever Amelia starts it with. Each has a roadmap row or a branch:
PR 545; `claude/photo-unavailable-crown` (started 2026-12-14, unpushed); the pricing announcement
(row 32); partner terms (row 23); custom layouts (`claude/layout-poc`); recipe collections
(`claude/recipe-collections`); gifts; 3×5 cards (`claude/card-3x5`). A feature session reads this
file's approval rules and doesn't touch workstreams 1 to 7's files without adding a row.
