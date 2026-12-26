# RecipePrinter engineering roadmap

The one maintained list of engineering work: what is open, what is done, and why each item sits
where it does. Every audit feeds this file instead of starting a new list.

- **Started:** 2026-12-06, reconciling `docs/audit-2026-10-13.md`, `audit-2026-11-02.md`,
  `audit-2026-11-12.md`, `audit-2026-11-30.md`, `audit-status.md` and the two architecture audits
  of 2026-12-06 (static review, then measurement).
- **How to keep it:** change an item's status in place and add the commit. New findings go in the
  right section with where they came from. Don't delete finished items; move them to "Done" so the
  reasoning stays findable. The older audit files are history; this file is the current state.
- **No seasonal freeze (Amelia, 2026-12-07).** Work is ordered by customer impact, risk, effort and
  how well it can be tested, not by the calendar. The 2026-12-06 holiday rule is withdrawn.
- **Release rules (Amelia, 2026-12-09):** no fixed cadence. The earlier rules (one print-page change
  at a time with a 24-hour wait, risky switches Monday to Wednesday mornings) were withdrawn as
  arbitrary. Each release is judged on what it changes: a staging rehearsal and Amelia's phone check
  when it touches sign-in, purchases or print; the reliability report about 2 hours after; Vercel's
  one-click rollback as the safety net. Related PRs merge within minutes of each other so they make
  one deploy; a risky change goes alone, so a regression has one cause and one revert. Changes to
  stored data ship readers first and state their data rollback (CLAUDE.md).

Status words: **Wave 1 / 2 / 3** (scheduled, see "Now"), **Done**, **Later** (deliberately after the waves), **Watch** (waiting on a
measured trigger), **Decided** (a product decision closed it), **Leave** (measured and fine).

---


## Where everything stands (consolidated 2026-12-14)

Reconciled on 2026-12-14 from that day's session handoffs (kept outside git in
`~/Desktop/engineering-handoff-2026-12-14/`), checked against git, GitHub, deploy tags, Cloud Run, the
monitor's secrets and production data (read-only). **Who does what, and the standing approval rules:
[workstreams.md](workstreams.md).** Open RecipePrinter items stay in the closeout checklist below
(rows 34 to 47 are new). Parser work stays in CookPilot's `Documentation/PARSER_ROADMAP.md`, the single
source of truth for the parser, linked here and not copied.

### Next actions

**Ready** means it proceeds now under the standing rules, with no approval. Workstream numbers are
[workstreams.md](workstreams.md)'s.

| # | Action | WS | State |
|---|---|---|---|
| 1 | ~~Monitor secrets~~ | 1 | **Done** 2026-12-14: PostHog key set by Amelia; healthchecks.io dropped (her call: hourly runs and a heartbeat service are more than this product needs) |
| 2 | ~~Monitor PR~~ (monitor #1) | 1 | **Done** 2026-12-14: merged; reliability once a day over every signal; branch runs passed. Amelia confirms the alert-test email arrived |
| 3 | ~~Development OpenAI key~~ | 2 | **Done** 2026-12-14: in every local env file (Keychain `openai-development`). Amelia may revoke "Test for custom design" |
| 4 | ~~IAM deny on production secrets~~ | 2 | **Dropped** 2026-12-14: Deny Admin needs an organization and `cookpilot-bbecb` has none; a no-secrets identity was declined (row 43) |
| 5 | ~~Local env files to staging; admin key files~~ | 2 | **Done** 2026-12-14: main `.env.local` holds only the dev key, worktree copies removed, PostHog key in the Keychain (PR 559); admin keys were already revoked (row 22) |
| 6 | Skew Protection on | 3 | **Needs Amelia** (one Vercel setting) |
| 7 | ~~Merge PR 545~~ | 3, 8 | **Done**: merged 2026-12-14 15:28 UTC, live `79e95129` |
| 8 | ~~RP release A~~: production guard, G1 outage fix, analytics, staging-token doc (PR 547) | 3 | **Done and healthy**: live `716b76da` 16:23 UTC; 2-hour report 18:26 UTC: 0 failed saves, downloads, crash screens; uncaught 4 (known kinds) vs 3; web vitals and plan choice arriving; a Studio purchase went through |
| 9 | ~~RP release B~~: stale-build recovery (PR 550) | 3 | **Done and healthy**: 2-hour report 20:45 UTC 2026-12-14 clean (0 failed downloads, saves, backups, crash screens; uncaught 3 vs 4). Next day: the "reading 'call'" count falls |
| 10 | PR 501: rebase onto production, verify, staging rehearsal, anomalies still 0, ship alone | 4 | **Done and healthy**: merged `b577931e` 20:44 UTC; its build hit the Vercel daily limit, so it went live with PR 558 as `a62e6bef` 20:57 UTC; 2-hour report 23:00 UTC: 0 failed saves, downloads, crash screens; 0 uncaught since the deploy; 0 `book_identity_anomaly`; 2 device backups failed from one signed-out Android WebView (storage unavailable, not 501) |
| 11 | ~~CookPilot docs merges~~ #14, #16, #19, #20 | 5 | **Done** 2026-12-14: `main` records parser release 1 and the final spending decisions. #17 and #18 rebase onto it |
| 12 | Parser release 1: 48-hour check 2026-12-16, 7-day check 2026-12-21, recorded in PARSER_ROADMAP §1.7. The 3 photo failures after its release are explained (row 50): not the parser | 5 | Ready on those dates |
| 13 | Release 2c, AI cost protection (CookPilot #23) | 5, 2 | **Live** 2026-12-15 00:25 UTC (parser; function groups after). `RECIPEPRINTER_PARSER_SECRET_NEXT` created in both projects; TTL on `aiSpend.expiresAt` set. **Open, Amelia:** the restricted production OpenAI key, then the Vercel parser-secret switch and retiring the old values ("Rotating the production OpenAI key" below) |
| 14 | ~~Releases 2a and 3~~ | 5 | **Live** 2026-12-14, production checks passed (14/14). 2a's cold-start check with the 48-hour checks on 2026-12-16. RP side of 3 is PR 562 (live 23:01 UTC) |
| 15 | ~~Customer cancel before 2026-12-19 12:44 ET~~ (row 39) | — | **Done**: RevenueCat cancellation (developer-initiated) 2026-12-18 20:28 ET |
| 16 | ~~Re-sync `origin/staging` with production~~ (row 47) | 7 | **Done**: staging holds every production commit (checked 18:45 UTC 2026-12-14) |
| 17 | G9 debug inbox during an AI outage (row 42) | 6 | **Done**: PR 564, live 2026-12-15 01:22 UTC, 2-hour report clean |
| 18 | ~~Backup-restore drill~~ (row 3) | 7 | **Done** 2026-12-14: restored in about 9 minutes on staging (PR 563); production has daily backups 12-10 to 12-14, all READY. Seed script fixed |
| 19 | Pricing announcement, partner terms text, replay vs privacy page, real-iPhone first-print check | 8 | **Needs Amelia** (rows 32, 23, 30, 10) |
| 20 | Main checkout onto production, nothing lost (row 46 has the steps) | 7 | Ready once no session has the main checkout as its folder (8 did on 2026-12-14; closing the old conversations clears it) |
| 21 | ~~Flaky WebKit e2e~~ (row 49) | 3 | **Done** 2026-12-14 |
| 22 | ~~Outage alerts~~ (row 51) | 1 | **Closed, deferred** (Amelia, 2026-12-14): not open work; see row 51 |
| 23 | RP side of the parser contract, CookPilot `RECIPEPRINTER_SESSION_PROMPTS.md`: **R1 first** (import events: `fileKind`, image corrections, `parserVersion`), then R2+R3 (`category`/`final`, `details`, `followLinks`), R4 fractions, R6 ingredient `line`; R5 is a proposal agreed in `RECIPEPRINTER_CONTRACT_PROPOSAL.md` before code. R7 done (PR 562). All CookPilot prerequisites live since release 1 | 6 | **Done except R5**: R1 PR 568 (13:59 UTC), R4 PR 571, R6 PR 572, R2+R3 PR 570 (14:44 UTC), all live 2026-12-15. R5 answered in cookpilot#27, waits for the CookPilot side. Delete `bucketFor`/`MISSING_PAGE` after 2026-12-22 |
| 24 | Integrity audit 2026-12-16: releases A to F (rows 54 to 72). A first (in progress 2026-12-17); then B and C in parallel (different files and repositories), D's benchmark once staging is current, E as its own release, F any time after A. Row 65 resolved 2026-12-16 | 3, 4, 6, 7, 8 | **Approved 2026-12-17**; A in progress |

**Independent of each other now:** 1, 3 to 6, 12 to 21 except 13's production step. **Chains:** 1 → 2; 9 →
10; 3 (+ Amelia's restricted key) → 13's production step; 11 before 13 and 14 rebase.

### State, verified 2026-12-14

| | Live | Waiting |
|---|---|---|
| **RecipePrinter production** | `e5c0a9b4` (release B, PR 550, 18:43 UTC 2026-12-14); release A (PR 547) 16:23 UTC, healthy at 2 hours; PR 554 dropped-connection fix. Studio pricing since PR 534 | PR 501 next (row 8) |
| **RecipePrinter staging** | `origin/staging` lacks production's PRs 541, 543, 544 (checked by patch) | Re-sync (row 47) |
| **CookPilot parser production** | **Release 1, deployed 2026-12-14 15:00 UTC** with Amelia's approval: bundle `870f8dd24656478c` from `main` `bfcec48`, tag `parser-deploy-2026-12-14-870f8dd24656478c`, from the deploy clone `~/Desktop/CookPilot-deploy`; `--production` check PASS. Cloud Run revision `recipeprinterparserecipefromurl-00192-fov` (verified) | `main`'s PARSER_ROADMAP still says pending until PR #16 or #19 merges: both record the deploy |
| **Monitor** | Since 2026-12-14: daily checks (export, import, sign-in, purchase over Studio's offerings) at 12:00 UTC and reliability over every PostHog signal at 12:40 UTC; a missing secret fails; a red run emails Amelia. First real run flagged `import_failed_ours` (the 12-13 outage plus action 12's photo failures) | — |
| **This Mac** | Production guard hook live. Main checkout `.env.local` holds production values; 4 admin key files on disk | WS 2 |
| **OpenAI** | Production $50 hard limit; staging $5 with a model allowlist; Development project $10 (no key); auto-reload $5 → $15, $20 cap; alerts to awinger@goodproblem.studio; Cursor and My Test Key revoked. Recorded in CookPilot PR #19 (`OPENAI_SPEND.md`, reconciled 2026-12-14) | WS 2 |
| **Staging test setup** | T1 and T2 done (row 41) | — |

### Unique work not in production (worktree inventory, 2026-12-14)

All 83 RecipePrinter and 26 CookPilot worktrees were screened by patch and line presence, then the
repository's own `unshipped` logic was run on the 29 that screening flagged. Nothing was deleted.

- **52 RecipePrinter worktrees hold nothing production lacks** (their branches shipped through PRs);
  CookPilot: 9, plus 9 whose only difference is an untracked `node_modules`. They are archive
  candidates for Amelia (row 22), not work.
- **Already tracked elsewhere, keep:** release-5 (row 8); `rp-postrelease`, `rp-staging-token-keychain`,
  `rp-roadmap-1214` (rows 34 to 37, 41); partner terms and affiliate plan in the main checkout,
  `rp-reliability` and `rp-main-rescue` (row 23); `claude/layout-poc` in `rp-recipe-fields` (custom
  layouts POC, 24 commits); `claude/recipe-collections` (flag off); `rp-printfix` iOS print probe
  (row 29, diagnostic); CookPilot 2c, #17, #18, #19, #20 (WS 5).
- **Unique and not tracked until now** (row 48): 3×5 cards (`claude/card-3x5`, 2026-10-21, 180 lines
  not in production, an uncommitted gate edit in `adoring-sammet`); `claude/photo-unavailable-crown`
  (`d4e5db90`, started 2026-12-14 by a session still at work); a 2-line copy fix on
  `claude/studio-pricing` (`5aaf9054`, "The branding upgrade names the line it removes");
  `claude/fixes-lines-and-times` and `claude/cookbook-copy-same-book` (one commit each, about half
  live); `docs/perf-audit-2026-12/` untracked in `rp-perf-audit`; `.perf-runs/` in `rp-p1` (raw
  measurement data). CookPilot: `brave-yonath` `3ae5a2d` (an unavailable Pinterest pin gets its own
  message, 2026-10-14, not in `main`), and uncommitted parser edits in `distracted-jones-3bb1d9`
  (2026-09, before the parity corpus; any value goes through `functions/src/recipe/` with a test).
- **Superseded, no action:** photo backfill plans (`rp-backfill`, `a6-backfill-prep`; backfill
  finished, row 11); `claude/studio` plan model (pricing shipped); `rp-fix-f2-n2` (N-3 shipped); the
  uncommitted edits in `rp-keep-bought-books` and `rp-deck-settled` (production has both in another
  form); `next-env.d.ts` and `tsconfig.json` churn in several worktrees; old bulk branches from the
  main checkout's lineage (`copy-voice-pass`, `gift-preview`, `organize-buy-add`, `suspicious-albattani`,
  whose `unshipped` scan timed out; the parts that matter are the partner terms, already row 23).
- **The main checkout** (row 46): 7 commits not live: the 5 partner-terms commits (row 23) and 2
  paywall commits mostly live through PR 524.

### What happened on 2026-12-13 and 14

OpenAI's prepaid credit ran out at about 22:46 ET on 2026-12-13. Photo imports failed for about an
hour, and some link imports told cooks there was no recipe. About 30% of the month's OpenAI spend, and
the burst that emptied the credit, came from Claude development sessions using **production's** OpenAI
key and parser secret (evals with `--record`, model comparisons, scripts replaying about 320 links and
54 Facebook renders against production). Two sessions found this independently with matching numbers;
nothing points to unauthorized use. Fixed: OpenAI hard limits and alerts, the guard hook. Open: the
credentials themselves (WS 2).

### Decisions to keep

- **Integrity audit 2026-12-16 approved (Amelia, 2026-12-17)** with these decisions: staging is used on purpose and judged by risk, not by paths; development and iteration are local; changes that don't need staging go straight to production after CI. Deploy checks are a free universal check, targeted area checks and the existing daily run, not the full suite each deploy. Strict branch protection, admin enforcement and Skew Protection approved, subject to confirming their configuration. Controlled production browser tests are allowed when needed: designated test accounts, analytics opted out, no customer data, no paid APIs, nothing left behind. Studio's access architecture is a regression fixed in its own release, preserving every entitlement and legacy purchase, guarding the logic and never plan names in display. Older sessions must not bypass deletion protections. Line budgets are retired. Each release ships and is validated on its own, without widening scope.
- **Approvals:** the standing rules in [workstreams.md](workstreams.md) (2026-12-14) replace
  "merging is Amelia's call, PR by PR". No fixed release cadence (2026-12-09).
- **Release 5's date was an evidence gate, not a calendar rule;** the evidence is in (row 8).
- No pricing change until at least 30 people press Continue and one renewal cycle is seen.
- The malformed-URI errors stay unresolved and aren't blamed on a third-party script.
- Testing defaults to staging; production only for tightly scoped monitoring. No bulk evals against
  production, no deliberate credit exhaustion, no production imports from scripts.
- OpenAI: production stays at $50, raised only for real customer use; conservative auto-reload
  ($5 → $15, $20 cap); all alerts to awinger@goodproblem.studio. Development sessions must not reach
  production credentials by default, enforced, not only documented.
- **Rejected or withdrawn:** the $100 production OpenAI limit; auto-reload $25 → $75 with a $150 cap;
  support@pageturnerapp.com as an alert recipient; the PostHog or ad-tag theory for the URI errors;
  B6 replay masking (PR 513); further architecture extraction (audit closed 2026-12-10).

### Conflicts found, and how each was settled

| Claim | Reality | Settled by |
|---|---|---|
| "The production parser deploy awaits you" (two handoffs) | Deployed 15:00 UTC | PR #16 records it; PR #19 includes #16 |
| PR 501 conflicts only with the new branches | It conflicts with production | Row 8: rebase after release B |
| PARSER_ROADMAP O6: auto-recharge unavailable, low-balance alert set | Auto-reload on; OpenAI has no balance alert | PR #19 (O6 rewritten) |
| PR #19 carried the $100 limit, $25 → $75 / $150 reload, support@ alerts | Withdrawn | PR #19 refreshed 2026-12-14 (`68c6e92`), withdrawn items named as withdrawn |
| PR #19's revert of a committed local settings file lived only in a temp folder | — | Pushed to the PR (`0db24d4`) |
| Two different rows called O10 (credentials in #19, deploy clone in #16) | — | Credentials renumbered O14 in #19 |
| PARSER_ROADMAP: the staging setup is still being built; owner named by session | T1/T2 done | PR #19 §1.4 and §1.4.2; owner is workstream 7, not a session |
| PARSER_ROADMAP: "never merge or deploy without the owner's approval for that action" | Superseded by the standing rules | PR #19 points at workstreams.md |
| CLAUDE.md: merging is Amelia's call, PR by PR | Superseded | This branch's CLAUDE.md |
| Roadmap intro: Monday to Wednesday and 24-hour rules | Withdrawn 2026-12-09 | Corrected at the top of this file |
| 2c described as first proposed (tickets, 10 photos/hour, card cap, retire `extractRecipe`) | Built differently, with reasons | PR #19 `OPENAI_SPEND.md` §6 and PARSER_ROADMAP 2c row |

---

### Rotating the production OpenAI key and parser secret with 2c (row 43)

Production must keep importing throughout. Order:

1. **2c gains a second accepted parser secret.** The three functions that compare
   `RECIPEPRINTER_PARSER_SECRET` (`parseRecipeFromURL.ts` twice, `recipePrinterImportMeter.ts`) also
   accept an optional `RECIPEPRINTER_PARSER_SECRET_NEXT`. A test: both values pass, any other fails.
2. **Amelia makes the new values** without either reaching a session: a restricted OpenAI key in the
   production project (model endpoints only), and a random parser secret
   (`openssl rand -hex 32 | pbcopy`). She stores each from the clipboard:
   `gcloud secrets versions add OPENAI_KEY --data-file=<(pbpaste) --project cookpilot-bbecb`, and the
   parser value as the new `RECIPEPRINTER_PARSER_SECRET_NEXT` secret.
3. **Deploy 2c** (staging first, then production from the deploy clone). Functions pick up the newest
   `OPENAI_KEY` version on deploy. Check: photo imports succeed in CookPilot logs
   (`image_parse_success`) and the daily monitor stays green.
4. **Switch Vercel:** Amelia pastes the new parser value into Vercel Production's
   `RECIPEPRINTER_PARSER_SECRET` and redeploys. Check: imports succeed, no 401s from the parser.
5. **Retire the old values:** add the new value as a version of `RECIPEPRINTER_PARSER_SECRET`, clear
   `_NEXT`, redeploy; Amelia revokes "Recipe App" in OpenAI. Check imports once more.

## Integrity audit 2026-12-16: releases A to F

A read-only architecture, scalability, reliability and performance audit of production `b164ebf8`
against the 2026-12-09 baseline ([closeout-review-2026-12.md](closeout-review-2026-12.md) §10).
Amelia's direction on the findings (2026-12-17) shapes the releases below: no broad refactor, new
work builds on what exists, and checks enforce contracts and customer outcomes rather than code
metrics. Each finding is a numbered row in the closeout checklist (rows 54 to 72). This section holds
the release plans those rows point to, and why earlier safeguards were bypassed.

**Kinds of row:** **Defect** (behaviour is wrong now, so CLAUDE.md's fix rules apply: one test,
failing first), **Regression** (an architectural decision we made and then built around),
**Preventive** (a safeguard or instrument so a class of problem can't return unseen), **Scaling** (a
limit not yet reached, with the trigger that brings it forward).

### What the audit found working, to keep

`lib/access` as data (plans, place rules, the no-loss Studio test, `cardJobParity`); the identity
model as the one owner of which book is attached (PR 501 deleted the refs); one layout engine for the
deck, browser print and both exports, with last week's card fixes landing once; one import pipeline
(`runParse` into the pure `planLanding`); one transactional book write with lost-reply handling;
heavy libraries loaded lazily and the deck and rail windowed; the production and environment guards;
typed analytics events; fixes labelled as fixes shipping with tests written first. Further `/print`
extraction stays dropped.

### Why earlier safeguards were bypassed

Traced through the commits, briefs and docs of 2026-12-09 to 16. Five causes, each with the change
that addresses it.

1. **A deferred obligation lived in prose, not in the done-when of the work that triggered it.**
   The closeout review (§8) and `docs/print-architecture.md` ("Studio is the expected one, for auth,
   access...") said Studio should route through the access store. When the review was folded into
   this checklist, row 19 kept only the mirrored-entitlement list and its test. Row 32 (pricing) had
   no architecture criterion. Studio's first commit (`98a0a184`, 2026-12-10, the day the audit closed)
   was built behind a flag "for review". Its `studioGate.ts` header records the workaround and its
   reason: "the tools' hooks run before the page has its access". Nothing in its brief asked for
   more. **Change:** a deferred architecture obligation is written as an acceptance criterion on the
   row of the work expected to pay it, or as its own row. Never as "tidy it when you're there".
2. **Escape hatches cost nothing.** `scripts/bundle-budget.mjs` allows a raise with a comment, and
   that was used eight times in eight days (437 to 506 kB), never lowered, each time with 1 kB of
   room. The `PrintDeck` line budget was met by compressing code (two statements on a line,
   `PrintDeck.tsx:70`, `:1073`) while growth moved to files nothing measures (`TextFieldToolbar`
   1,186 to 1,578 lines). **Change:** release F replaces "raise with a reason" with a rule a raise
   must satisfy (no modal or on-demand UI in first load), and the line and parameter metrics are not
   extended (see "Safeguards").
3. **The checks measured proxies, not the contracts that broke.** The architecture check counts the
   page's lines and hooks. The parity test covers card jobs only. Neither can see a plan id compared
   as a literal in 23 files, a cookbook gate that reads `hasStudioEntitlement` instead of `canUse`,
   or CookPilot's own `[pro, studio]` list. **Change:** release E adds the access contract test and
   the plan-literal check.
4. **Safety claims were stated and never checked against the live system.** `ci.yml`'s header (added
   in `bb742d95`, 2026-12-09, to justify dropping the post-merge run) says PRs must be up to date
   before merging. Branch protection has `strict: false` and `enforce_admins: false` (checked
   2026-12-16). "Its staging check is done" in the standing rules has no record behind it: #591,
   #592's final version, #593 and #595 never reached staging. CLAUDE.md's release section still says
   to wait between merges, which the 12-15 decision replaced. **Change:** release A puts each claim
   into configuration or a check, and corrects the docs that contradict each other.
5. **Staging became the design review surface.** `claude/studio-pricing` was merged into staging 41
   times on 2026-12-10 and `claude/home-subhead-compare-plans` 24 times on 2026-12-14. Each merge was
   a Vercel build. Staging drifted to 202 commits ahead of production and stopped rehearsing it.
   **Change:** release A makes a staging deploy an intentional act (one script, one build per
   rehearsal) and moves iteration to local.

Under all five sits volume: about 70 PRs in a week from parallel sessions, each with a narrow brief
and no cross-cutting review. The changes above put the contract in the place a narrow session reads:
its row, a failing check, or the configuration.

### Release A: release infrastructure (rows 54 to 58)

**Scope.**
1. **Staging reset, nothing lost (row 54).** Checked 2026-12-16 by patch, by line (`scripts/unshipped.mjs`
   on a clone of `origin/staging` `4dcc69d8`) and file by file: every branch merged into staging
   (`mobile-topbar-tabs`, `cookbook-welcome-recipes`, `outcome-led-paywalls`, `studio-pricing`,
   `preview-token`) has its files byte-identical in production. A trial merge of production into
   staging conflicts only in 7 files, where staging holds earlier iterations of the same designs. The
   5 staging-only commits are a 12-09 rehearsal and wording alignments already in production. So:
   tag `archive/staging-2026-12-16` at `4dcc69d8`, then reset `staging` to production. One build.
2. **One way onto staging (row 55).** `scripts/stage.sh <branch>...`: fetch, reset `staging` to the
   current production tip, merge the named candidates, run `env-drift-check` (this Mac has the
   logins), push. One build per rehearsal. Staging catches up with production at every rehearsal and
   spends nothing between them. `vercel.json` stays as it is (`staging: true`, `claude/**: false`):
   builds come only from that push. Development and iteration run locally (`npm run dev`, or
   `npm run dev:staging` against the staging backend). When Amelia reviews a design on her phone,
   that's one staging push per review round, never per tweak.
3. **What goes through staging is judged by risk (row 55, Amelia 2026-12-17).** No path rule
   forces it. A change earns a staging rehearsal when a mistake would be costly and CI's emulators
   can't show it: a new way of writing or deleting stored data, a purchase or entitlement change, a
   change to how Print or export behaves on real devices, sign-in, Firestore or Storage rules, or a
   CookPilot contract change. A small fix in those same areas that its tests cover fully can go
   straight to production. Copy, marketing pages, isolated UI, docs and tooling go straight to
   production after CI. Each PR says in one line whether it was staged and why, so the decision is
   on record; the reviewer, not a path match, decides when that's wrong.
4. **Merges land what was tested (row 56).** Branch protection: `strict: true` and
   `enforce_admins: true` (Amelia's settings). If GitHub offers a merge queue on this repository,
   prefer it: same guarantee, less re-running. Skew Protection on (row 38).
5. **Checks after a deploy, sized to cost (row 57, Amelia 2026-12-17).** Three layers, built on
   what exists:
   - **Universal, every production and staging deploy, free:** a workflow on this repo's
     `deployment_status` event fetches the home page, `/print`, `/export` and `/pricing`, checks each
     answers 200 from the new deployment, and fetches every script `/print`'s HTML names, so a broken
     build or missing chunk is caught in a minute. No browser, no sign-in, no Firebase, no paid API,
     no analytics (no JavaScript runs).
   - **Targeted, only when the deploy changed that area:** the same workflow compares the deployed
     commit with the previous production one and asks the monitor to run only the matching checks.
     Export paths run `export`; parser and import paths run `import`; auth paths run `signin`;
     purchase and access paths run `purchase`. Costs reviewed: `export` renders a 1-page fixture on
     the production renderer (about 10 s of an 8 GiB instance; Cloud Run starts another instance for
     a customer rather than queueing them); `import` is one supplied-HTML parse (no scraper; at most
     one small AI call); `signin` moves the monitor account's last-sign-in time; `purchase` reads
     RevenueCat configuration and sends one refused webhook call. At about 10 deploys a day, running
     all four every time would mean about 10 extra production renders and AI calls a day for checks
     whose area hadn't changed, so they don't.
   - **Comprehensive, once a day:** the monitor's existing `daily` and `reliability` runs, unchanged.
   - **Save round-trip (added to the monitor, targeted at persistence changes):** the monitor account
     writes a fixture book (parent plus content parts) through Firestore's REST API under the real
     rules, reads it back whole and deletes it. CookPilot has no Firestore trigger on that path (its
     one trigger is `recipePrinterAffiliateEvent`), so nothing else runs.
   - **Staging acceptance:** a `@acceptance` subset of the existing Playwright specs (`work-survives`,
     `conflict-reload`, `export`, `print-button`, `import` by paste), run against
     `staging.recipeprinter.com` with the App Check debug token when a change is staged. A base-URL
     and auth switch, not new tests.
   - **Controlled production browser tests (Amelia, 2026-12-17), only when a change needs one:**
     designated test accounts only; analytics opted out (`?optout` and Global Privacy Control, and
     checked that no PostHog request leaves); no customer data opened; no paid APIs (paste imports
     only, never a link or photo import, no purchases); anything created is deleted in the same run.
     The production guard still asks Amelia before each visit.
6. **Docs agree (row 58).** CLAUDE.md's release section matches the 12-15 decision and the staging
   flow above. `ci.yml`'s comment describes the real protection. CLAUDE.md
   says Scrapfly where it means the paid fetch (it says ScraperAPI).

**Dependencies.** 1 before 2. 4 and 6 are independent. Item 5's staging acceptance needs 2. Its
targeted half needs a token that lets this repository start the monitor's workflow (a credential:
Amelia creates it); the universal half needs nothing.

**Regression risks.** Strict mode re-runs CI when the base moves (about 12 minutes a time): slower
merges, not unsafe ones. A wrong reset of staging would lose work: mitigated by the archive tag and
the patch check above, repeated just before the reset. Targeted monitor runs could flake and email
noise: they are the daily checks, which have been green, and run only when their area changed.

**Acceptance.** `gh api` shows `strict: true`, `enforce_admins: true`. Staging equals production plus
the candidates of the last rehearsal. A week of Vercel builds shows no staging build without a
`stage.sh` run. Every production deploy gets the universal check within minutes; a deploy that
changed an area gets that area's monitor check; a red run emails Amelia. PRs state their staging
decision.

**Tests.** A `stage.sh` dry-run mode that prints what it would reset and merge. The save round-trip
check gets a self-check against the emulator in the monitor's own CI. The changed-area rule (paths to
monitor checks) gets a table test.

**Staging validation.** The first `stage.sh` run is itself the check: staging builds once and the
acceptance suite passes on it. **Production verification:** the first deploy after it runs the universal
check, and the first export change runs the export check. **Rollback:** configuration reverts in the GitHub and Vercel settings, the script by revert,
and the old staging comes back from `archive/staging-2026-12-16`.

### Release B: customer data safety (rows 59 to 61)

**B1, Defect (row 59): deletes are transactional and a stale session can't bring a book back.**
Today `deletePrintProject` (`lib/printProjects.ts:1007`) deletes content parts, then the parent,
with no revision check. The autosave deletes a book whose list became empty after 1.5 s without
reading the remote revision (`app/print/state/autosave.ts:157-181`), so a stale tab that empties its
own copy deletes edits another device saved since. After a delete, a stale tab's next save finds no
document, skips the conflict check (`printProjects.ts:565`) and re-creates the book at revision 1,
which the create rule allows.

- **Change:**
  - **One delete transaction.** Read the parent and compare its revision with the one the tab holds.
    On a mismatch, refuse with the usual conflict choices. On a match, delete the parent and the 17
    content ids and write a tombstone `printProjectTombstones/{projectId}` `{ deletedAt,
    lastRevision, expiresAt }`.
  - **No recreating a deleted book.** A save finding no parent checks for a tombstone first. When
    there is one, the cook is told the book was deleted on another device and offered to keep this
    copy as a new book with a new id. It is never silently recreated.
  - **The auto-delete** goes through the same transaction, so a moved revision cancels it.
- **Stored data, readers first:**
  1. **Client release:** writes tombstones in the delete transaction and honours them. Rules allow an
     owner to create a tombstone, never update it, and allow it to expire.
  2. **After a soak, the rules release, which is what stops older sessions (Amelia, 2026-12-17).**
     Rules apply to every client, whatever version it runs, so each protection is enforced there:
     - a parent's `delete` is allowed only when the same write creates its tombstone and the
       tombstone's `lastRevision` equals the stored `revision` (`existsAfter`, `getAfter`). An old
       tab's plain `deleteDoc`, or its auto-delete of a book another device changed, is refused;
     - a parent's `create` is refused when a tombstone exists, so no old tab can bring a deleted
       book back;
     - a `content/*` write needs its parent to exist after the write and no tombstone, so an old tab
       can't leave orphaned parts for a deleted book; deleting parts is allowed only alongside the
       parent's delete.
     An old tab refused this way shows its usual save or delete failure, and its device backup keeps
     its copy. Rules tests run each refusal as a client that doesn't know tombstones exist.
     The first rules step (before the client release) only allows tombstones to be created.
  - Tombstones expire through a Firestore TTL policy on `expiresAt` (90 days, a production setting
    for Amelia). Rules deploys need Amelia's go-ahead.
- **Data rollback:**
  - **Reverting the client:** deletes stop writing tombstones. Existing tombstones are read by
    nothing and expire.
  - **Reverting the rules:** recreation is possible again, as today.
  - No existing document is rewritten.
- **Tests (each failing first):**
  - `lib/printProjects.test.ts`:
    - "a delete refuses when another device saved since"
    - "a stale tab's save after a delete offers a new book and never recreates the old id"
  - `autosave` test: "emptying a stale copy never deletes the newer book"
  - Rules emulator tests:
    - create is refused with a tombstone
    - a tombstone can't be updated or deleted by the client
    - an old-style delete (no tombstone), a stale-revision delete and an orphan content write are
      each refused
  - One e2e in `conflict-reload` style: delete in one context, edit and save in the other.
- **Regression risks:** a delete that never completes on a slow line, since the transaction is
  bigger than today's parallel deletes (17 deletes plus 2 writes is well under Firestore's limits);
  "keep as new book" duplicating photos (they are shared URLs, nothing copied).
- **Staging:** two devices. Delete on one while the other edits, and the stale one reloads.
- **Production:** `project_save_failed` gains the reason `deleted_elsewhere`; 2-hour report; zero
  rise in `permission` failures after the rules release.

**B2, Preventive (row 60): autosave instrumentation, persistence issue kept open.** New event
`save_without_edit`: a save whose fingerprint differs from the loaded document's when the cook made
no edit since it opened. Edits are counted by the stores' intent actions and the deck's input events.
It carries the top-level fields that differ (names only, never content) and how the book was opened
(link, reload, device backup). It goes in the reliability report. The structural change (a baseline
taken from the loaded document rather than the first render, and treating an edit-less change as an
anomaly rather than a save) stays open as row 61 until the event has two weeks of data. It ships
only if the event shows real cases, and then with characterization tests of the save path first
(CLAUDE.md).

### Release C: import deduplication across both repositories (rows 62 to 64)

**Defect (row 62).** When the browser loses `/api/parse`'s answer (a phone dropping signal, Safari
suspending the tab, a Vercel 502/504), it does three things:
- `parseUrlLocally` reports `status: undefined` and the browser fires the paid callable
  (`lib/parser.ts:478`, `:497`).
- The route's own CookPilot call keeps running.
- `callCookPilotParser` retries a dropped connection once more (made live by PR 554).

CookPilot only logs `importId` (`parseRecipeFromURL.ts:3582`), so one import can be parsed two or
three times. Photo imports re-read every photo on the same path. CookPilot's `deadlineAt` (built,
cookpilot#12) isn't sent.

**Change.**
- **CookPilot:** a parse job record `recipePrinterParseJobs/{key}`. The key is a hash of caller
  (uid, or the server's caller id plus `importId`) and input, so different people never share one.
  It's created in a transaction as `running` with a lease. A second request with the same key:
  - **while running:** waits for that job's result, up to its own deadline, instead of parsing.
  - **once done:** returns the stored result (kept 10 minutes, TTL).
  - **after the lease has expired:** takes the job over.
  - **Applies to:** the HTTP parser, the callable and `parseRecipeFromImages`, which gains `importId`.
  - **Across instances (Amelia, 2026-12-17):** the record lives in Firestore and is claimed with a
    transaction, so two requests on different Cloud Functions instances, or arriving from different
    Vercel instances, see the same job. A waiter follows the record (a listener, or a short poll),
    never in-memory state.
  - **Retryable:** only a `final` answer (no recipe on the page, the page is gone) is kept and
    repeated. A failure that isn't final releases the record at once, so the cook's Try again parses
    afresh. A request interrupted mid-parse (an instance stopping, a timeout) leaves a lease that ends
    at its deadline; the next request takes it over. A waiter whose own deadline passes gets the
    usual retryable failure, never a cached one.
- **RecipePrinter:**
  - Every leg of one import sends the same `importId`, and `deadlineAt` from the route's clock.
  - The browser's fallback after a lost answer reuses the `importId`, so it joins the running job
    instead of starting one.
  - The free allowance (B9) stays deferred: the spend budget bounds its cost.

**Order.** CookPilot first: staging (`deploy-staging.sh`, `parser-release-check --staging`), then
production from the deploy clone on Amelia's approval. Then RecipePrinter. An RP release against an
old CookPilot behaves as today.

**Data rollback.** The job records are new, short-lived (TTL) and read only by CookPilot. Reverting
either side returns today's behaviour with nothing to clean up.

**Tests, failing first:**
- **CookPilot:**
  - "two concurrent requests with one key run one parse", with a counting stub parser
  - "a finished job answers a repeat without parsing"
  - "an expired lease is taken over"
  - "a non-final failure is not repeated: the next request parses again"
  - "two requests through separate instances run one parse" (the emulator's Firestore shared by two
    function processes)
  - "two callers with the same URL never share a result"
- **RecipePrinter:** `lib/parser.test.ts` "a lost answer's fallback carries the same import id and
  deadline".

**Regression risks.** A stuck `running` record delays an import until its lease ends (lease = the
request's deadline). A cached failure repeats: only `final` failures are cached.

**Staging.** Import a link and a photo with the network dropped mid-wait; staging logs show one parse
per import. **Production.** CookPilot logs `parse_job_joined` and `parse_job_cached`. Billed parses
per import (from the release-1 logging) fall on mobile. Import failure rate unchanged.

**Preventive (row 63): one table for failure reasons in RecipePrinter.** Reasons are translated in
about six places that have drifted (`ai-busy` is in `AI_OUTAGE_REASONS` but not in
`OUR_FAULT_REASONS`). Make one table keyed by reason (`ours`, `tryInstead`, `debugInbox`), with retry
decisions read from CookPilot's `final`. Ships with or after release C, and after `bucketFor` and
`MISSING_PAGE` go (2026-12-22, row 23). Its test asserts every reason in CookPilot's registry fixture
has a row.

### Release D: cookbook export capacity (rows 65 to 67)

**Defect (row 65), resolved 2026-12-16.** One cook (Maggie: 326 recipes, 248 of her own ~1 MB phone
photos) couldn't export. Another session found and fixed both causes the same day:
- renders timed out at "readiness" because each phone photo cost the renderer about 2 s of mozjpeg
  (CookPilot PR 32: plain JPEG encode, readiness timeout 60 to 120 s);
- iPhone Safari dropped the page's connection during the three-minute render (RecipePrinter PR 595
  with CookPilot PR 33: the page collects the finished book by export id).

The renderer revision with both (`recipeprintercookbookpdf-00026-pip`, 01:01 UTC 12-17) rendered her
book in **195 s of the 300 s limit** (248 photos, 140 MB of images), and PostHog shows
`cookbook_export_ready` and the download at 21:42 ET on iPhone Safari. Closed. What it leaves is
capacity: a real book used two-thirds of the time limit.

**Benchmark, now (row 66).** What we know: 30 successful exports in 60 days; the largest real export
is Maggie's 326 recipes with 248 phone photos at 195 s of 300 s. The largest known renders are a 288-page hardcover
(490 MB PDF) and a 359-page book. The renderer runs at 8 GiB, concurrency 1, 300 s, and was raised
from 2 GiB after a 148-recipe book ran out of memory. The save guard admits about 1,100 website
recipes. Benchmark on the **staging** renderer, which costs Cloud Run time and no paid APIs:
- **Books:** synthetic books from the staging seed at 50, 100, 250, 350, 500, 750 recipes and the
  largest book the capacity guard admits, so the benchmark covers everything a cook can build.
- **Photos:** none; one ~1 MB phone photo per recipe, and two per recipe (the measured failure driver, memory note
  "renders time out on photo SIZE"); website photos.
- **Presets:** US Letter, hardcover 8×10, coil, with a cover.
- **Runs:** 3 per cell, cold and warm.
- **Recorded:** wall time, Cloud Run peak memory, PDF size, request body bytes, success.
- **Output:** a supported envelope in `docs/cookbook-pdf-export.md`.
- **Cost guard:** staging renderer only, no `--production`, runs spaced so concurrency 1 doesn't
  queue customers' work (none on staging).

**Decision rule (row 67, Amelia 2026-12-17).** The measure is the product's own promise, not twice
the largest book so far: **any book a cook can build, they can export.**
- The envelope is compared with what the capacity guard (`lib/projectCapacity.ts`) lets a cook build,
  in recipes and in photos and photo bytes. Where a buildable book can't export within the limits,
  with margin for a slow instance (renders under 60% of the time limit and memory), the renderer
  changes (photo preparation in parallel or ahead of time, or rendering in parts and merging) become
  the next release. They are deferred only when every buildable book clears that margin.
- Until then, the reliability report shows each export's recipe and photo counts and render time
  against the limit, so a book approaching it is seen before it fails.
- **A request size cap can't strand a book.** The cookbook route's cap, the payload a book produces
  and the capacity guard come from one limits module, and a test builds the largest book the guard
  admits and asserts its export request fits the cap and Vercel's 4.5 MB request limit. If it doesn't,
  the guard comes down or the export sends less (the saved book read server-side, or a compressed
  body). Never a cap below what the guard allows.
- One event compares the preview's sheet count with the PDF's `pageCount`, so preview-to-PDF
  pagination drift becomes a number rather than a support email.

### Release E: access architecture (rows 68 and 69), Regression

**What regressed.** Studio's rules are in `lib/access/plans.ts`, but which plan an account has is
decided outside it:
- **In RecipePrinter:** about 60 hardcoded `"pro" | "studio"` sites in 23 files, including:
  - `hasProEntitlement` and `proEntitlementEndsAt` (`lib/recipePrinterPurchases.ts:242-282`)
  - `cookbookLocked = ... && !ownsStudio` (`lib/useCookbookPurchase.ts:256`)
  - `accountDownloadsEveryBook: browserHasStudio` (`useExportActions.tsx:169,208`)
  - `PlanChoice` as its own union (`lib/useProPurchase.ts:61`)
- **On the server, the same question goes through `canUse(book_download)`.**
- **In CookPilot:** it decides unlimited imports and the photo hourly limit with its own
  `[pro, studio]` (`parseRecipeFromImages.ts:119-130`), and gift and commission rules hardcode the
  pair.
- **On the page:** `studioGate` is created before the page has its access and bound during render
  (`page.tsx:301`, `:1011`). Account state is copied into the book-settings store by effects
  (`useArrivalPass.ts:61-67`).
- **Today's effect:** none, because Studio is the only plan with book downloads. Adding a plan, or
  moving a capability between plans, would split browser from server with no failing test.

**Scope (dedicated release, no pricing change):**
1. **Characterization tests first**, pinning today's answer for every ownership combination:
   - none, Pro monthly and annual, Studio monthly and annual, a promotional Studio grant alone
   - the legacy entitlements and purchase paths kept under A-6 (`legacy-compat-retained`,
     including the two accounts that buy only via `users/{uid}`)
   - a cookbook unlock, a gift credit, a partner unlock, a print pass
   
   Pinned across every gate: card job, cookbook download, book design tools, import allowance,
   branding, photo limits. Browser, server route and CookPilot rule all checked.
2. **Derive the helpers** from `PLANS` and `canUse`: `hasProEntitlement`, `proEntitlementEndsAt`,
   `ownsStudio`, `accountDownloadsEveryBook`, `PlanChoice`.
3. **Studio's gates read the existing `Access` owner** (`app/print/state/access.ts`) at call time
   instead of being late-bound. Account-derived values are derived from it, not copied by effects.
4. **A cross-repo fixture.** `lib/access/entitlementCapabilities.json` records which entitlements
   grant the capabilities CookPilot enforces (`unlimited_imports`, the photo limit, gift and
   commission eligibility). CookPilot carries a checked copy, held by a test on each side, the way
   `mirroredEntitlements.json` already is. CookPilot's `hasActiveRecipePrinterPro` reads it.

5. **Guarding against a second copy of the logic, not against plan names (Amelia, 2026-12-17).**
   Display, pricing and marketing components name plans freely. What's guarded is the decision:
   - the architecture check's import rules allow the entitlement ids
     (`RECIPEPRINTER_*_ENTITLEMENT_ID`) and `hasLiveEntitlement` only in `lib/access` and the
     purchase adapter (`lib/recipePrinterPurchases.ts`), so nothing else can read an entitlement and
     decide on it;
   - the access contract test (every ownership combination × every gate) fails if any gate, browser
     or server or CookPilot fixture, answers differently from `canUse`.
   No lint on the words "pro" or "studio".

**Customers keep everything.** No stored data changes. Entitlements and legacy purchases are only
read. The characterization table must pass unchanged before and after, and any difference is a
blocker, not a decision.

**Order.** RecipePrinter first; CookPilot's functions after, on Amelia's go-ahead.

**Rollback.** Revert either side. Nothing persisted changed.

**Regression risks.** A gate that opened before now refusing, or the reverse, for some combination
the table missed. Mitigation: the table is generated from the product of the inputs, not written by
hand.

**Staging.** Sandbox purchases of Pro and Studio on staging test accounts (never the parser-release
account), and each gate checked with each. Amelia's phone check, because this touches purchases.

**Production.**
- The monitor's purchase check.
- Card download and cookbook export failure rates.
- `pro_continue_clicked` and upgrade-dialog opens per gate unchanged over 7 days.
- If Amelia wants it, row 28's read-only comparison of old and new rules over production mirrors.

### Release F: `/print` load performance (rows 70 and 71)

**Regression (row 70).**
- **Size:** `/print` first load went from 437 kB (12-07) to a 506 kB budget (12-15).
- **Cause:** `app/print` has one `next/dynamic`, and 14 dialogs are mounted eagerly
  (`page.tsx:1494-1574`). Source maps attribute about 40 to 45 kB gzipped to modal and on-demand UI
  (upgrade and purchase, import flow, other dialogs), about two-thirds of the week's growth.
- **Real-user baseline** (PostHog `$web_vitals`, `/print`, 3 days to 2026-12-16):
  - mobile LCP p75 1.67 s and FCP 0.84 s (n=232)
  - tablet LCP 1.95 s (n=53)
  - desktop LCP 1.10 s (n=121)

**Scope.**
- Each dialog pane is loaded with `next/dynamic` and mounted only while open, with a prefetch when
  the page goes idle so the first open doesn't wait.
- The same for the import panel's secondary sources and the sale banner.
- The `/print` ceiling in `scripts/bundle-budget.mjs` is lowered by what was saved, in the same commit.
- A ceiling raise or an `ALLOWED_JUMPS` entry is allowed only when no modal or on-demand UI is in
  first load (the static-graph test).
- The line budgets on the page, `PrintDeck` and `PageRail` are removed, and the props budgets become
  review indicators (see "Existing budgets" below). The page's state counts stay.

**Acceptance.**
- `/print` first load measured lower by at least 30 kB.
- `e2e/perf.spec.ts` time to usable at 4x not worse (non-overlapping ranges rule).
- Mobile LCP and FCP p75 not worse over 7 days, compared like for like.
- Every dialog's e2e still passes, including focus traps (`dialog-focus-trap` WebKit).

**Regression risks.** A dialog opening a beat late on a slow phone (prefetch covers it); a dialog
that held state while closed losing it (check each before moving it).

**Rollback.** Revert.

**Investigate before acting (row 71):** desktop INP p75 on `/print` is 3.84 s (n=121). That is
probably the Print button: `window.print()` blocks until the dialog closes, which counts as one
interaction. Attribute it by the interaction's target before treating it as a performance problem.

### Safeguards, reviewed (row 72)

Adopted, because each enforces a contract or a customer outcome:

| Safeguard | Contract it enforces | Release |
|---|---|---|
| Strict merges (or a merge queue), `enforce_admins` | Production is exactly a tested commit | A |
| A free universal check on every deploy, area checks only when that area changed, the daily run unchanged | The build customers have serves its pages and scripts; a changed workflow still works | A |
| Staging acceptance run for changes judged risky, the decision stated on the PR | Risky changes ran their critical workflows before merge | A |
| Access contract test (every ownership combination × every gate, browser = server = CookPilot fixture) | One plan model decides access everywhere | E |
| Entitlement ids and `hasLiveEntitlement` importable only by `lib/access` and the purchase adapter (architecture check's import rules); plan names stay free for display, pricing and marketing | Entitlements are decided in one place | E |
| Persisted-key registry: every localStorage, sessionStorage and Firestore shape declared with its version and the reader for its previous version; a test fails on an undeclared key | Readers before writers (today about 81 keys in 52 modules, five naming schemes, no check) | its own small PR after B |
| One import, at most one parse, across instances (RP and CookPilot tests) | Imports never pay twice, and stay retryable | C |
| The largest book the capacity guard admits fits the export request cap (test) | A book a cook can build can be exported | D |
| Preview pages vs PDF pages, and render time against the limit, in the reliability report | What the cook previewed is what they get | D |
| First load has no modal or on-demand UI (a test over the page's static import graph) | Dialogs cost nothing until used | F |

Not adopted, because they measure code shape and reward compressing it or moving it somewhere
unmeasured: line, parameter and long-line budgets for panes and toolbars, and an `exhaustive-deps`
ratchet.

**Existing budgets (Amelia, 2026-12-17).** The line budgets on the page, `PrintDeck` and `PageRail`
are retired (approved). The rest, reviewed against what they caught:
- **The page's `useState`, `useEffect` and `useRef` counts stay a hard check.** They encode the
  contract "no state in the page", they have held for a week of heavy work (98 to 6 `useState`
  since 12-06) with no sign of gaming, and the doc gives the legitimate route (an owner, or a hook
  beside the page).
- **The props budgets (`PrintDeck` 95, `PageRail` 64, `PrintConfigPanel` 50) become review
  indicators.** A count is easily met by folding props into one object, and it says nothing about
  whether a new feature read a store, which is the actual rule. The check reports each change in the
  CI log and the PR summary for the reviewer and stops failing.
- **The bundle budget stays a hard check**, with the release F rule for raising it. **Changed
  2026-12-21 (Amelia, PR 664):** the per-page budget reset to "measured plus 1 kB" tripped on
  ordinary fixes (21 edits in 14 days, nearly all raises). It now fails a pull request that adds
  more than 3 kB to one page compared with production's last build (about one eager dialog, the
  release F mistake), plus a ceiling about 25 kB over each page as a backstop. Every page's change
  shows in the CI summary. `scripts/bundle-budget.mjs`, `.github/workflows/bundle-baseline.yml`.

E2e flakes (about 1 in 20 runs passes only on retry) are tracked in this table when they recur, not
by a new check.
## Closeout checklist (2026-12-09): the one list of what's open

**The architecture audit concluded on 2026-12-10 (Amelia).** Every remaining item is tracked work in this
table, each with an owner and a "done when". No new architecture work is planned: further extraction
was dropped (bottom rows), and the review's accepted leftovers are tidied only inside work that
already has to change them (`docs/print-architecture.md`, "Where it stands"). New findings go in this
table. They don't start a new audit.

The December closeout review ([docs/closeout-review-2026-12.md](closeout-review-2026-12.md)) checked the architecture, reliability and performance initiatives against code,
tests and production data. This list folds its findings (B1 to B12) into the work other sessions
already had in flight, so nothing is listed twice. **It replaces the release tables under "Now"**,
which stay below as history: everything in them through R2 is live (PR 500, `b9ff2e75`).

Priorities: **P0** customer data, money or privacy at risk now; **P1** finish before the initiative
closes; **P2** scheduled with the work that touches it; **Deferred** waits on a named trigger.
Every code fix has a test that failed first (CLAUDE.md). Nothing below is pushed or merged without
Amelia's say-so; each row is its own release unless it says otherwise.

| # | Pri | Item | Where it is | Owner | Depends on | Done when |
|---|---|---|---|---|---|---|
| 1 | Done | **B1** A slow save landing after another book opened wrote that book over the first | **Shipped** PR 510 (`ff2e660a`, 2026-12-09). Test: `lib/printPageSave.test.tsx`, "a save that lands after another book opened never writes that book's recipes into the first" | Claude (closeout) | none | Merged; on staging, open a book with photos uploading, switch books from the menu, and both books keep their own recipes |
| 2 | Done | **B2** A tab copy that couldn't be stored came back over a newer book on reload | **Shipped** PR 510 (`ff2e660a`), new event `working_copy_unstored`. Test: `lib/workingCopyUnrecorded.test.ts` | Claude (closeout) | ships with 1 (same branch) | Merged; `working_copy_unstored` appears in the alerts digest |
| 3 | Done | **B3** Production Firestore had no point-in-time recovery, no backups and no delete protection | **Done 2026-12-10** with Amelia's approval: PITR on (7 days), daily backups kept 14 days, delete protection on, verified. About 3 cents a month at today's 0.039 GiB. Procedure, coverage and cost: [firestore-recovery.md](firestore-recovery.md). PITR drill on synthetic staging data passed (past-time read and write-back). **Backup-restore drill passed 2026-12-14** on staging: `restore-drill`'s 12-14 backup restored into `restore-drill-from-backup` in about 9 minutes and both synthetic books read back whole (parents answered last); both drill databases deleted. Steps and timings in firestore-recovery.md. Production's backups not listed by the drill session (it stayed out of `cookpilot-bbecb`): the read-only command is in that doc | Claude, in the first attended session on or after 2026-12-11 (a scheduled run was refused because the drill creates and deletes databases) | the first daily backups | Staging `restore-drill`'s first backup restored into a new database `restore-drill-from-backup` and both synthetic books read back (wait out the "undergoing a restore" minutes); production's first backup listed; result in firestore-recovery.md's drill section; then both drill databases deleted |
| 4 | Done | **B4** The automatic duplicate sweep could permanently delete a real pre-August book | **Shipped** PR 511 (`6f4f7565`, 2026-12-09). Test changed: `lib/projectLibrary.test.ts`, "lists a book even when a newer book holds the same recipes" | Claude (closeout) | merges cleanly with PR 503 | Merged; Projects lists every account book |
| 5 | Done | **B5** A new Pro subscriber's card download was refused until the webhook mirror caught up | **Shipped** PR 512 (`0d8dd48e`, 2026-12-09); sandbox purchase rehearsal still needs Amelia. Test: `lib/cardExport.test.ts`, "waits for the mirror only when the browser believes the customer has Pro" | Claude (closeout) | none | Merged; the sandbox Pro purchase then download on staging needs Amelia (sandbox purchases)
| 6 | Rejected | **B6** Session replay recorded recipe text and the account email | **Rejected by Amelia 2026-12-10.** The masking fix (PR 513) was closed unmerged and its code deleted; it never reached staging or production. No replacement planned | Amelia | none | Closed |
| 7 | Done | **A-1 shadow signal**: a book switch reported a false anomaly, and reports deduped once per page | **Shipped** PR 509 (`3bd77c0a`, 2026-12-09 22:19 ET). The quiet week runs to 2026-12-16 | Claude (release 5) | none | Merged; the shadow week counts from its deploy |
| 8 | P1 | **A-1 switch** (saves read the identity model, then delete the refs) | **2026-12-14: live and healthy; the week of anomalies is what is left.** Merged `b577931e` 20:44 UTC, live as `a62e6bef` 20:57 UTC (the Vercel daily build limit refused 501's own build; PR 558's merge built it). 2-hour report 23:00 UTC clean: 0 failed saves, 0 uncaught since the deploy, 0 `book_identity_anomaly`. Before the merge: PR 501 rebased onto production `92cafa36` (head `1da6ec3a`; conflicts with PR 525 and later save fixes kept production's behaviour); `npm run verify` green; staging rehearsal on `6defe4cb` passed (workstreams.md, WS 4, has what was pressed); 0 `book_identity_anomaly` since PR 509 and in the last day. Earlier: evidence gate met 2026-12-14 (0 anomalies in 498 book sessions from 89 people); approved by Amelia 2026-12-10 | Claude (release 5) | 1, 7 | `book_identity_anomaly` stays at zero for the week (genuine anomalies only); `node scripts/reliability-report.mjs 7` shows no save regressions; 501 rebased onto the latest production with every check green; staging rehearsal on seeded multi-device books; merged as its own release, then a 24-hour reliability check |
| 9 | P1 | **B8** Automatic alerts for critical failures | **2026-12-14: still not running.** `gh secret list` on the monitor repo has no `POSTHOG_PERSONAL_API_KEY`; every scheduled run is green because it SKIPs, and the "hourly" schedule ran 2 to 3 times a day. Fix built, pushed 2026-12-14 (no PR yet): monitor branch `claude/monitor-gaps` (`6c5ca47`, `68b3929`, worktree `../rp-monitor-gaps`) makes missing secrets fail, adds healthchecks.io heartbeats and an `alert-test` mode, and checks offerings `pro`, `plans_2027`, `gift_2027`, `gift`, `cookbook` instead of RevenueCat's "current". Secrets go in **before** it merges. Earlier: **Pushed** to the monitor repo (`a388567`, 2026-12-10); a manual run passed its self-check and SKIPs until the `POSTHOG_PERSONAL_API_KEY` secret is added. (hourly urgent, daily digest); doc on `claude/save-safety` `ea23f9c4`. Replaying the last 30 days would have raised nothing | Amelia adds the secret; Claude pushes on her say-so | Amelia: `POSTHOG_PERSONAL_API_KEY` secret on `recipeprinter-monitor` | First scheduled run green on GitHub; a red run emails Amelia |
| 10 | P1 | **B7** iPhone printing: the Letter spill is real; the blank first page looks simulator-only | **Letter spill fixed, shipped** PR 514 (`1dd66e29`, 2026-12-10), iOS-only wider page box from recorded Safari print areas (`lib/printAreaRecordings.ts`), test `e2e/print-sizing.spec.ts` "on iPhone Safari, every Letter page fits the sheet Safari leaves for it"; pressed on 17.5, 18.0 and 26.5 (1 page per Letter recipe), Android unchanged. Rechecked on production `b9ff2e75` in the Simulator, 2026-12-09. **Blank sheet 1 on the first print after Safari launches:** iOS 17.5 4 of 4 cold, iOS 18.0 0 of 6, iOS 26.5 0 of 3. iPhone printers in the last 30 days: 81 people on iOS 18, about 20 on iOS 26 or later, none on iOS 17, so no customer impact is expected. **Letter spill:** a one-recipe Letter deck prints a near-empty second sheet on iOS 17.5, 18.0 and 26.5, cold and warm; 4x6 doesn't. Evidence: scratchpad `b7/`. **Fix in progress** on `claude/ios-letter-fit` (Amelia approved 2026-12-10): recording of Safari's printable Letter area first, then a failing test, then the fit | Claude (spill); Amelia (one real-iPhone check) | none | Spill: a recording of Safari's printable Letter area in `lib/printRecordings.ts`, a failing test, the Letter card sized to fit, pressed in the Simulator and emulator. Blank page: Amelia's real-iPhone check (open a one-recipe deck on staging /print in Safari, swipe Safari away, reopen, tap Print once, look at page 1); if clean, closed as a simulator artifact on iOS 17.5 |
| 11 | Done | **Photo previews open with a download token** (the photo authorization fix) | **Shipped** PR 508 (`ceff6fbd`, 2026-12-09); photo backfill finished and older-photo previews switched on in production 2026-12-10 (`NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED=1`, codebase-audit session) | Claude (codebase audit) | none | Merged and checked on staging |
| 12 | Done | **Staging parity**: App Check in the drift check; intentional staging differences documented | **Shipped** in the bundle PR 515 (`7a206ead`, 2026-12-09), which merged PR 507 | Claude (codebase audit) | none | Merged; drift check clean |
| 13 | Done | **Test teardown flake** (verify could fail after passing) | **Shipped** in the bundle PR 515 (`7a206ead`, 2026-12-09), which merged PR 506 | Claude (codebase audit) | none | Merged |
| 14 | Done | **Duplicate cookbooks on New cookbook** | **Shipped** PR 503 (`1cb12eb3`, 2026-12-09) | Claude (duplicate cookbooks) | none | Merged |
| 15 | Done | **Workflows and state ownership** (the agreed continuation, no new refactoring) | **Shipped** PR 502 (`a14a5f23`, 2026-12-09) | Claude (codebase audit) | none | Merged; ratchet check passes |
| 16 | Done | **Retained legacy compatibility** (A-6 closed) and this roadmap | **Shipped** in the bundle PR 515 (`7a206ead`, 2026-12-09), which merged PR 505; this roadmap follows as its own PR | Claude (closeout) | 505 before this | Both merged |
| 17 | P2 | **Small security PR**: S7 headers (`frame-ancestors`, `Permissions-Policy`, report-only CSP); `/api/gift-card` origin check and limit; signed-out `debug/failed-imports/**` uploads limited to images with a lifecycle rule (B12) | Not started | Claude | 13 | Merged after a staging check with PostHog's heatmap |
| 18 | P2 | **B11** Account deletion runbook; Storage lifecycle for failed-import photos to match the privacy page | Not started | Claude drafts; Amelia approves | none | Runbook in `docs/`; lifecycle rule deployed on her go-ahead |
| 19 | P2 | **Studio prerequisites**: derive `MIRRORED_ENTITLEMENT_IDS` and CookPilot's list from `PLAN_ENTITLEMENTS`; `activeEntitlements` covered by a test (PR 505 covers the legacy part) | Done in code 2026-12-10 on `claude/studio-pricing` (9093aa11): `lib/access/mirroredEntitlements.json` is the list, CookPilot carries a checked copy (CookPilot 3d036d5). Unpushed | Claude (Studio) | 16 | Ships with pricing Release 1 |
| 20 | Done | **Closed 2026-12-14 by the post-release evaluation** (card downloads 113 made, 0 failed in 7 days; 0 save failures since PR 525; `book_identity_anomaly` 0; import failure rate unchanged at 10.4%). The repeatable process replaces this row: `docs/post-release-evaluation.md` on `claude/analytics-gaps` (row 36). Was: Watch the combined 12-09 releases (and 12-10's 514, 516, 517): `node scripts/reliability-report.mjs 1` daily | Running. **2026-12-10:** 25 card downloads, 0 failed; 0 crash screens, 0 uncaught errors, 0 device-backup failures. The 14 `too_large` save failures in the window are the one 681-recipe book on 12-09 before A-5 went live (last at 12:09 ET; A-5 live 13:12 ET), so nothing new | Claude, each session start | none | 7 clean days (through 2026-12-16), or each red signal filed here; then row 9's alerts take over |
| 21 | P2 | The 681-recipe book that failed `too_large` 18 times on 2026-12-09, before split writes (A-5) went live at 13:12 ET | Its owner hasn't been back since | Claude (watch) | none | Their next save succeeds as a split book (`project_saved`, no `too_large`) |
| 22 | P2 | **Admin key files: closed 2026-12-14.** All four `cookpilot-bbecb` admin key files were already dead: the audit log shows Amelia deleted the keys on 2026-09-22 and 2026-10-27, and the project has no downloadable keys left, so nothing in production used them. The files went to the Trash. Worktree tidy-up stays here: about 80 RecipePrinter and 26 CookPilot worktrees, fully-live ones are archive candidates (Amelia's call) | Keys done; worktrees not started | Claude (worktree tidy-up) | none | Fully-live worktrees removed |
| 23 | P1 | **Partner terms page and affiliate/payout plan.** Partner commissions have been live since 2026-12-06 with no terms page | **Amelia approved the terms 2026-12-23** (including unclaimed earnings lapsing after 12 months and the liability cap). Terms page live since PR 694. Links partners make themselves, and 40% of an account's first year, approved 2026-12-26 (CookPilot PR 49 and PR 715, live). Stripe checked read-only the same day: RecipePrinter's sales land in Good Problem's own Stripe account; Connect isn't turned on. Payouts built 2026-12-26 and switched off (`docs/affiliate-program-plan.md` section 4, both repos `partner-payouts` branches); next a Stripe test-mode run on staging | Claude; Amelia turns on Connect | none | Terms page live; then payouts tested in Stripe test mode and approved by Amelia |
| 24 | P2 | **Purchases in PostHog: reconciling with RevenueCat.** `purchase_completed` is the checkout signal, not revenue; RevenueCat's own PostHog events are revenue truth | Carried from the main checkout's uncommitted edits into this roadmap PR (`lib/analytics.ts` comment, `docs/cookbook-unlock-webhook.md` section) | Claude (closeout) | none | Merged with the roadmap PR |
| 25 | Decided | `claude/pro-code-regular-price` f709e168: a Pro subscriber's first book with a discount code checked out at the regular book price. Unpushed since 2026-11-30 | Superseded by pricing (FROMPAPRIKA removal planned 2026-12-14; pricing reworks these offers) | Amelia, only if wanted before 12-14 | pricing | Dropped with pricing, or shipped on Amelia's say-so |
| 26 | Done | **Deployed 2026-12-14**: 6206020 is on CookPilot `main` and went to production in parser release 1 (row 45). Was: **CookPilot 6206020 (CP-PARSER-121)**, pushed, not deployed; parser functions last deployed 2026-12-08 19:58 ET | Waiting in the Debuginbox session | **Amelia's deploy go-ahead** | none | Deployed on its own, never bundled into an unrelated functions deploy |
| 27 | Done | **Staging behind production** | **Done 2026-12-10**: `origin/staging` (`e8f39e28`) holds every production commit | Claude (closeout) | the queue | Done |
| 28 | Amelia | **R1's production entitlement comparison**: a read-only check that the new purchase rule (`lib/access`) gives every real account the same access as the old rule, over production purchase records. **Never run.** R1 shipped in PR 500 (2026-12-09) on the parity test (`cardJobParity.test.ts`), staging sandbox purchases and the monitor's purchase check. Since then, card downloads haven't failed (0 of 60 in 7 days, 0 of 25 on 12-10). The old release checklist doc (5MBt633tJavY9AnZjbJfAC) is superseded by this table | **Amelia decides** whether it runs; Claude runs it read-only on her go-ahead | none | Run and recorded here (every account's access the same under both rules, or each difference explained and fixed), or dropped by Amelia |
| 29 | P2 | `../rp-printfix`: uncommitted iOS print probe (LOCAL DIAGNOSTIC) from the B7 investigation | Keep | Claude | Amelia's real-iPhone check (row 10) | Discarded after that check; nothing to ship |
| 30 | Amelia | **Session replay vs the privacy page.** The masking fix (B6, PR 513) was rejected, so replay still records page text: recipe text in the deck (contenteditable, not a form field) and the account email shown on the page. The privacy page says "Text you type into form fields is masked" and that "Your email address is not sent to analytics". It's accurate for form fields, but a reader would take it to cover recipes and the email | **Amelia decides**; Claude makes the change | none | One of: the privacy page describes what replay records; replay masks page text; or replay is off. Or Amelia records that she accepts the current wording |
| 31 | Amelia, **P0 since 2026-12-14** | Still true on 2026-12-14, and now a cause of an incident: development scripts used production's parser secret and OpenAI key and ran the shared OpenAI credit out (row 43). **The main checkout's `.env.local` still holds production values** (Firebase `cookpilot-bbecb`, the production CookPilot parser URL, RevenueCat). The environment guard stops `next dev` and builds from starting with them, so nothing runs against production by accident. But scripts that read `.env.local` reach production, and the admin key files of row 22 are still on disk | **Amelia decides**; Claude switches it on her go-ahead | none | `.env.local` holds staging values (or only the read-only PostHog key), per docs/environments.md |
| 32 | Released | **Released 2026-12-12 (PR 534); follow-ups PR 535, 536, 540, 541.** Open: the customer announcement (`/updates/simpler-plans` and emails, Amelia's sender and go-ahead); the evaluation dates in the consolidated section; **no pricing change** until at least 30 people have pressed Continue and one renewal cycle is seen (Amelia, 2026-12-14). History follows. **Pricing implementation**: built on `claude/studio-pricing` (worktree `rp-pricing`), all behind a launch flag (off then; the flag was removed on branch `claude/studio-always-on`, 2026-12-16, and Studio is permanent). Release 1 foundation 9093aa11, 30bafd66, 62eff5c4; Release 3 app 5fc2e104, ab662a3a; D11 no-loss test ce66b282; sandbox evidence 4bfc1ffd. CookPilot Release 2 is local commit 3d036d5 on main, not deployed. Built 2026-12-10, behind the flag: monthly Studio's promise in the Studio dialog, pricing page, cookbook pages, welcome and update page; the post-download reminder for paying monthly Studio only (once per book, at most one every 30 days, Keep/Switch to Pro/Cancel, confirmed in the billing portal); Settings' Switch/Change plan and Cancel buttons; `/updates/simpler-plans`; Studio versions of all 43 SEO pages, /pricing, /faq, /terms, llms.txt and the Offer markup through `lib/marketingFacts.ts`; `components/studioMarketingAccuracy.test.tsx`. Rebased on PR 523 (merged) and PR 524 (open). Left: Amelia's review on staging (all Studio copy, terms incl. gift terms D19, the in-book import meter change), Studio tags on the rail's tools, the customer announcement emails (her sender, her go-ahead), a staging run of real sandbox checkout and portal switch with the flag on (needs `.env.staging.local`), production RevenueCat products and offerings (her go-ahead), CookPilot deploy (her go-ahead, alone) | Building 2026-12-10 | Claude (pricing), Amelia's decisions doc | Don't edit Release 5's files until PR 501 merges (none touched). Sandbox work on staging only; RevenueCat and Stripe production changes on Amelia's go-ahead; release pricing on its own, never in the same window as 501 | Pricing ships as its own release(s), after or before 501 but never with it |
| 33 | Done | **Book timings counted time the page was hidden** (iPhone re-layouts of minutes) | **Shipped** PR 517 (`f250c590`, 2026-12-10). Test: `lib/perfTelemetry.test.ts`, "never counts time the page spent hidden as waiting" | Claude (codebase audit) | none | Merged |
| 34 |  Done | **Production guard**: no Claude session reaches production secrets or production imports without Amelia's yes (cause: the 2026-12-13/14 OpenAI incident, see the consolidated section) | **Live 2026-12-14 16:23 UTC** in release A (PR 547): `scripts/production-guard/`, `docs/production-guard.md`, CLAUDE.md "Sessions stay off production". Hook live on this Mac. A seatbelt: it doesn't cover a dev server using production `.env.local` values (row 43) | WS 3 (post-release fixes) | none | Merged in RP release A; the CLAUDE.md section is on production |
| 35 |  Done | **G1: an AI billing or availability outage is our outage**, never "no recipe" or "try fewer photos" (link, paste, photo, PDF); `/api/parse` answers 503 when CookPilot says `ai-unavailable` | **Live 2026-12-14 16:23 UTC** in release A (PR 547). Tests: `lib/parser.test.ts` "an upstream billing or AI availability failure", `lib/server/parseRouteCookPilotAnswers.test.ts` "/api/parse when CookPilot's AI reader is down". Not yet seen against a real outage | WS 3 (post-release fixes) | none | Merged in RP release A |
| 36 | Done | **Analytics gaps and a repeatable post-release evaluation**: plan choice on `pro_plan_selected`, `pro_continue_clicked`, plan switches, fair-use tag, save counts, web vitals, readable report errors; `scripts/pricing-report.mjs`; `docs/post-release-evaluation.md` (checks at 2 h, day 1, 3, 7, 28; deploy advice; URI issue unresolved) | **Live 2026-12-14 16:23 UTC** in release A (PR 547). 2-hour report clean (web vitals, plan choice and save counts arriving) | WS 3 (post-release fixes) | 35 (contained) | Merged in RP release A; first 2-hour report run |
| 37 | Done | **A tab broken by a deploy reloads onto the new build** without losing anything (waits for typing, dialogs, imports, saves, photo uploads and a stored working copy; never twice in 30 s) | **Live 2026-12-14 18:43 UTC** (PR 550, `e5c0a9b4`), after release A's report was clean. Test: `lib/staleBuildRecovery.test.ts` | WS 3 (post-release fixes) | 38 makes it rarer; release A first | Merged alone as RP release B, before PR 501; the uncaught "reading 'call'" count falls after the next deploy |
| 38 | Amelia | **Vercel Skew Protection** (agreed 2026-12-14; approved and part of release A, row 56) | Off: production asset URLs carry no `?dpl=` | **Amelia** | none | On in recipeprinter-1zf6 → Settings → Advanced, maximum age 1 day or more |
| 39 | Done | **An iPhone Pro customer pressed "Cancel subscription" four times on 2026-12-13**; RevenueCat recorded no cancellation. The button is gone (PR 541, "Manage subscription"). **Cancelled 2026-12-18 20:28 ET** (developer-initiated in RevenueCat, before the renewal). Whether Manage subscription now works on an iPhone is row 75 | uid in the untracked `docs/release-checklist-2026-12-14.md`; keep it out of git | **Amelia** | none | Cancelled or refunded in RevenueCat, or the customer contacted, before the renewal |
| 40 | Watch | **"URI malformed"** from 2 Windows Chrome visitors on `/print?handoff=1&print=1` (2026-12-13), the same 64-character `#ec=…` fragment, not our hand-off format. `lib/printHandoff.ts` doesn't call `decodeURI` and catches its own failures. **Unresolved; not attributed to a third-party script** (Amelia) | No fix, no test (a browser test passed against current code, so it was deleted) | WS 3 (post-release fixes) | a recurrence | On the next event: read its stack, `$current_url` and referrer, then fix with a test that fails first, or close |
| 41 | Done | **Shared staging test setup T1 and T2** (CookPilot PARSER_ROADMAP §1.4.2) | Done 2026-12-14 by the staging-setup session: account `parser-release@example.test` (uid `OR1hsmgDIdTRW7uN5PenSVCHaVG3`) on `recipeprinter-staging`, Pro by a hand-written mirror to 2027-12-31; password and debug token only in the Keychain (`rp-staging-parser-release-password`, `rp-staging-appcheck-debug-token`); plaintext token file deleted; `test-files/staging-studio-accounts.md` and `local-test-account.md` excluded in `.git/info/exclude`. Doc fix (`docs/environments.md`: token in the Keychain; staging enforces App Check on Storage and Auth) pushed (no PR yet) on `claude/staging-token-keychain` `fe6554b1`. CookPilot PR 20 uses it: 8 of 8 on staging [reported]. **Never buy on that account** (a webhook would overwrite the mirror) | WS 7 (environments) | none | Doc branch merged in RP release A. Only if parser checks move to CI: the token also in staging Secret Manager or a CI secret (Amelia) |
| 42 | P2 | **RecipePrinter's side of CookPilot's AI cost protection (2c) and outage gaps.** G9: the debug inbox floods during an AI outage. No decision yet: forwarding the client IP to CookPilot. `METER_TICKETS = false`, so cookbook priority in 2c is derived server-side, not from tickets. RecipePrinter's own limits are per-instance and in memory (M1b, B9) | G9 fixed in PR 564 (`lib/outageDebugInbox.test.ts`, written first): `ai-unavailable` and 2c's `ai-busy` stay out of the debug inbox, still counted on the event. Release 3's `ai-unavailable` shows our generic sentence (PR 562, live 2026-12-14 23:01 UTC). 2c on staging since about 22:00 UTC and its parser in production since about 23:50 UTC (CookPilot PR 23) | WS 6 (integration), with WS 5 | Amelia (IP question) | G9 fixed with its test (done, live 2026-12-15 01:22 UTC); the IP question decided by Amelia; tickets revisited only if `METER_TICKETS` is turned on |
| 43 | P0 | **Production credentials off this Mac.** Development used production's OpenAI key and parser secret (about 30% of the month's spend and the outage) | **Done 2026-12-14:** 1. Development OpenAI key (Keychain `openai-development`, capped) in every `.env.local`; "Test for custom design" revocable. 2. **IAM deny dropped:** Deny Admin can only be granted on an organization and `cookpilot-bbecb` has none; a separate no-secrets Google identity was offered and declined (cap, dev key and guard hook are enough). 3. Admin key files: already revoked (row 22). 4. Local env files: the main `.env.local` holds only the dev key, the five worktree copies were removed, the PostHog key moved to the Keychain (PR 559). Left: `CookPilotWeb copy/.env.local` in the parent folder (public web config plus a production App Check debug token; Amelia's to delete). **Open, with 2c only:** the OpenAI key and parser-secret rotation (plan below) | WS 2 with 2c; Amelia makes and stores the values | 2c | Production OpenAI key and parser secret are values no session has seen; "Recipe App" revoked |
| 44 | Done | **PR 545** multi-recipe picker, Studio highlights, FAQ logging, Studio badge fix | **Merged 2026-12-14 15:28 UTC, live as `79e95129`.** Merges cleanly with rows 34 to 37 and 41 | WS 3 / WS 8 | Amelia's go-ahead | Merged |
| 45 | P1 | **CookPilot parser release 1 is in production** (deployed 2026-12-14 15:00 UTC, bundle `870f8dd2`, tag `parser-deploy-2026-12-14-870f8dd24656478c`). Includes CP-PARSER-121 (row 26). PARSER_ROADMAP §0, §1.7 and §4.1 O9 don't record it yet, and no handoff mentions it | Follow-up per PARSER_ROADMAP §1.5: production release check and Amelia's link, photo and iOS-app imports within 15 minutes (not recorded); RP PostHog at 48 h (about 2026-12-16 10:00 ET) and 7 days (2026-12-21): failures by source not up 2 points, p95 not up 20% | WS 5 (reads RP PostHog read-only) | none | §0 and the release log updated; 48-hour and 7-day checks recorded there |
| 46 | P1 | **The main checkout has drifted**: 188 commits ahead and 660 behind production, with uncommitted edits (`.claude/launch.json`, `docs/cookbook-unlock-webhook.md`, `lib/analytics.ts`, `tsconfig.json`), untracked docs and 4 stashes (newest 2026-12-03). Commits made there have no branch or PR | **Preserved 2026-12-14, nothing moved:** local branches `claude/main-checkout-2026-12-14` (its `3f511e49`, all 188 local commits) and `claude/main-stash-0..3-2026-12-14` (the 4 stashes), not pushed (stashes may hold local config). Checked: the uncommitted `lib/analytics.ts` and `docs/cookbook-unlock-webhook.md` edits are in production word for word; `.claude/launch.json` and `tsconfig.json` are local config; untracked `docs/closeout-review-2026-12.md` differs from production's copy by 4 lines and blocks a switch. **Steps** (each reversible): 1. `git stash push -m "main checkout 2026-12-14" -- .claude/launch.json tsconfig.json lib/analytics.ts docs/cookbook-unlock-webhook.md`; 2. rename the untracked closeout review to `docs/closeout-review-2026-12.local.md`; 3. `git switch -C claude/wizardly-brahmagupta-w9htl1 --track origin/claude/wizardly-brahmagupta-w9htl1`; 4. take `.claude/launch.json` back from the stash if production's lacks its entries (the other three stay in the stash); 5. `npm ci`, restart dev servers. Rollback: `git switch -C claude/wizardly-brahmagupta-w9htl1 claude/main-checkout-2026-12-14` and `git stash pop`. The 7 unshipped commits stay on the backup branch: partner terms go with row 23; the two paywall commits are compared with production before Amelia drops them. Untracked files, `.env.local` and the uid checklist are untouched by every step | WS 7 | no session using the main checkout | The main checkout tracks production exactly, its old state still on the backup branches; Amelia decides when those branches go |
| 47 | Done | **Staging is behind production** (`origin/staging` lacks PRs 541, 543 and 544, checked by patch) | **Done**: `origin/staging` holds every production commit (checked 2026-12-14 18:45 UTC; it also carries 112 staging-only commits from work being rehearsed) | WS 7 (environments) | none | Staging holds every production commit before the next staging rehearsal (PR 501's) |
| 48 | P2 | **Unique work found by the 2026-12-14 inventory that no row tracked**: 3×5 cards (`claude/card-3x5`, 2026-10-21; uncommitted gate edit in `adoring-sammet-cd71eb`); `claude/photo-unavailable-crown` `d4e5db90` (a session started it 2026-12-14); `5aaf9054` on `claude/studio-pricing` (2-line copy fix); `claude/fixes-lines-and-times`, `claude/cookbook-copy-same-book` (one commit each, about half live); `rp-perf-audit` `docs/perf-audit-2026-12/` and `rp-p1` `.perf-runs/` (untracked measurement output); CookPilot `3ae5a2d` (Pinterest unavailable pin message) and `distracted-jones-3bb1d9`'s uncommitted parser edits | Listed, nothing moved | WS 8 (product items), WS 5 (CookPilot items); Amelia decides which product items to keep | none | Each item is shipped through a PR, given its own row, or dropped by Amelia; the measurement output is committed under `docs/` or dropped |
| 49 | Done | **Flaky WebKit e2e**: `e2e/responsive-contracts.spec.ts` "the settings panel: a column when there's room, over the page when there isn't" sometimes finds the panel still showing at 1000px (failed both tries on PR 545's first run and PR 546's first run, 2026-12-14; passed on re-run). May be a real resize race, not only the test | **Fixed 2026-12-14, PR 552:** a test race, not an app bug. CI's trace showed the check at 1280px pass in 9 ms while the panel was still the open overlay ("visible" is true of both), and the narrowing to 1000px followed 9 ms later, before Linux WebKit had reported the crossing. The test now waits for the panel to be a column (`position: static`) before narrowing. Couldn't be made to fail on a Mac, where WebKit reports the crossing in time; the CI trace is the evidence. 8 of 8 passed in WebKit and Chromium after the fix | WS 3 | none | Cause found; a fix with the test made reliable, or the app's resize race fixed with this test as its proof |
| 50 | Done | **A dropped connection on a phone was called our outage, with no second try.** The Firebase SDK words it `internal [0]`; `isDroppedConnection` only knew `internal`, so the retry never ran, the cook read "Something went wrong on our end", and it counted as `backend_unavailable`. Found 2026-12-14 from 3 failed photo imports (one iPhone, 15:58, 16:25, 16:44 UTC) the new daily monitor flagged: CookPilot's logs show it read all three photos successfully on revision `parserecipefromimages-00190` (parser release 1), and the answers never reached the phone, most likely Safari suspended while the cook picked more photos. Not the parser release, not OpenAI, not the photos. (The `text/plain` 400s near them are every browser's warm-up ping, hundreds a day since before the release.) | **Live 2026-12-14** (PR 554, `4796164e`); verify 2,071 passed. Test: `lib/parser.test.ts` "parseImages when the failure isn't the photos' fault" with the SDK's real wordings | WS 3 | none | Merged; `import_failed_ours` stops counting dropped phones |
| 51 | Deferred | **Outage alerting: daily is enough for most, not for a total outage.** Already alerting within minutes (CookPilot's Google Cloud, email to Amelia): functions returning 5xx (5 in 5 min), functions unreachable (5-min uptime probe), OpenAI provider errors (added 2026-12-14 14:32 UTC, after the 12-13 outage had nothing watching it), cookbook render failed, Pro grant failed after purchase, OpenAI call-volume guards. Gaps: recipeprinter.com itself down (nothing probes it) and imports or checkout breaking on RecipePrinter's side (CookPilot never sees those; only the daily run would). Proposed, all free or pennies: a Cloud Monitoring uptime check on the home page every 5 min, alert after 10 min down (no JavaScript runs, so no analytics); PostHog hourly alerts on our-side import failures at 2+ people in an hour (30 days: would have fired once, the 12-13 outage) and `purchase_failed` at 2+ people in an hour (30 days: 1 event) | Assessed 2026-12-14. **Narrowed 2026-12-14:** the uptime check was dropped (it catches only the rarest cause; every real incident left the home page loading) and so was the purchase alert (1 failure in 30 days, already covered by the Pro-grant alert and the daily check). What remained was one PostHog hourly alert, 2+ people in an hour with an our-side import failure or a crash screen (30 days: fired once, the 12-13 outage); PostHog's key here is read-only, so it's a 3-minute setup in PostHog's UI. **Deferred by Amelia 2026-12-14, not outstanding work:** no more alerts or monitoring expansion. Revisit only if the current setup demonstrably fails to catch a meaningful problem | — | — | Not tracked as work; reopened only by a demonstrated gap |
| 52 | Done | **A reloaded tab wrote its out-of-date book over a newer save from another tab.** One book open in two tabs; tab B saves; tab A, unedited and still holding the older copy, is reloaded (or reopened from the device backup without a `?project=` link). The reattach attached it at the account's *current* revision, so it counted as up to date and its next edit saved over tab B's with no "Newer version found". Unreloaded, the same tab was asked correctly. Found 2026-12-14 in the Release 5 (PR 501) staging rehearsal; production behaved the same before and after 501 | **Shipped PR 561 (`9b9796b2`), live 2026-12-14 23:03 UTC:** `reattachRevision` (`lib/workingBase.ts`) attaches a reopened copy at the revision it was last in step with, never a newer one it never saw, so its save is refused and the cook gets the usual two choices. Test: `lib/reopenStaleCopy.test.ts` "attaches at the revision the copy was made from, so its save conflicts instead of overwriting" (unedited, unsent and refused edits; reload and device backup), failed first on the unedited reload. Two-tab staging rehearsal passed (reloaded stale tab asked; load newer and keep mine both worked). 2-hour report (01:05 UTC 12-15) clean: 0 save failures, 0 `book_identity_anomaly`, 0 new errors | WS 4 (save identity) | PR 501's 2-hour report | Merged after a two-tab staging rehearsal; its own 2-hour report shows no rise in save failures or `book_identity_anomaly` |
| 53 | P1 | **Just opening a book saved it again, so every other tab holding it was told "Newer version found".** An empty cookbook's one untitled section is stored with `showOpener: false`; `buildSections` dropped it from view and rebuilt it as a bare `{ id, items }`, so `syncSections` saw a change on open, the autosave counted it as an edit, and the unchanged book was written as a new revision (staging: identical content, revision 2 to 3 on a `?project=` open). Nothing was lost (the other tab was asked, after PR 561), but it asked for nothing. Found 2026-12-14 in PR 561's rehearsal | **Done:** PR 569 (`c3c4eef9`), live 2026-12-15 03:27 UTC on top of PR 561 (live 2026-12-14 23:03 UTC); both windows clean (0 save failures, 0 `book_identity_anomaly`, 0 exceptions). `buildSections` reuses the whole implicit section, not just its id; `syncedSections` (`lib/project.ts`) is the rule `syncSections` writes by. Test: `lib/openWritesNothing.test.ts` "writes nothing back to it, so it isn't saved again as a new revision" (five book shapes; opened by link, reload and device backup), failed first on the empty cookbook opened by link | WS 4 (save identity) | Nothing | Merged after a staging check that a `?project=` open leaves the revision unchanged and both conflict choices still work; its own 2-hour report shows no rise in save failures or `book_identity_anomaly` |
| 54 | P1 Regression | **Staging stopped rehearsing production** (202 commits ahead, 111 files different, per-tweak merges: 41 builds from one branch on 2026-12-10). Nothing unreleased is on it (checked by patch, line and file, 2026-12-16) | Release A item 1 ([integrity audit](#integrity-audit-2026-12-16-releases-a-to-f)). **Done 2026-12-17**: re-checked (every branch merged into staging identical in production), tagged `archive/staging-2026-12-16`, staging = production as merge `08eae6ce` (fast-forward, no force push) | WS 7 | none | `archive/staging-2026-12-16` tags `4dcc69d8`; `staging` equals production; patch check repeated just before the reset shows nothing lost |
| 55 | P1 Preventive | **Staging is used on purpose**: `scripts/stage.sh` (staging made production plus candidates, drift check, one build); iteration is local; whether to stage is judged by risk and stated on the PR, not forced by paths (Amelia, 2026-12-17) | Release A items 2 and 3. `scripts/stage.sh` and the CLAUDE.md flow in PR 597 (2026-12-17); the week of builds is still to watch | WS 7 | 54 | A week of Vercel builds shows no staging build without a `stage.sh` run; CLAUDE.md and workstreams.md describe the flow |
| 56 | P0 Defect (configuration) | **Branch protection doesn't do what `ci.yml` says**: `strict: false`, `enforce_admins: false`; two green PRs made a red production tip (PR 568 then PR 575) | Release A item 4. **Protection done 2026-12-17**: `strict: true`, `enforce_admins: true`, required checks unchanged. **Merge queue since 2026-12-22**: the repo moved to the `recipeprinter-app` organization (merge queues need one) and ruleset 30234849 replaces the classic protection: merge queue (merge commits, up to 5 tested together), the same required checks, no bypass, no deletion or force push. CI runs on `merge_group` (PR 683). Strict up-to-date is gone because the queue tests against the tip itself. **Browser tests run once, in the queue, since 2026-12-23** (PR 701): PRs ran them too, 7 to 16 minutes each time; stand-ins report the required names there, `lib/ciBrowserTests.test.ts`. **Skew Protection is a Vercel Pro feature**: the toggle is disabled on this Hobby account (checked in her Vercel settings), so it needs Amelia to decide on the Pro plan | **Amelia** (settings); Claude corrects `ci.yml`'s comment | none | `gh api` shows `strict: true` (or a merge queue) and `enforce_admins: true`; row 38 (Skew Protection) done in the same sitting |
| 57 | P1 Preventive | **Checks after a deploy, sized to cost**: a free universal check (pages and scripts) on every deploy; monitor checks only for the areas a deploy changed; the daily run unchanged; a save round-trip check for persistence changes; staging acceptance for staged changes. Controlled production browser tests allowed when needed, under the conditions in Release A (Amelia, 2026-12-17) | Release A item 5. In progress 2026-12-17: universal check and area dispatch in PR 597, the monitor's `after-deploy` workflow merged (monitor PR 2); dispatch waits for a `MONITOR_DISPATCH_TOKEN` secret (Amelia: fine-grained token, Actions write on the monitor repo only). Save round-trip and staging acceptance still to build | WS 1 (monitor) with WS 3 | 55 for staging acceptance; a dispatch token (Amelia) for the targeted half | Every production deploy runs the universal check; a deploy that changed export runs the export check; a red run emails Amelia |
| 58 | P2 Preventive | **Release docs agree**: CLAUDE.md's release section with the 12-15 decision and the staging flow; `ci.yml`'s comment; Scrapfly for ScraperAPI; `studioGate.ts`'s "inert until launch" | Release A item 6. In PR 597 (2026-12-17) | Claude | 56 | One docs PR merged |
| 59 | P1 Defect | **A delete isn't transactional and a stale session can bring a deleted book back**; the autosave deletes an emptied book without reading the remote revision (`autosave.ts:157-181`, `printProjects.ts:1007`, `:565`) | Release B1: tombstones; rules allow them, then the client writes them, then rules enforce them for every client version (old tabs included) | WS 4 (save identity) | 56 recommended first | Tests fail first and pass, including rules tests that act as an old client; two-device staging rehearsal; each rules step on Amelia's go-ahead; tombstone TTL set by Amelia; `deleted_elsewhere` visible in the report |
| 60 | P1 Preventive | **`save_without_edit` instrumentation**: a save whose fingerprint differs from the loaded document with no edit by the cook, with the differing field names and how the book opened | Release B2 | WS 4 | none | Event in production and in the reliability report |
| 61 | Watch | **Change detection compares a fresh dump of the rebuilt book** (`lib/printSave.ts:27`, baseline from the first render `autosave.ts:91-93`); root of B1, row 52 and row 53. **Kept open** until there is evidence | Waits on row 60's data | WS 4 | 60, two weeks of data | Either the event shows real cases and a release takes the baseline from the loaded document (characterization tests first), or two quiet weeks close it as Watch with the event left on |
| 62 | P1 Defect, **shipped, watching** (2026-12-20: CookPilot PR 39 in parser-deploy-2026-12-20-867e83f72db88058, release check --production green; TTL on `recipePrinterParseJobs.expiresAt` deployed to staging and production; RP PR 654 sends `deadlineAt`. Staging: two simultaneous legs of one import ran one parse, then `parse_job_joined`, then `parse_job_cached`. Done once `parse_job_joined` shows in production logs) | **A lost import answer pays for two or three parses** (`lib/parser.ts:478,497`; route call keeps running; PR 554's retry; CookPilot ignores `importId`) | Release C: CookPilot parse jobs in Firestore (shared across instances; in-flight joined, final answers kept, other failures released so retries parse again), `importId` on photos, RP sends `deadlineAt` and reuses `importId` | WS 6 with WS 5 | CookPilot side before RP | Concurrent and cross-instance tests fail first and pass in both repos; staging shows one parse per import with the network dropped mid-wait, and Try again after a failure parses again; CookPilot production deploy on Amelia's approval; `parse_job_joined` seen in production logs |
| 63 | P2 Preventive | **One failure-reason table in RecipePrinter**, retries read from `final` | Release C follow-on | WS 6 | 62; `bucketFor`/`MISSING_PAGE` removal after 2026-12-22 | A test holds every CookPilot reason to a row |
| 64 | Deferred | **B9 server-side import allowance** stays deferred: CookPilot's spend budget bounds the cost (audit 2026-12-16) | — | Claude watches | Cost anomaly | as the B9 row below |
| 65 | Done | **One cook couldn't export their cookbook** (326 recipes, 248 phone photos; photo, 502 and Safari failures on 2026-12-16) | **Resolved 2026-12-16** by another session: CookPilot PR 32 (photo prep time), RP PR 595 with CookPilot PR 33 (collect by export id). Renderer revision `00026` rendered it in 195 s of 300 s; `cookbook_export_ready` and download at 21:42 ET on iPhone Safari (checked 2026-12-17, read-only) | WS 3 | none | Done; its 195 s feeds row 66 |
| 66 | P1 Scaling | **Cookbook export capacity benchmark** on the staging renderer, up to the largest book the capacity guard admits (none / one / two phone photos per recipe, website photos, three presets, cold and warm) | Release D | WS 3 | 54 (staging current) | Supported envelope in `docs/cookbook-pdf-export.md` with the raw runs, set against what a cook can build |
| 67 | P1 Preventive | **Any book a cook can build can be exported**: renderer changes scheduled unless every buildable book renders under 60% of the time and memory limits; request cap, payload and capacity guard from one limits module with a test; preview pages vs PDF pages and render time in the report | Release D | WS 3 | 66 | Decision recorded here; the limits test in verify; both measures in the reliability report |
| 68 | **Done** 2026-12-20 | **Studio decides plans outside the plan model** (about 60 `"pro"\|"studio"` sites in 23 files; CookPilot's own `[pro, studio]`; late-bound `studioGate`; effect-synced account state) | Release E, dedicated, no pricing change. **Part 1, branch `claude/release-e-access` (2026-12-19):** characterization (row 69's contract test) committed first and passing on production `a12ef2ea`; `holdsPlan` and `downloadsEveryBook` in `lib/access/plans.ts`; `hasProEntitlement`, `hasStudioEntitlement`, `proEntitlementEndsAt`, `PlanChoice`, the Studio welcome, the purchase hook's "already holds" and the print page's Pro/Studio reads derived from them (page reads `owned` from the Access owner). **Part 2, branch `claude/release-e-access-2`:** the import rule (row 69) and `planEntitlementId`. **Part 3, branch `claude/release-e-page-order` (2026-12-19):** characterization first (`e2e/access-wiring.spec.ts`: Studio gate for a free, Studio and bought book; branding for Free and Pro), passing on production `1e59bc03`. Then the RevenueCat read and the Access owner moved to the top of the page (right after the account profile), so `owned` exists before anything asks; `brandHidden` is derived there from `plansInclude(owned, "no_branding")` instead of copied into the settings store by `useArrivalPass`'s effect (and is right on the first render, not one later); the Studio gate refuses every tool until its first `bind` instead of allowing. What stays late-bound, on purpose: the gate's `place`, because whether the open book is bought comes from `useCookbookPurchase`, whose inputs (prices, toasts, sign-in) sit far down the page; the gate's rules read `access.can` at call time once bound. Shipped PR 648 (2026-12-20, `b3747b9c`). **Part 4, branch `claude/release-e-capabilities` (2026-12-19):** `lib/access/entitlementCapabilities.json` (what each plan entitlement includes, held to `PLANS` by `plans.test.ts`); CookPilot keeps a copy and its `hasActiveRecipePrinterPro` (unlimited imports, photo hourly limit, AI rate limit) and `commissionKind` ask the table instead of naming pro/studio (CookPilot PR 37, its own test holds the code to the copy); `scripts/env-drift-check.mjs` compares both copied files with CookPilot main. Lifetime plan grants count everywhere (Amelia, 2026-12-19): already true, since CookPilot's webhook mirrors a promotional grant with no end with a far-future end; a non-promotional plan with no end stays an upstream error. Deployed 2026-12-20 with Amelia's approval: staging (CookPilot main `74221e9`), production parser group in parser-deploy-2026-12-19-867e83f72db88058 (another session's release), recipePrinterAccount group by `scripts/deploy-functions.sh` at 14:13 UTC; env-drift-check shows both shared files the same. CookPilot app functions that read the same helper (`openAIRateLimit`) pick it up at their next deploy; their answers are unchanged | WS 8 (product) with WS 5 for CookPilot | 56 | Characterization table passes unchanged before and after; helpers derived from `PLANS`/`canUse`; cross-repo capability fixture tested on both sides; staging sandbox purchases and Amelia's phone check; CookPilot deploy on her go-ahead |
| 69 | P1 Preventive, **contract test and import rule done** | **Access contract test, and entitlement ids importable only by `lib/access` and the purchase adapter**; plan names stay free in display, pricing and marketing (Amelia, 2026-12-17) | Release E. Contract test: `lib/access/accessContract.test.ts` (every ownership combination × every gate × every place, browser, mirror fallback and server; PR 639). Import rule: `scripts/entitlementImportRule.mjs` in the print architecture check, test `scripts/entitlementImportRule.test.mjs` (branch `claude/release-e-access-2`) | WS 8 | 68 | Both in `npm run verify`; a planted entitlement check outside `lib/access` fails the import rule |
| 70 | P2 Regression | **`/print` first load +16% in 8 days** (437 to 506 kB; 14 eager dialogs, 1 `next/dynamic`) | Release F | WS 3 | none | First load at least 30 kB lower, budget lowered in the same commit, perf harness and 7 days of real-user LCP/FCP not worse; static-graph test for dialogs in verify |
| 71 | Watch | **Desktop INP p75 3.84 s on `/print`** (n=121, 3 days), probably `window.print()` blocking | Attribute by interaction target before any work | WS 3 | none | Attributed; either closed as the Print dialog or a row of its own |
| 72 | P2 Preventive | **Persisted-key registry** (readers first as a check). **Budgets (Amelia, 2026-12-17):** line budgets retired; the page's state counts stay hard; props budgets become review indicators | Safeguards table; the budget changes ship in release F | Claude | 59 for the registry | Registry test in verify; the architecture check no longer fails on lines or props and reports props changes |
| 73 | P1 Fix | **Photos show "Photo unavailable" and drop out of exports.** Four causes: phone-only links saved when an upload failed (nothing retried), uploads refused for size or type, website photos that break when a site blocks or expires them, and no telemetry before export (2026-12-17, a cook on an iPhone and a Windows PC). | #598 (export leaves out what can't upload, live), #599 (shrink and type until Storage accepts), #601 (`photo_unavailable`), #602 (retry uploads after a save), #603 (copy website photos into Storage, stacked on #602) | Claude | none | All five merged and live; 7 days of `photo_unavailable` show `phone_only` and `website` falling, and `photo_upload_gave_up` / `cookbook_export_photos_skipped` rare enough to read case by case |
| 74 | P2 Fix | **Pro's unlimited imports stopped at 30 pasted recipes an hour.** CookPilot's signed-in paste limit (`parseSocialRecipe`, metered as "social") was 30 for every plan; only photo limits scaled by plan. A Pro member hit it 7 hours after buying (2026-11-23, the 31st paste in an hour), while the paywall says "Import as many recipes as you like". **Amelia, 2026-12-18: 100 an hour for Pro.** Built: Pro and Studio paste 100 an hour, free and lapsed keep 30, other limits unchanged; test `functions/src/__tests__/pastedRecipeLimit.test.ts` | cookpilot#35 (merged `7791576`); staging deployed 2026-12-19; **`parseSocialRecipe` alone live in production 2026-12-19** (Amelia's go-ahead) | Claude | none | `parseSocialRecipe` live in production from `7791576` or later; no `rate_limited` text import from a paying member under 100 an hour in 30 days |
| 75 | Watch | **Manage subscription on an iPhone is unproven since PR 541.** Nobody has pressed it since 2026-12-13. The portal tab opens inside the click (`lib/planPortal.ts`), so Safari's popup rule isn't the cause; the 2026-12-13 presses were the old Cancel button opening the portal, where cancelling is a further step. Desktop works (a Chrome member cancelled 29 s after pressing it, 2026-12-11) | Manual check named in `fc439ed3`: sandbox Pro on staging | Claude | none | Pressed on staging in the iOS Simulator with a sandbox Pro and the portal shows Cancel; or a real iPhone press followed by a cancellation or plan change |
| 76 | Done | **PR 615's "Why did you cancel?" needs its rules in production.** **Rules live in both projects since 2026-12-19 01:20 UTC** (`1f5b70d0`, deployed with `scripts/deploy-backend-config.sh`); `env-drift-check` on 2026-12-19 shows production and staging Firestore rules the same as production's file. The same check found production's TTL on `aiSpend.expiresAt` (CookPilot 2c, action 13) missing from `firestore.indexes.json`, so the next backend-config deploy could have offered to drop it: added to the file in this row's PR | done | Claude | none | Rules live in both projects (`env-drift-check` clean); the next paid cancellation shows `pro_cancel_reason_asked` |
| 77 | P3 Data | **`membership_status` on PostHog events is frozen.** Its writer went with the referral program (`b6fb034f`, 2026-11-29), but `register()` persisted it, so old browsers still send whatever they had: "free" on a Pro Annual member who first visited before 2026-11-29. Not an entitlement problem | `lib/analytics.ts` start-up | Claude | none | `unregister("membership_status")` on load; no report or audit reads it |
| 78 | P2 Revenue, **releasing** | **Import packs**: 25 extra imports for $2.99, bought once, never expiring, sold in the import limit dialog under Pro and on Settings for the Free plan (Amelia, 2026-12-20; `docs/import-packs.md`) | RP PR 662 (branch `claude/import-packs`), merged to production at Amelia's request 2026-12-21; CookPilot PR 40 merged and deployed to production 2026-12-21 (parser group tag `parser-deploy-2026-12-21-867e83f72db88058`, then `recipePrinterAccount`); production RevenueCat product `prod39967bdc5e` and offering `ofrng48cd5e8914` created 2026-12-21 (credit balance, meter spending, webhook crediting; refunds oldest pack first, idempotent by transaction id) | Claude; RevenueCat products and the production deploy are Amelia's | none | Staging sandbox purchase credited and spent by an import; RevenueCat production product and offering created by Amelia; CookPilot meter and webhook deployed and RP merged with her go-ahead; `scripts/import-pack-report.mjs` read after ~30 dialog purchases |
| 79 | P1 Fix, **this PR** | **"Newer version found" threw one tab's work away.** Its only answers were "load that version" (this tab's changes gone) or "keep the edits in front of you" (the other tab's gone). Production 2026-12-20: a cook who had just bought Pro opened their recipe cards again from Projects in a second tab and kept importing there; the first tab was refused, yet took three more TikTok imports and a theme change that existed only in it. Data integrity audit 2026-12-21 | Answering now combines both versions when they changed different things (`lib/book/conflictMerge.ts`, against the tab's autosave baseline), writes the result against the revision just read, and opens it; only the same recipe or setting changed both ways still asks. Tests: `lib/book/conflictMerge.test.ts` (written first), `e2e/conflict-combine.spec.ts` (the page's path: read, write, reopen) | WS 4 | none | Merged; `project_conflict_resolved` shows `combined` for most answers, and the report's unanswered conflicts stay near zero |
| 80 | P2 Fix, **this PR** | **A tab showing "Newer version found" wrote again on every tab switch** (the save on hide ignored the conflict): six refused writes in eight minutes on 2026-12-20, each uploading the book's new photos first and each counted as a new `project_save_failed` | `shouldFlushOnHide` and `shouldSaveOnLeave` stand down while the conflict waits for an answer. Test: `lib/printAutosave.test.ts`, "stands down when the account refused this book's last save as out of date" (written first) | WS 4 | none | Merged; one conflict is one `project_save_failed` |
| 81 | Preventive, **this PR** | **Nothing recorded how a conflict ended**, so lost work after "Newer version found" was invisible | `project_conflict_resolved` (`answer`, `discarded`); the reliability report's "Newer version found" line counts people refused, people who answered, and changes a chosen answer threw away; `docs/reliability-monitoring.md` row | WS 1 | 79 | A week of the event in the report |
| 82 | Watch | **Firestore's client can die in a tab** ("INTERNAL ASSERTION FAILED … auth/network-request-failed", 2 people 12-18 and 12-21). Afterwards that tab's saves time out (one did, 72 s later, 2026-12-18) and a retry can't succeed until a reload. The device copy kept the work and the cook's next visit was clean | No fix: two cases, no loss seen. The device copy is the safety net | Claude watches | a recurrence with a lost edit | Either a fix that restarts the client (with a test that fails first) or two quiet weeks |
| 83 | P1 Fix, **this PR** | **"Newer version found" waited for a press nobody made, and combining dropped reorders.** In the 14 days to 2026-12-23 five people met a conflict, three of them new Studio buyers, and none answered, so their edits stayed on one device. Row 79's combine also kept only the other tab's order: recipes, cards or chapters reordered in this tab, or a recipe moved out of a chapter both changed, went back without asking | It combines on its own at a quiet moment (`app/print/state/autoCombine.ts`, `lib/quietMoment.ts`), in place with no reload; order and chapter placement are compared three ways, and only changed both ways asks. No stored format changes. Tests: `lib/printPageSave.test.tsx` "a save refused because another tab saved first", `lib/book/conflictMerge.test.ts` "order and chapters", `e2e/conflict-combine.spec.ts` | WS 4 | 79 | A week of the report: nearly every conflict settled as `combined`, 0 `discarded` |
| — | Scaling | **Recipe library** reads at most 2,000 rows of a permanent history; a new device's first save of a 1,350-recipe book writes 1,350 documents | — | Claude watches | The Recipes view coming back, or an account near 2,000 rows | Becomes a numbered row |
| — | Scaling | **Scrapfly's 1,000 monthly credits** cover about 12 to 33 walled imports | — | Claude watches | Monthly spend review | Becomes a numbered row |
| — | Deferred | **B9** server-side import allowance and a shared rate limiter |  | Claude watches the trigger in the daily report; Amelia decides product calls | ScraperAPI or Vercel cost anomaly | Trigger met: it becomes a numbered row with its own owner and done-when, or Amelia drops it |
| — | Deferred | **B10 / C1** cookbook content bound to its unlock |  | Claude watches the trigger in the daily report; Amelia decides product calls | A product decision that a bought book is fixed | Trigger met: it becomes a numbered row with its own owner and done-when, or Amelia drops it |
| — | Deferred | IndexedDB device backup |  | Claude watches the trigger in the daily report; Amelia decides product calls | `working_draft_backup_failed` or `working_copy_unstored` from 3+ people a week | Trigger met: it becomes a numbered row with its own owner and done-when, or Amelia drops it |
| — | Deferred | A-10 theme re-measure, DOM growth at 400 recipes |  | Claude watches the trigger in the daily report; Amelia decides product calls | Books over ~300 recipes becoming common | Trigger met: it becomes a numbered row with its own owner and done-when, or Amelia drops it |
| — | Deferred | `print.css` split, `heic2any` removal, `lib/parser.ts` rename |  | Claude watches the trigger in the daily report; Amelia decides product calls | The next bug in that area | Trigger met: it becomes a numbered row with its own owner and done-when, or Amelia drops it |
| — | Dropped | Further extraction from `app/print/page.tsx`; bundle-size targets for their own sake; stabilizing the settings panel's callbacks |  | Nobody |  | Not reopened without Amelia's say-so |
| 84 | P1 Fix, **this PR** | **A conflict still waiting when the page reloaded couldn't combine**, only ask: what the two sides last agreed on was only in memory, and phones reload background tabs all the time. An iPhone cook's stayed unsettled for hours on 2026-12-23, after row 83 shipped | The agreed version is kept in IndexedDB while there are unsaved edits, named by the tab's working base (`lib/agreedVersion.ts`, `lib/workingBase.ts` `agreed`). Additive: older releases ignore it. Tests: `lib/printPageSave.test.tsx` "after a reload", `lib/agreedVersion.test.ts`, `e2e/conflict-combine.spec.ts`. Conflicts already waiting before this shipped still ask | WS 4 | 83 | The report shows `combined` with `afterReload`, and nearly every conflict settled |

**Release order (2026-12-09, history; the current order is in "Where everything stands" above).** Items 1 and 2 (one branch), 4, 5, 6 and 7 are independent: no shared files, and
each merges cleanly with every open PR (trial merges, 2026-12-09), except `claude/save-safety` with
PR 501, which is item 8's rebase. Suggested order by risk: 3 (configuration, no deploy), then 1+2,
4, 5, 6 and 7 one at a time through staging, each followed by the daily report; 11 to 16 as their
owners finish. 8 is last.

### Final performance: production today against the original baseline (measured 2026-12-09)

Production as it stands (`b9ff2e75`: Next 15.5 / React 19, the performance release, split books,
the architecture R1+R2) against the original baseline (`5158bc15`, Next 14, before any of it).
Same harness (`e2e/perf.spec.ts` from production, copied into the baseline), same synthetic books
(12, 60 and 175 recipes, 8 chapters, no photos), 1x and 4x CPU, three rounds in alternating order,
one machine, Chromium, emulators and the stub parser (nothing billed or sent). Pages that started
with the machine busy (1-minute load over 6.5, against 4 to 5 elsewhere) were set aside before
analysis: 7 baseline pages, leaving 4 to 5 baseline and 6 production pages per condition. "Better"
or "worse" means every run of one build beat every run of the other. Raw rows, the set-aside rows
and the full table: [perf-baseline-2026-12/closeout/](perf-baseline-2026-12/closeout/report.txt).
The 400-recipe book wasn't rerun; the 2026-12-08 report covers it.

| What a cook feels | 12 recipes | 60 recipes | 175 recipes |
|---|---|---|---|
| Open the book until usable | same (1x and 4x) | same | same |
| Worst delay while typing in a field, 4x | same | same | **15% better** (264 to 224 ms) |
| Worst delay jumping around the rail, 4x | same | same | **13% better** (272 to 236 ms) |
| Typing finished and settled, 4x | same | **11% better** | **27% better** (6.4 to 4.7 s) |
| Theme switch, text size | same | same | same |
| Memory after browsing the book | +2% | **24% less** | **45% less** (32.7 to 18 MB) |

Costs, none of which reached a cook's waiting time:
- React renders more components per change (+2% at 12 recipes, +28% on rail jumps and +51% while
  typing at 60, +6 to +37% at 175). Each render is cheap, so latency stayed the same or improved.
- At 60 recipes a rail jump costs about 20% more main-thread time (script +17%, layout +38%) and
  typing about 40 to 60% more style and layout time. That work is real, but those runs still
  finished sooner, so it's a watch item, not a fix.
- Opening the small book at 4x has 18% more long-task time (1.06 to 1.25 s) with the same time to
  usable.
- `/print` JavaScript: 440 kB to 475 kB gzipped (+8%): about 15 kB is React 19's framework chunks
  every page shares, the rest the architecture's split (recorded in `scripts/bundle-budget.mjs`).

Verdict: nothing a cook waits on got slower; large books are clearly faster to edit and use about
half the memory after browsing. The extra render work at 60 recipes is the one thing to re-measure if
book sizes or the rail change.

---

## What the decisions rest on

Production, last 30 days (PostHog, read-only, 2026-12-06): 747 print presses (54% phones and
tablets), 159 card downloads, 19 cookbook exports, 19 purchases, about 1,900 imports.
Largest decks: 47 recipes printed as cards, **175 recipes in one exported cookbook**, one Paprika
user imported 273 recipes in 90 days.

Measured locally on a production build with emulators and a stub parser, 4x CPU throttle
(method under "How to re-measure"):

| Measure | 12 recipes | 60 (book) | 100 (book) |
|---|---|---|---|
| Load to laid out | 1.8 s | 2.7 s | 3.8 s |
| Longest blocking task on load | ~450 ms | ~415 ms | ~475 ms |
| DOM nodes | 3–5.6k | 3.6k | 4.0k |
| Work while idle | none | none | none |
| React commits while typing in a field | 0 | 0 | 0 |
| One committed edit | 7 commits, 8.9k renders, 48 KB to storage | | 7 commits, 5.9k renders, 399 KB to storage |
| Theme switch, visible deck settled | 1.8 s | 1.8 s | 1.8 s |
| Theme switch, background blocking after | 0.8 s | 1.5 s | 2.7 s |

`/print` first-load JavaScript: ~430 kB gzipped, 125 kB of it the page's own chunk (58 kB in
September). Conclusion: the app is not slow at today's sizes. The risks are reliability we can't
see, data that can outgrow its storage, and a print page whose state has no clear owners.

---

## Now: two initiatives, architecture first

> **History (2026-12-09):** everything in this section through R2 is live (PR 500). What is still open is the closeout checklist above.

Decided by Amelia 2026-12-07 (evening). There are two separate initiatives, and the first is finished
before the second resumes:

1. **Architecture, infrastructure, reliability and technical debt** (this section). Scoped by what a
   clean, reliable, maintainable RecipePrinter needs, not by what any one feature depends on. No
   dates; each step done properly, in dependency order, each its own PR with its tests, under the
   release rules above.
2. **Studio: pricing, entitlements, billing and features.** Paused. Its decisions and its build plan
   live on branch `claude/studio` (commits 69518a5c, 849751f1, the plan model in
   db5238ee) and in the "Pro and Studio: the plan" Claude Doc. It resumes on top of the finished
   foundation, so its plan, intents, stores and features have owners waiting for them.

Earlier the same day: the waves plan (approved with three decisions: tests wherever judgment says,
A-5 before Studio, A-7 after A-1 to A-3), then a Studio-first re-plan that deferred most of this to
January. The Studio-first re-plan is withdrawn.

**Wave 1: small, contained, each its own commit** (SHIPPED 2026-12-07 10:46 ET, PR 474, merge 9836df8f; every row below is live. Shipped about 2 hours after the reliability release on Amelia's say-so, not after the usual 24 hours, with #472 clean at its 2-hour check)

| Item | Status |
|---|---|
| N4 Closed phone sheets reachable by Tab (`inert`) | Done `01323f03` |
| H3 Cookbook format change doesn't re-measure (fix, with a test) | Done `dcf3a0d6` |
| H4 No limit on parallel photo uploads; a retried save re-uploaded everything | Done `d8ddb046` |
| Print architecture step 0: `docs/print-architecture.md`, the ratchet check in verify and CI, the CLAUDE.md rule | Wave 1 |
| M3 Browser gives up at 75 s, server runs to 85 s | Wave 1 |
| A-12 Toasts carry their own action | Done `8ed5e4e8` |
| A-9 One Projects-list read in flight per account | Done (see commit "One projects-list read at a time") |
| A-8 Bundle size check in CI (`npm run audit:bundle` after the CI build; /print 437 kB first load, budget 445) | Done (see commit "Bundle budgets"); per-PR growth check since 2026-12-21 (PR 664) |
| Security tidy-ups: `/api/pro/manage` origin check and rate limit; signed-out RevenueCat lookups removed; `X-Content-Type-Options` + `Referrer-Policy` | Done `16351d55` |
| `npm audit` triage | Done 2026-12-07: nothing reachable; refresh with A-7 (security register) |
| `sharedRecipes` readable by anyone: find readers, then restrict (rules deploy needs Amelia's go-ahead) | **Deployed 2026-12-07 10:27 ET** with Amelia's go-ahead, from this branch before it merged (live rules = this file; the previous live file was identical except this line). CookPilot's emulator copy matches (CookPilot 9f88011). Still in use: the CookPilot app's share links read one by id. Rollback: release ruleset `62dc0739-7463-45d9-a1b9-5f1e98c1892e` again, or deploy the old line. Until this branch merges, a rules deploy from the production branch would quietly re-open listing |

**Print page architecture (added 2026-12-07).** Amelia asked for a clear path from the 9,600-line
page to genuine separation of responsibilities, not files moved for line count.
[docs/print-architecture.md](print-architecture.md) defines the destination (domain in `lib/book`,
`lib/access`, `lib/render`; one owner per piece of state in `app/print/state/`; features in
`app/print/features/`; the page as a composition root), the rules, the guardrails that stop it
growing back, and eight steps. A-1, A-2, A-3, A-4, A-12 and P-1 are steps of that path; the waves
below schedule them.

| Step | What | Roadmap item | Wave |
|---|---|---|---|
| 0 | Architecture doc, ratchet check, CLAUDE.md rule | new | 1 |
| 1 | `lib/access` + `Access` store | P-1 | 2 |
| 2 | `lib/book/identity.ts` + `BookSession` | A-1 | 2 |
| 3 | `lib/render` | A-4 | 2 |
| 4 | `Toasts` and `Output` stores | A-12 (toast half done in Wave 1) | 2 |
| 5 | `lib/book/document.ts` + `BookStore` (settings, then content and undo) | new | 3, alongside Studio |
| 6 | `Workflows` | A-2 | 3 |
| 7 | Features read stores; UI state moves with them | A-3 | 3 |
| 8 | Page is a composition root; budgets at their floor | | 3 |

Done when: `app/print/page.tsx` holds no domain state (a few hundred lines, effects for route and
hand-off only), every row of the ownership tables in the architecture doc has one owner, and Studio's
features were built in their owners rather than the page.

**Initiative 1: the order** (architecture steps are in docs/print-architecture.md)

| # | Step | Status |
|---|---|---|
| 1 | P-1 step 1: Print and card downloads ask one rule (`lib/access/cardJob.ts`, parity test) | Built on `claude/p1-access` (52cfb989); not shipped |
| 2 | P-1: a data-driven plan model for today's products (Pro, single themes, per-book unlocks, gift credits, partners); server routes, then every browser purchase check, then the `Access` store. Studio later adds a plan row, not logic | Built on `claude/p1-access`: plan model (b03947a9), server routes (74b9e8ac), browser gates and `app/print/state/access.ts` (03fd30a6); not shipped |
| 3 | Book capacity guard: adding recipes stops with a clear message before a book would pass ~80% of one document; every way a recipe gets in | Built on `claude/p1-access` (lib/projectCapacity.ts); not shipped |
| 4 | A-1: one owner for "which document is this" (shadow, switch, delete the refs) | Shadow built on `claude/p1-access`: `lib/book/identity.ts` (attachment, revision, check, kept) runs beside the page's fields in `app/print/state/bookSession.ts` and reports `book_identity_anomaly`; zero anomalies across the real-page save tests, and every identity event (including emptying a kept card job and opening a link over newer device edits) now has a real-page test that fails if the model disagrees. Ships after P-1's report. Then, in its own release once production stays quiet: model opening (`projectLoading`, `loadedProjectIdRef`, `appliedProjectIdRef`, `projectAccess`), the working id (`projectIdRef`, `meta.projectId`), conflicts (`conflictProjectId`) and `currentProject`'s fallback chain; switch saves to read the model; delete the refs |
| 5 | A-5: split large books across documents (after A-1, which gives the save one owner), with the device backup moved off shared localStorage | Built on `claude/p1-access`, not active: the reader for split books (on), the writer behind `SPLIT_CONTENT_WRITES` (off), shrink and delete cleanup, the older-release guard, scripts; CookPilot's storage sweep fix on its own branch, not deployed. Device copy: designed, not built. See "A-5 and A-6: built, and what each step waits on" |
| 6 | A-4: one render context for every renderer | Built on `claude/p1-access`: `lib/render/context.ts`, read by `/print` and `/export` (interior and cover wrap; card downloads render through `/export`). Removed two drifts: `/export` still turned photos on for an own-photos book with none added (page changed 12-01), and the cover wrap fell back to Classic where the interior falls back to Document. Found and fixed on the way: `/api/card-export` checked Pro against the theme's look but printed the request's top-level size (35b4081e, tested). The harness sweeps sizes on purpose and stays as it is |
| 7 | `Output` store (the rest of A-12) | Built on `claude/p1-access`: `app/print/state/output.ts` (`usePrintOutput`, `useCookbookExport`); `lib/printAttempt.ts` unchanged. Pressed on the real `/print` from a hand-off link, beside a production build: iPhone 15 Safari (iOS 17.5 Simulator) opened its sheet on one tap with the recipe on page 1 in two fresh tabs, as production did, and Cancel brought back the button and the one-time prompt; Android Chrome (rp-pixel) opened its dialog with the recipe on one Letter page, and Back brought the prompt. The very first print after the Simulator booted showed a blank preview once and didn't recur |
| 8 | `lib/book/document.ts` + `BookStore`: settings, then content and undo | Settings built on `claude/p1-access`: `lib/book/settings.ts` (the rule for opening a saved project's settings, characterization-tested against the page's old inline code) and `app/print/state/bookSettings.ts` (the nine settings and ten look setters; same storage keys, same undo adapter). Content started: the print job (which recipes and pages print, in order, the stored copy, the projection onto the queue, and the settle mark) is `app/print/state/printJob.ts` with its edits in `lib/book/document.ts`. Pending deletes too: `app/print/state/pendingDelete.ts`, with what confirming each kind removes in `lib/book/deletion.ts` (characterization-tested against the page's old confirm code for every kind). The sort too: `app/print/state/bookSort.ts` (the "Sort by" switch, the standing A–Z, the custom-order snapshot), with its rules in `lib/book/sort.ts`. Undo and redo too: `app/print/state/bookHistory.ts` wires the one history to the meta, queue, job and settings; which settings an undo writes back is `changedHistorySettings` in `lib/book/settings.ts`. Linked recipes too: `app/print/state/linkedRecipes.ts` (reconciling, both toasts, the rail's "Also in" note). The queue and project meta already have owners (`lib/queue.ts`, `lib/project.ts`), so the BookStore's content is now out of the page; what still writes to them from the page is workflows, which is A-2. Next: A-2 |
| 9 | A-2: workflows | Started on `claude/p1-access`. Import landing and Swap recipe first (bug history: recipes landing on the first page, a failed swap leaving the old recipe beside the failure): the three pending-add states are one add target, and where finished imports go, whether they complete a swap and how a swap ends are `lib/book/landing.ts` (characterization-tested against the page's old effects); `app/print/state/importLanding.ts` owns the target, the swap and its effects. The follow-ups too: a save, a Pro checkout and a cookbook purchase pressed signed out, and recipes a full free preview held back, are `app/print/state/followUps.ts`; when the rebuilt page is ready for them is `lib/book/followUps.ts` (characterization-tested over every readiness combination). Focus after import and the deck following a new recipe read the deck's own state throughout, so they move with the deck in A-3 |
| 10 | A-3: features read stores; the page becomes a composition root, budgets at their floor | Started on `claude/p1-access`, one feature at a time: each moves into `app/print/features/<feature>/` as a hook taking the stores it reads, with its effects keeping their order, then the page turns into providers and layout with features reading context. Photos first: every page's photo control and picker, the book-wide Photos choice and the "Every recipe" tip are `app/print/features/photos/`; then the rail's drag and drop, `app/print/features/rail/`, deck navigation with the focus-after-import effects, `app/print/features/deck/`, the config panel's card fields and page settings, `app/print/features/config/`, the organizer, `features/organize/`, making a cookbook, `features/cookbook/`, and downloads, `features/print-button/`. BookSession's opening and autosave effects moved as whole blocks to `app/print/state/` (`openProject.ts`, `autosave.ts`), called where the blocks stood, so not one effect changed place. The page and rail drags got e2e coverage first (`e2e/rail-drag.spec.ts`). By 2026-12-07 the JSX lives in panes, the Print button's handlers in `features/print-button` (pressed in the simulator and emulator), and the page is 1,881 lines against 8,022 at the first slice. One planned step was dropped: a single page-wide context that every pane reads. It would move the long prop lists into one object rather than remove them, and give up each pane's typed props. What is left is real ownership: lift the stores the page still creates (queue, project meta, settings, output, toast, BookSession) into providers so features read them directly. Each provider changes effect order (a child's effects run before its parent's), so each lift gets its own order check against the e2e suite, one store at a time. Left in the page for a cycle with the photo controls: `updateRecipeAndRevealPhoto` and the photo-tip effect. Lifted so far into `PrintStoresProvider` (`app/print/state/stores.tsx`): queue, print job, project meta, book settings, the pending delete, the toast, BookSession's identity and save state, the cookbook export, and the print output. The stores' effects run in a `StoreLifecycles` child rendered first, so they still run before the page's, in the page's old order; the print output's beforeprint/afterprint listeners were pressed in the simulator and emulator. Sign-in stays in the page (its redirect effect orders the sign-in follow-ups). Then the page's UI state (open dialogs, the Add dialog's purpose, where the deck moves next; `uiState.ts`), the import's recipe choice, the book's sort with its standing A–Z effect, and the Add target; and every store now keeps its functions' identity, so a context changes only with its own data. The composition root's store work is done at 1,791 lines (from 8,022), 7 useState, 15 useEffect, 12 useRef: every book, output and UI store is provided, and what stays in the page is deliberate (sign-in and what hangs off the user, i.e. the account profile, access and purchases; undo, which waits on the page's loading and build state; the layout shell's own state; and the photo controls' cycle). Then (after production was merged) the recipe edit and its reveal rule, which ended the photo controls' cycle, and the Pro checkout workflow; 1,669 lines. **A-3 complete** (Amelia, 2026-12-07): no further extraction unless it solves a real architectural problem. |
| 11 | A-6: legacy data audit | **Closed 2026-12-09: compatibility retained on purpose, nothing migrated.** The production count (read only) found 3 of 108 projects still inline (none cookbooks, last touched August), 2 `stashedCookbook`s (September), and 2 accounts whose purchases exist only in the pre-namespace profile. Amelia chose to keep every read path rather than migrate. See "Retained on purpose" |
| 12 | A-7: Next 15 / React 19 and the dependency refresh | **Shipped** PR 498, 2026-12-09. Its report stays below ("A-7: Next 15.5 / React 19 and the dependency refresh") |
| 13 | S7 `frame-ancestors`, `Permissions-Policy`, CSP report-only; M9 recheck | After E-1 merges (both edit `next.config.mjs` headers); checked on staging with PostHog's heatmap |

On watch with their triggers, not deferred: M1b, A-10, F3/F9/F11, S4, C1.

> **Source of truth for releasing (2026-12-08):** the release checklist at https://claude.ai/artifact/5MBt633tJavY9AnZjbJfAC. Five releases in this order: F (small fixes), P (performance), A-7 (framework), R1 (purchase rules, PR 476), R2 (the rest of the architecture as one release: A-4, Output store, A-3, split-book reader). Gates are evidence-based per release, with 24 hours only after R2. The per-release rows in the table below (1 to 5, 24-hour reports) are the earlier plan, kept as history.

**Releases: staging first** (reassessed 2026-12-07, late, when the environments initiative was close to done; Amelia: keep PR 476 open, hold deployment until it can be tested in staging)

Staging (`docs/environments.md` on `claude/environments`) changes what each release can be checked against before customers see it: isolated Firebase data, sandbox billing, seeded test accounts and books, and a private URL. It does not replace production observation where the point is real traffic (the A-1 shadow's quiet week, each release's 24-hour report). So every release now goes **branch, then staging rehearsal, then production**, and the 24-hour report gate between releases stays.

Why hold PR 476 rather than ship it now: its preview, today, writes **production** data (Vercel Preview still has production's variables until environments step 4), so its manual checklist can't be run on real purchases without touching customer accounts or billing. Its riskiest parts are money paths (the plan model deciding who may print and download, three server routes that check purchases) that are only properly checked with sandbox purchases of every product, which staging has and production can't offer safely.

| Release | Contents | Staging rehearsal before production | Production gate after | Status |
|---|---|---|---|---|
| Fix | Editor keys: Home, End, Page Up and Page Down move the caret in every field on the deck, instead of scrolling the deck and closing the field (`claude/neighbour-ingredient-focus`, 52e9450f and 5842eebe, from production) | None needed: no data, money or sign-in. Pressed on a Mac in Chrome and Safari from the preview | 24-hour report | Built and tested; refreshed onto production and pushed 2026-12-08 (`ebebdc90`, preview on staging; `PrintDeck`'s line budget 2440 to 2442 for the two lines it adds, reason in docs/print-architecture.md). No PR yet. Can ship any time on Amelia's say-so |
| E-1 | Environments: the guard, previews become staging (separate initiative, `docs/environments.md`) | Its own checklist | Drift check clean | **Shipped** 2026-12-08 (PR 481) |
| A-7 | Next 15.5, React 19, dependency refresh (`claude/next15-react19`) | Staging runs production's commit first, then A-7, through A-7's "What staging must cover" list: every sandbox purchase, phone sign-in redirects, middleware and rewrites, the server routes, HEIC on an iPhone, Print on real phones and Mac Safari | 24-hour report | Built; refreshed onto production and pushed 2026-12-08 (`9e71aa98`): verify and e2e green, builds on staging. Next: its staging run, then Amelia's say-so |
| 1 | P-1, capacity guard, A-1 shadow, card-download size fix (PR 476) | The PR checklist on the staging preview, plus sandbox purchases of Pro (monthly and annual), a cookbook, a single theme, a gift credit and a partner account, each then printing and downloading; card export and cookbook PDF refused without the purchase; capacity guard on seeded 175 and 400-recipe books; two browsers on one account (A-1 shadow reports nothing) | 24-hour report; then the A-1 shadow's quiet week on real traffic | PR open, refreshed onto production 2026-12-08 (`28f320ca`), every check green, preview on staging. Next: its checklist on staging (sandbox purchases need Amelia), then her say-so |
| 2 | A-4 render context | Seeded books export (interior, cover wrap, cards) on staging's renderer match production's for the same books | 24-hour report | Built on `claude/p1-access` |
| 3 | `Output` store | `/print` pressed from staging's hosted URL: Simulator, emulator, and a real iPhone via `/print-check` | 24-hour report | Built; pressed in the Simulator and emulator |
| 4 | A-3: stores in providers, features read them, the page as composition root (the largest print-page change) | Full e2e, then a staging pass over every flow the providers touch: import landing and swap, sign-in follow-ups on a phone (real redirect, which the emulator and e2e stubs can't do), autosave and conflicts across two devices, cookbook purchase and Add more, Print | 24-hour report | Built on `claude/p1-access` |
| 5 | A-1 switch (saves read the model), then the refs deleted | Rehearsed on seeded multi-device books | Needs the shadow's quiet week first | Not built |

Releases 2 to 4 were cut from one branch and can't land before release 1 without dragging P-1 in; they're split by cherry-pick as release 1 was. Production moves under them, so each release branch is refreshed onto production before its staging pass.

**Integration and release order** (2026-12-08, once A-7 and the editor fix were built)

Four branches are open, all unpushed: the architecture (`claude/p1-access`, with PR 476's `claude/release-1` cut from it), environments (`claude/environments`), A-7 (`claude/next15-react19`) and the editor fix (`claude/neighbour-ingredient-focus`). Where they meet:

| Pair | Shared files | What happens at merge |
|---|---|---|
| A-7 and architecture | `package.json` (scripts vs versions, merges clean), `components/print/PrintConfigPanel.tsx` (the same one-line type change, merges clean), this file (conflict: keep both sections) | Plus React 19 types the architecture code never met on 18: the global `JSX` namespace is gone (fixed on the architecture branch, 46319c57, works on both) and `ConfigPane`'s `configPanelRef` must become `RefObject<HTMLElement \| null>` (one line that only compiles on 19, so it is made in the merge). Bundle: A-7 adds about 7 kB to `/print` and the architecture 20 kB, so the merge lands near 467 kB against the 465 budget: re-measure with `npm run audit:bundle` and decide there |
| Environments and either | `package.json` scripts | Clean |
| Editor fix and architecture | `scripts/print-architecture-check.mjs` (`PrintDeck`'s budget line) | One-line conflict: keep 2442 and the architecture's `props: 95` |

**Order:** the editor fix whenever Amelia says (a customer bug, no shared files); E-1; **A-7 alone**; then architecture releases 1 to 5, each refreshed onto production, which by then runs Next 15.

Why A-7 goes before the architecture rather than after it:
- **One variable per release either way.** With A-7 in production first, every architecture release rehearsed on staging differs from production only by architecture, and A-7's own rehearsal differs only by the framework.
- **The architecture is five serial releases** with a 24-hour report between each and the A-1 shadow's quiet week before release 5. A-7 behind them would mean weeks of re-resolving its lockfile against production while Next 14 stays out of support (26 advisories open, none reachable today; see the security register).
- **A-7 is ready:** built from production, verify and e2e green, Print pressed in the Simulator and emulator.
- If A-7's staging rehearsal finds something, release 1 does not wait: it goes out on Next 14 as built, and A-7 follows once fixed.

**Keeping A-7 independently testable.** The architecture branch does not merge A-7 until A-7 is in production; it merges production as it always has. On staging, three runs, never mixed: production's own commit (the baseline); A-7 alone against that baseline (a difference is the framework); and the architecture branch as built, on Next 14, against the same baseline (a difference is the architecture; this is the build for Amelia's performance and reliability audit). The combination is built only after A-7 ships, by merging production into the architecture branch, and gets its own full regression before release 1.

**Trial merge, 2026-12-08** (a throwaway checkout, discarded; nothing merged into any branch): architecture + A-7 + editor fix. Conflicts: this file only. Type errors: the `JSX` namespace in seven feature panes (fixed at source since) and the one `configPanelRef` line. It also exposed A-7's own clean-checkout failure (`vite/client`), fixed on A-7. The combined run's results are in [docs/architecture-staging-plan.md](architecture-staging-plan.md).

**Coordination with the environments work (so neither duplicates the other).** The two branches overlap in one file (`package.json` scripts, trivially). Architecture uses what environments builds rather than its own copies: staging's seed (test accounts, books at 12, 175 and 400 recipes, legacy-shaped documents) is the data for the capacity guard, A-5's migration rehearsal and A-6's dry run; `scripts/productionWriteGate.mjs` guards any architecture script that writes (A-6's cleanup will); `npm run audit:legacy-data` already takes `RP_AUDIT_PROJECT=recipeprinter-staging` and only reads. Nothing in the architecture work adds infrastructure.

**What needs staging, what needs production, what needs neither**

- Needs staging before production: everything money-touching in release 1 (sandbox purchases of each product), RevenueCat webhook to the entitlement mirror (the access fallback), real-domain sign-in redirects on phones (the follow-ups A-2 and A-3 moved), real-iPhone presses on a hosted `/print`, multi-device save and conflict on one account, A-5's split-document migration and A-6's cleanup dry run on legacy-shaped data.
- Needs production observation: the A-1 shadow's quiet week (`book_identity_anomaly`), each release's 24-hour report (`scripts/reliability-report.mjs`), A-6's real counts (read only, Amelia's key).
- Needed neither, and done: A-3 (complete at 1,669 lines), A-5 and A-6 built inactive, A-7 on its own branch, the editor-key fix on its own branch.
- **Getting the architecture onto staging** (for full testing and Amelia's performance and reliability audit): blockers, switches and the checklist are in [docs/architecture-staging-plan.md](architecture-staging-plan.md).
- Waits on E-1 merging: S7 `frame-ancestors`. Environments rewrites the same `headers()` block in `next.config.mjs` (its noindex header), so building S7 first guarantees a conflict; on top of E-1 it is checked on staging, where PostHog's heatmap (it frames the site, `us.posthog.com`) and any partner embed can be tried before customers. `/print-check`'s own frame is a `srcDoc`, which the header doesn't touch.

### A-5 and A-6: built, and what each step waits on (2026-12-07, late)

Amelia: build and test what can be done without staging or production; activate nothing early, touch no production data.

**A-5 built on `claude/p1-access` (inactive)**

- `lib/projectContentParts.ts`: a book whose recipes pass 750 KB is saved as `content/part-0` … `part-N` (about 700 KB each) in the same transaction as its parent, which records `contentVersion: 3`, `contentParts` and `contentWriteId`. It goes back to `content/main` under 500 KB, so a book near the line doesn't switch every save. Every book under the line keeps exactly today's form. `SPLIT_CONTENT_WRITES` is **off**: nothing writes parts yet.
- The reader (`loadPrintProject`) understands split books now, and refuses one with a missing part or a part from another save rather than opening it with a gap. A split book costs one extra round trip to open; every other book opens exactly as before.
- **Older-release guard:** a split book has no `content/main`. A tab on an older release reads the parent, finds recipes aren't inline, finds no `content/main` and refuses to open the book, rather than showing part of it and autosaving that over the rest. Tested.
- Shrinking deletes surplus parts in the same transaction. Deleting a book removes every part id a book can have (at most 16) without reading which exist, so a slow phone line can't hold the delete (the 2026-11-29 rule; an existing test caught a first version that read first). A settings-only save keeps writing only the parent.
- Limit with splitting on: 3 MiB of saved recipes (about 1,350 website or 2,600 Paprika recipes), set by the tab's sessionStorage copy and the cookbook PDF request, not by Firestore. The capacity guard and the save guard read it through `contentLimitBytes()`; with the flag off both are exactly today's 1 MiB figures.
- Scripts: the support snapshot and the A-6 audit read split books.
- Tests: `lib/projectContentParts.test.ts` (split and join at every part size, refusals, the form choice) and `lib/printProjectContentParts.test.ts` (save, open, grow, shrink, back to one document, settings-only save, a missing or foreign part, delete) against the in-memory Firestore, with writes switched on in the test only.
- No Firestore rules change: `content/{contentId}` already allows any id.

**Found on the way: CookPilot's storage sweep.** `functions-pdf/src/storageSweeps.ts` decides which photos are still used by reading each project's parent and `content/main` only. With split books, every photo referenced only from a later part would be deleted. Fixed on CookPilot branch `claude/a5-content-parts-sweep` (4ea39d1: read the whole `content` collection, the same result for every book today). **Not deployed; it must be live before `SPLIT_CONTENT_WRITES` is turned on.**

**A-5 not built: the device copy** (design under "Device backup in IndexedDB"). The tab keeps the book in sessionStorage and the device backup in localStorage (~5 MB, shared with the shelf), both read synchronously at mount; `StoreLifecycles`' order depends on that. IndexedDB is asynchronous, so moving the copy there means /print waits for a read before its stores hydrate: a real change to the page's start-up order, which needs its own design pass and its own release, with the Simulator and emulator. Until then the 3 MiB limit keeps a split book inside today's copies. Large books do lose the device backup when the shelf has filled localStorage (it already fails quietly and reports, N-8); the account copy is primary for them.

**A-5 activation, in order** (each step its own release through staging)

| Step | Needs | Where checked |
|---|---|---|
| 1. Ship the reader (this branch, writes off) | Its release slot | Staging: every existing book opens and saves as before |
| 2. Deploy CookPilot's sweep fix | Amelia's go-ahead (shared production backend) | Staging functions first; `env-drift-check` |
| 3. Wait until no open tab predates step 1 | Time: tabs and service workers age out; a week is ample | Production |
| 4. Turn on `SPLIT_CONTENT_WRITES` | Steps 1 to 3; a rehearsal on staging's seeded 400-recipe book (and one built past 750 KB) | Staging, then production with the 24-hour report |
| 5. Device copy to IndexedDB, then raise the limit | Designed ("Device backup in IndexedDB"); built when its trigger holds, then its own release | Staging, Simulator, emulator |

**A-6 built on `claude/p1-access`**

- `npm run migrate:legacy-data` (`scripts/legacy-data-migrate.mjs`): moves projects still in the pre-split inline form into parent + `content/main`. Dry run by default (prints each project's sizes and recipe count); `--apply` writes one transaction per project, re-reading it first and skipping any that changed since. It keeps `revision` and `updatedAt`, so an open tab saves on without a conflict. **`--apply` refuses production in this version**: production writes come after a staging rehearsal, through environments' `productionWriteGate.mjs`, with Amelia's go-ahead.
- The transform (`scripts/legacyMigration.mjs`) is tested against the app's own split (`lib/legacyMigration.test.ts`), so script and app can't drift.
- The audit and the migration share `scripts/firebaseAdminFromNpx.mjs`; both take `RP_AUDIT_PROJECT=recipeprinter-staging`.

**A-6 decided (2026-12-09): keep every compatibility path.** The production count (`npm run audit:legacy-data`, read only) and Amelia's call on each:

| Leftover | Count | Decision |
|---|---|---|
| Inline projects (`isInlineDocument` paths) | 3 of 108, none cookbooks, last updated 2026-08-05 to 08-27 | Keep the reader. The migration script stays built and unused |
| `stashedCookbook` (six readers) | 0 inline, 2 in split content, last updated 2026-09-13 to 09-14 | Keep the readers |
| Pre-namespace profile `users/{uid}`, read under the namespaced one by `lib/recipePrinterUserProfile.ts` and `lib/server/printPass.ts` | Entitlements: 36 accounts, **2 only in the old profile**; sync time 36, only-old 2; first-cookbook grant 13, only-old 0 | Keep both reads. The 2 old-profile-only accounts stand in `lib/legacyPurchaseRecords.test.ts` for every mirrored entitlement, at both readers, so pricing work can't drop them. On the server the mirror is the only source (card export, cookbook PDF, print pass) |
| Old recovery keys (`lib/workingDraft.ts` `LEGACY_KEYS`) | Uncountable (browsers only) | Keep the reader: we can't tell whether anyone still relies on it. The 2027-02-19 removal proposal is withdrawn |

**What needs what (A-5 and A-6)**

- Done now, no staging or production: everything listed as built above, and its tests.
- Needs staging: A-5 step 1's check that every existing book opens and saves unchanged on real Firestore (the in-memory tests model it); step 4's rehearsal on a seeded large book; the inline migration's rehearsal on legacy-shaped seed documents; CookPilot's sweep on staging functions.
- Needs production: A-5 step 3's wait (A-6's counts were read 2026-12-09); the go-aheads for CookPilot's deploy, turning writes on, and any production migration.

### Device backup in IndexedDB: designed, waits on its trigger (2026-12-08)

**Not built, on purpose.** Production has recorded no `working_draft_backup_failed` since the event shipped on 2026-12-07 (read-only PostHog, 2026-12-08: 0 events; only about 1.5 days of data). With split writes off, nothing needs a device copy over today's limits. Building it now would change how a fresh `/print` tab starts with no customer problem behind it. **Build it when either holds:** `working_draft_backup_failed` reaches a few people a week, or A-5 needs a limit above 3 MiB (step 5 of the activation).

**The design**, so it is ready:
- **The tab's copy stays in sessionStorage**, read synchronously, so `StoreLifecycles` and every mount effect keep their order. Only the device backup (`lib/workingDraft.ts`, today localStorage `recipeprinter:working-draft:v2`) gains IndexedDB.
- **Write:** `saveWorkingDraft` keeps writing localStorage first. When that fails (quota), it removes the now-stale localStorage snapshot (a remove works on a full origin and frees its size), puts the same snapshot in IndexedDB (one store, one key, last write wins; IndexedDB runs transactions on one store in the order they start), and writes a few-byte pointer, `recipeprinter:working-draft:idb:v1` = `savedAt`, to localStorage. While writes keep failing over, it stays in IndexedDB. A later localStorage success removes the pointer and the IndexedDB record.
- **Read:** `recoverWorkingDraft` is unchanged when the pointer is absent: everything stays synchronous, so every tab that works today starts exactly as today. Only a fresh tab (nothing in session, not yet recovered) that finds the pointer waits: an async `prepareWorkingCopy()` runs before the print page's stores mount (a gate around `PrintStoresProvider`, showing the page's existing loading state), copies the IndexedDB snapshot into sessionStorage exactly as recovery does, and then mounts. From there on, the start-up order is today's. The homepage and Projects, which also read the working copy, take the same gate, or they would mark the tab recovered before the async read lands.
- **What can't go wrong silently:** a failed IndexedDB read or write reports `working_draft_backup_failed` with a `store` property and falls back to no recovery, today's behaviour on a full origin. A pointer with no record means no recovery.
- **Tests when built:** a unit test of the write fallback and read gate against `fake-indexeddb`; an e2e that fills localStorage, edits, closes the tab and recovers in a fresh one; Safari private mode (IndexedDB is available but small) in the Simulator; the Simulator and emulator for start-up order.
- **What it unlocks:** raising `SPLIT_CONTENT_LIMIT_BYTES`. The cookbook PDF request (4.5 MB on Vercel) is the next limit after the device copies.

### The architecture audit of 2026-12-06, checked against what was built (2026-12-08)

The two audits that started this roadmap (static review, then measurement) were re-read finding by finding against the code on `claude/p1-access` and production. Most of the gaps were findings the first pass listed and the roadmap never recorded once the second pass "moved them down".

| Finding (12-06) | State now | |
|---|---|---|
| Print page 9,530 lines, 102 useState, 76 useEffect, 58 useRef | 1,669 lines, 7, 15, 12; ratchet in verify and CI | Done (A-3) |
| 35 hand-kept effect dependencies (`exhaustive-deps` suppressions) | 8 in the page; 39 across `app/print`. Most moved with their effects rather than went away | Partial. They now sit beside the state they read, which is where they can be reviewed. Removing them is not a goal on its own |
| Card downloads drop settings; renderers assemble context by hand | N-3, then A-4's one render context | Done (A-4 ships in release 2) |
| No security headers | `nosniff`, `Referrer-Policy` live; `frame-ancestors` waits on E-1 | Partial. **`Permissions-Policy` and the report-only CSP were never recorded; now in S7** |
| Rate limits per instance | Measured volume doesn't justify it | Watch (M1b) |
| Projects list reads whole collections, six callers | One read in flight per account | Done (A-9) |
| Legacy read paths: `stashedCookbook`, inline v1 documents, old recovery keys | Counted 2026-12-09 | Retained on purpose (A-6 closed) |
| Legacy profile merge "no longer exists" | **Wrong: it is live** (client and server read `users/{uid}`) | Counted 2026-12-09: 2 accounts depend on it. Retained on purpose, covered by `lib/legacyPurchaseRecords.test.ts` |
| `print.css` is one 15,112-line file; dead CSS | 15,153 lines | **Never recorded. Later**, with a trigger: the next time a theme stacking or print-media bug needs a fix there. Split without rewriting, byte-identical built CSS, layout sweep green |
| Two HEIC decoders; `heic2any` 0.0.4 is unpublished and works only by patching `URL.createObjectURL` | Unchanged; A-7 refreshed libheif-js to 1.23 | **Never recorded. Later**, after A-7: libheif-js only, compared on an iPhone for speed and memory (`e2e/heic-photos.spec.ts` covers correctness) |
| `lib/parser.ts` named like a parser (invites a parser fix here) | Comment at the top says what it is (2026-12-08) | Rename later, when fewer branches are open (13 importers) |
| `usePremiumTemplatePurchase` owns entitlements | Purchase decisions moved to `lib/access` and the `Access` store (P-1); the hook remains the RevenueCat source | Done in substance; no rename needed |
| Stale docs read as instructions | `audit-status.md` superseded; `project-model.md` status updated 2026-12-08; `firebase-inventory.md` was accurate | Done |
| A deleted test swept into an unrelated commit | Sessions stage files explicitly (memory rule) | Decided: no hook unless it recurs |
| Nothing owns "which document is this" | Model in shadow (A-1); the switch is release 5 | In progress, on purpose: the switch needs the shadow's quiet week |
| Workflows as state plus effects (about 10 pending states) | Import landing, swap and the sign-in and purchase follow-ups became explicit rules (`lib/book/landing.ts`, `followUps.ts`); the deferred print, focus after import and open-on-arrival moved to their owners with their effects | Partial. The ones with bug history are done |
| Copy used as control flow (toast actions) | Toasts carry their action | Done (A-12) |
| **Prop surfaces: PrintDeck 95, PageRail 66, config panel 50** | **95, 64, 50.** A-3 moved state out of the page into stores and panes; the panes still hand these components the same props, and load render counts are unchanged (performance rerun above) | **Not addressed.** The one structural finding A-3 didn't resolve. Not done now (A-3 is closed and this is not causing bugs today); do it inside the next feature that has to change one of these components (Studio's layouts will change the deck), by having that component read the stores it needs |
| Safety-net tests before touching identity | N-9 | Done |
| Every committed edit writes the whole book twice (session + device) | Unchanged | Fine at measured sizes; the device-backup design above is where it would change |
| Theme switch re-measures the whole book | Unchanged | Watch (A-10) |
| Bundle doubled in three months | Budget in CI | Done (A-8) |
| Stale-chunk errors after deploys | Handled in code: `lib/retryChunkLoad.ts`, `app/print/error.tsx` | Done |
| 502s with no reason; no `unhandledrejection` capture; silent device-backup failure; local verify red; no 1 MiB guard | N-7, N-8, N-1, N-6 and the capacity guard | Done |
| Next 14 / React 18 two majors behind | A-7 built | Ships before release 1 |
| Cookbooks owning their own recipes (`project-model.md`) | Not built | With Studio and custom layouts |

**Open print bug found 2026-12-07 (isolated on branch `claude/ios-first-print`; does not block the architecture work):** on iPhone Safari the first `/print` print after Safari launches comes out with page 1 blank (an 11 KB PDF; a good one is 47 KB). Status: **reproducible in the iOS 17.5 Simulator (iPhone 15), production included; unconfirmed on physical hardware** (Amelia is checking her iPhone; other iOS versions and devices may differ either way). Findings so far: only page 1 is unpainted, layout is identical to a good print, nothing inside the app's layout wrapper paints on page 1 while a body-level marker does; not caused by the Print button's code, our print handlers, the Safari-only card rules, the deck's transform, scroll container or fixed frame, hidden previews, load timing or page weight (43 elements in print). Safari's own Share > Print works. Next: the physical-device result, then a recorded probe, failing test and fix, shipped on its own. Detail: memory note `ios-first-print-blank`.

**Existing print issue, tracked to address later:** on iPhone Safari a Letter recipe card (1045 px) is taller than the printable area left by Safari's own header and footer, which CSS can't remove, so the card's last line ("Printed with RecipePrinter") spills onto a second sheet, warm or cold. Separate from the blank page 1. A fix would shorten Letter cards for iPhone Safari's printable height, as its own change with its own recording.

**`/print` as it shrinks** (`app/print/page.tsx`; budgets in `scripts/print-architecture-check.mjs`
drop with each row; target: a composition root of a few hundred lines)

**Later, on the merits:** A-10, S4, F3/F9/F11, M1b, and "Leave alone". A-7 (Next 15 / React 19)
was built early, on its own branch from production; it ships only after a staging rehearsal (report
below).

### A-7: Next 15.5 / React 19 and the dependency refresh (built 2026-12-07; shipped PR 498, 2026-12-09)

On `claude/next15-react19`, cut from production (`5158bc15`), two local commits, not pushed. This is
the report for row 12 of the Initiative 1 table on `claude/p1-access`. Ships branch, then staging,
then production, on Amelia's say-so.

**What changed.** Next 14.2.35 → 15.5.29; React and React DOM 18.3 → 19.2 (App Router runs Next's
own bundled React 19.2, and the top-level copy the unit tests use is kept on the same line);
eslint-config-next 15.5.29; React 19 types. Refreshed within existing ranges: Firebase 12.15 → 12.19,
RevenueCat purchases-js 1.46 → 1.81, posthog-js 1.422 → 1.457, libheif-js 1.19 → 1.23,
qrcode-generator 1.4 → 1.5, Playwright 1.63 → 1.65, puppeteer-core, PostCSS, Autoprefixer. Majors,
for the audit: Vitest 2 → 4 and sharp 0.34 → 0.35.6. Kept: ESLint 8 with `next lint` (both still
supported by 15.5; the move to ESLint 9 and the ESLint CLI goes with Next 16), Tailwind 3,
TypeScript 5, `@types/node` 20, Firebase 12 (13 is a major).

**What the upgrade forced, and the fix.**
- Dynamic route `params` are a Promise: `/[slug]`, `/print/[slug]`, `/redeem/[code]` and the `/p`,
  `/partner` and `/welcome` route handlers await them. Nothing used `cookies()`, `headers()`,
  `searchParams` props, `useFormState`, `forwardRef` or `request.geo`.
- Fetch caching: no change needed. Every server `fetch` already says `cache: "no-store"`, and every
  GET route handler already declares `dynamic` or reads the request. The build's route table is
  identical to Next 14's: no route moved between static and dynamic.
- React 19 types: `useRef<T>(null)` is `RefObject<T | null>`, so `useModalFocus` and
  `PrintConfigPanel` accept that; the global `JSX` namespace is `React.JSX` (one test).
- The new hooks lint rule reads any function named `use` as React's `use()`; a test helper in
  `lib/workingDraft.test.ts` is renamed.
- `.eslintrc.json` is `root`: a worktree sits inside the main checkout, and ESLint 8 merged in the
  parent's config, which failed once the two had different eslint-config-next versions.
- Next 15 writes `target` into `tsconfig.json` and a routes reference into `next-env.d.ts` on every
  build; both are committed as a default `.next` build writes them. A build with `NEXT_DIST_DIR`
  rewrites the `next-env.d.ts` path: don't commit that.
- Vite 8 (under Vitest 4) compiles with oxc, not esbuild: `vitest.config.ts` sets oxc's JSX runtime.
- CI's Playwright container follows the installed version (`v1.65.2-noble`, caught by the
  `playwrightImage` guard test).
- Bundle budgets: the framework chunks every page shares went from 88.7 to 104 kB while the pages'
  own chunks did not grow, so every route gained 5 to 9 kB. Budgets raised by that (`/print` 446 kB of
  450, `/projects` 270 of 275, `/` 226 of 230, others 266), with the reason in
  `scripts/bundle-budget.mjs`.
- The lockfile is written with npm 10 (what CI's Node 20 ships); this Mac's npm 9.9 crashes
  resolving Vitest 4's peers.

**Checks run.** `npm run verify` green (1,858 unit tests). (The first run of it passed only because this worktree sits inside the main checkout and borrowed its top-level `vite`; a clean checkout failed `tsc` on `vite/client`. Fixed 2026-12-08 by declaring `vite` directly, 3a6e0972, and re-checked in a checkout outside the main tree.) `CI=1 npx playwright test
--project=chromium`: 114 passed (all of production's specs; `claude/p1-access` adds two).
`npm run audit:bundle` passes. `lib/printAttempt.test.ts` passes (15). Old-Safari scan of the built
chunks (lookbehind, regex `v` flag, static blocks, 16+ methods): the new framework code is clean;
the only hits are pdf.js (lazy, unchanged) and the known `structuredClone`.

**Print.** `lib/printAttempt.ts` and the print output code are unchanged. Print-related files
touched: `lib/useModalFocus.ts` and `components/print/PrintConfigPanel.tsx` (a type each) and
`app/print/[slug]/page.tsx` (awaits `params`). What did change under the Print button is React and
the Next runtime, so it was pressed on the real `/print` from a hand-off link, served from this
branch's production build: iPhone 15 Safari (iOS 17.5 Simulator) opened its sheet on one tap with
the recipe on page 1, and Cancel gave the button back; Android Chrome (rp-pixel) opened its dialog
with the recipe on one Letter page, and Back brought the "Ready to print your next one?" prompt. Both
as production behaves. The second blank sheet on iPhone is the known Safari header spill.

**npm audit, refreshed.** Production dependencies: 6 findings, none reachable. `@grpc/grpc-js` (via
Firebase 12.19, still pinned at 1.9): server-side flaws, we are a client; Firebase 13 is the fix,
its own change with sign-in tested. PostCSS 8.4.31 inside Next: build time, our own CSS; fixed only
in Next 16. Dev only: `glob` via ESLint 8, until ESLint 9. Cleared by this branch: the critical
`tinypool` and the vite/esbuild chain (Vitest 4), sharp's libvips, libheif and librsvg advisories
(0.35.6), `protobufjs`, `websocket-driver`, `source-map-js` and `nanoid` (refreshed), and Next 14's
remaining 26 advisories including the two image optimizer RCEs (15.5.29).

**What staging must cover.** Things no local test reaches:
- Purchases, all of them, in sandbox: RevenueCat purchases-js jumped 35 minor versions. Pro monthly
  and annual, a cookbook unlock, a gift, a discount code, the Pro portal link.
- Sign-in on a phone: Google and Apple redirect, email code, with the Firebase 12.19 SDK.
- Vercel itself: middleware (canonical-host redirect, country cookie, anonymous owner cookie), the
  social bio and partner redirects, the PostHog and Firebase auth rewrites, `/_next/image` on
  landing pages, and ISR on the SEO pages (hourly revalidate).
- The server routes on Vercel's Node runtime: `/api/card-export`, `/api/cookbook-pdf` (one real
  export each), `/api/parse` with one import, `/api/pdf-link`.
- HEIC photo import on an iPhone (libheif-js 1.23).
- Print on a real iPhone and Android phone, and Mac Safari (the Firestore pause before print).
- Analytics on staging's own PostHog project: events still arrive with posthog-js 1.457.
| Step | Lines | useState | useEffect | useRef | What left the page |
|---|---|---|---|---|---|
| Ratchet set (a86a5fe8) | 9,594 | 100 | 76 | 58 | |
| Production 2026-12-07 (Wave 1, 9836df8f) | 9,542 | 97 | 73 | 58 | Toasts carry their own action; reliability fixes |
| P-1 step 1 (52cfb989) | 9,529 | 97 | 73 | 58 | The card job's Pro locks, to `lib/access/cardJob.ts` |
| P-1 browser gates, `Access` store (03fd30a6) | 9,500 | 95 | 72 | 58 | Every feature gate, to `lib/access/plans.ts`; the hand-off pass and effective customer info, to `app/print/state/access.ts` |
| Capacity guard (d365bfa3) | 9,497 | 95 | 72 | 58 | The size warning threshold, to `lib/projectCapacity.ts` (the guard itself lives in the queue) |
| A-1 shadow (e3109b32) | 9,458 | 91 | 71 | 56 | Book identity (saved id, revision, last saved, ever kept, attach check), to `app/print/state/bookSession.ts`, with `lib/book/identity.ts` in shadow |
| A-4 render context (58572782) | 9,458 | 91 | 71 | 56 | Ten render derivations (photos, links and blurb on, photo style, full-page default, own and website photos, paper colour, quiet theme, contents), to `lib/render/context.ts`; one `useMemo` replaces them, so lines held while the rules left |
| `Output` store | 9,232 | 80 | 67 | 52 | Print's mechanics (press spinner, attempt, whole-deck draw, PDF name, Firestore pause, `beforeprint`/`afterprint`), the deferred print, the cookbook export's seven fields (now one reducer) and the card download's busy flag, to `app/print/state/output.ts`. What to print and what follows a print stay the page's |
| BookStore settings | 9,156 | 71 | 67 | 52 | The book's nine print settings, every theme's look and its ten setters, and how a saved project's settings are read, to `app/print/state/bookSettings.ts` and `lib/book/settings.ts` |
| BookStore print job | 9,110 | 69 | 65 | 50 | The print job's ids, its stored copy, its projection onto the queue and the just-landed settle mark, to `app/print/state/printJob.ts`; its add and remove edits (nine inline writes) to `lib/book/document.ts` |
| BookStore pending deletes | 9,063 | 68 | 65 | 50 | The delete waiting for a confirm, both confirms and the dialog's wording, to `app/print/state/pendingDelete.ts`; what each confirm removes, to `lib/book/deletion.ts` |
| BookStore sort | 8,997 | 67 | 64 | 50 | "Sort by", the standing A–Z and the custom order A–Z replaced, to `app/print/state/bookSort.ts`; the switch and hand-placement rules, to `lib/book/sort.ts` |
| BookStore history | 8,968 | 67 | 64 | 49 | Undo and redo's wiring (the tracked settings, their ref, the four channel adapters), to `app/print/state/bookHistory.ts`; which settings an undo writes back, to `lib/book/settings.ts` |
| BookStore linked recipes | 8,922 | 67 | 64 | 48 | Linked recipes' wiring, its two toasts and the rail's "Also in" note, to `app/print/state/linkedRecipes.ts` |
| A-2 import landing and swap | 8,806 | 63 | 61 | 47 | The add target (three states made one), the swap and the recipe it's replacing, and the three effects that land imports and end swaps, to `app/print/state/importLanding.ts`; their rules, to `lib/book/landing.ts` |
| A-2 sign-in and purchase follow-ups | 8,742 | 62 | 57 | 46 | The save-after-sign-in ref and effect, the Pro checkout and cookbook purchase resumes, and recipes held back until the book is bought, to `app/print/state/followUps.ts`; when they may run, to `lib/book/followUps.ts` |
| A-3 photos | 8,022 | 59 | 56 | 45 | Every page's photo control and picker, the book-wide Photos choice, per-recipe photo choices, crops and the photo-style tip, to `app/print/features/photos/usePhotoControls.tsx`; the picker rows and cover-page names to `photoOptions.ts` |
| A-3 rail drag and drop | 7,626 | 59 | 53 | 42 | The rail's row geometry, where a dragged recipe or chapter lands (page list and organizer grid) and the rail scrolling a new import or chapter into view, to `app/print/features/rail/useRailDragAndDrop.ts` |
| A-3 deck navigation | 7,324 | 55 | 48 | 39 | The current slide and page, zoom, the selected loading card, and the deck following an import to its page (the two follow effects A-2 left behind), to `app/print/features/deck/useDeckNavigation.ts` |
| A-3 config panel sections | 6,778 | 55 | 48 | 39 | The recipe card print fields and the selected page's own settings (look, photo, fields, Delete), with their Look tiles, to `app/print/features/config/` |
| A-3 organizer | 6,588 | 55 | 47 | 38 | Opening and closing the organizer with its FLIP expansion, and its Move to and Remove from chapter actions, to `app/print/features/organize/`; whether it is open stays page state until features read context |
| A-3 cookbook build | 6,378 | 55 | 47 | 38 | The default cover, the scaffold a new book starts from and the build that waits for it to settle, to `app/print/features/cookbook/` |
| A-3 downloads | 6,158 | 55 | 47 | 38 | Recipe cards and cookbooks as PDFs or print-service files, the cover rendered for them and the project the renderer is sent, to `app/print/features/print-button/useExportActions.tsx`; Print itself stays until it can be pressed on the simulator and emulator |
| A-3 opening a project | 5,582 | 53 | 41 | 35 | Loading an account project, applying it once both stores are ready, adopting one made signed out, and the autosave policy, to `app/print/state/openProject.ts`, moved as one block so its effects keep their place |
| A-3 autosave | 5,394 | 53 | 36 | 35 | The autosave after edits, the save after signing in, the retry when the connection returns and the flush when the tab hides, to `app/print/state/autosave.ts`, moved as one block |
| A-3 save state has one owner | 5,340 | 50 | 36 | 25 | The save status, the open-by-link outcome and the ten save refs move from page locals (handed to three hooks) to `useSaveState` in `app/print/state/bookSession.ts`; no effects |
| A-3 save actions | 5,036 | 50 | 35 | 24 | The project as it stands, Save, the write with its queue and generation guard, and conflict overwrite and retry, to `app/print/state/saveActions.ts`; the hide-flush effect joins `useAutosave` (it only republishes a ref read on pagehide) |
| A-3 chapter editing | 4,850 | 47 | 34 | 22 | Which chapter's name is being edited (the rail's UI state, now owned by the rail), adding, moving, renaming with its debounce, opener pages, moving recipes into a chapter and asking to delete one, to `app/print/features/rail/useChapterEditing.ts` |
| A-3 cover pages | 4,737 | 47 | 34 | 22 | Reading, writing and adding the front cover, back cover and dedication, and adding a contents page or a page of the cook's own, to `app/print/features/cookbook/useCoverPages.ts` |
| A-3 cards and cookbook | 4,523 | 44 | 33 | 21 | The Make a cookbook and Print as cards dialogs, the copies a new job starts from and filling a new book from its cards, to `app/print/features/cookbook/useCardsAndCookbook.ts` |
| A-3 Pro upgrade | 4,412 | 42 | 32 | 20 | Whether the Pro dialog is open and what opened it, which Pro features the book uses, its copy, the print paywall reason, the sale banner's Claim Pro and a plan chosen signed out, to `app/print/features/upgrade/useProUpgrade.ts` |
| A-3 add flow | 4,208 | 42 | 32 | 20 | Where Add aims, the import paywall and waiting for Pro status, a blank page, Swap recipe, Try another way and a chapter from the selection, to `app/print/features/add/useAddFlow.ts`; the open-on-arrival effect stays in the page so it still runs before the deck's effects |
| A-3 header controls | 4,028 | 42 | 32 | 20 | The save control on desktop and phone with its sign-in intro, the More menu and the Pro button, to `app/print/features/header/useHeaderControls.tsx` |
| A-3 dialogs out of the JSX | 3,762 | 42 | 32 | 20 | The overlays the page drew inline, split by owner: found recipes and a full book, and the Pro dialog (`features/upgrade/`), the gift and Cookbook ready dialogs, and Make a cookbook with Print as cards (`features/cookbook/`), the Add dialog (`features/add/`), the toast (`features/toast/`). Panes call no hooks, so no effect moved |
| A-3 rail, deck, config, mobile and header panes | 2,955 | 42 | 32 | 20 | The JSX return went from 1,213 lines to 155: `RailPane`, `DeckPane`, `ConfigPane`, `MobileToolbar`, `MobileSheets` and `HeaderPane`. Each takes the values it reads as typed props, written on one line at its call, so from here the line count flatters the page: by size it is 156 KB against production's 456 KB. Those prop lists go when features read context |
| A-3 Print button | 2,635 | 41 | 26 | 16 | `features/print-button`: `usePrintReadiness` (photo warm-up, whole card deck drawn once settled, Safari hand-off photos, the once-per-person feedback offer) and `usePrintActions` (press, warm-up, purchase gates, `printNow`, `handlePrint`, the queued-print effect). Each is called where its effects already ran, so effect order is unchanged; the auto-print effect stays in the page and reads `handlePrintRef`. `ARRIVED_BY_HANDOFF` stays module scope in the page (it seeds storage before the first render) and is passed in. Pressed in the iOS Simulator and Android emulator per the Print rule. |
| A-3 deck model, deletion, keys, account profile, gate screen | 2,193 | 37 | 22 | 16 | `useDeckModel` (rail rows, chapter lookups, arriving imports; memos only), `usePageDeletion`, `useRailKeyboard` (the three listener effects, called where they ran), `ProjectUnavailable` (features/gates). `useAccountProfile` (app/print/state) now owns the four profile states and the effect that loads them, which used to sit 1,300 lines apart; that effect only sets its own state after an async read, so moving it earlier changes nothing. 123 KB. |
| A-3 import gates, arrival pass, organizer and Print-primary state | 1,979 | 32 | 16 | 14 | `useImportGates` (features/add: cookbook room and cap, Buy and stay, the sale claim, choosing recipes, the render-time `configureImportGates`) and `useArrivalPass` (features/upgrade), each called where its run sat. State moved to its owner: the organizer's three states into `useOrganizeMode` (nothing read them before it), the remembered Print/PDF/PNG/JPG choice into `usePrintPrimary`. 112 KB. |
| A-3 phone sheets, photo dialog, organizer Replace, saved-recipes source | 1,881 | 27 | 16 | 14 | `useMobileSheets` owns the phone's sheet, pages panel, chapter menu and size menu state; the effect that answers the photo tip when the sheet closes stays in the page, after the photo controls it reads. `usePhotoDialog`, `useOrganizeReplace`, `useSavedRecipesSource`: state, a callback and a memo, no effects. Left in the page for a cycle: `updateRecipeAndRevealPhoto` (the photo controls take it and it reads theirs). 107 KB. |
| A-3 stores in providers (08a6559d) | 1,791 | 7 | 15 | 12 | Every book, output and UI store lifted into `PrintStoresProvider`; features read them by context. Their effects run in `StoreLifecycles`, first, in the page's old order |
| Production merged (03d595f9, PR 478) | 1,795 | 7 | 15 | 12 | Production's "cookbook instead of Pro" (PR 475) ported into `features/upgrade/useCookbookInstead` with its open state in the page dialogs store; the merged feature added four page lines |
| Recipe edit, Pro checkout | 1,669 | 7 | 15 | 12 | `updateRecipeAndRevealPhoto` (the photo controls' cycle) to `app/print/state/recipeEdit.ts`, its rule to `lib/book/recipeEdit.ts` (characterization-tested against the old inline code over 9,000 combinations; the photo controls' `showNewPhoto` shares it); the Pro checkout workflow to `features/upgrade/useProCheckout.ts`. Neither moved an effect |

### Final comparison: production vs the finished architecture (measured 2026-12-08)

The full report, and the baseline for Amelia's staging audit, is
[docs/architecture-report-2026-12.md](architecture-report-2026-12.md). In short: at 12, 60, 175 and
400 recipes, at full speed and 4x CPU, n=6 (n=4 to 8 at 400), no timing measure differs from
production, for the architecture or for A-7. The architecture costs 1 to 3% heap and 20 kB more
JavaScript on `/print` (the split's minification cost, not new behaviour; budget raised to 465 kB
with the reason in `scripts/bundle-budget.mjs`). The deck, rail and panel render as often as in
production. The panel's renders are mostly callback-only, which costs nothing measurable, so the
prop lists stay under the ratchet instead of being refactored. The two sections below are the
earlier rounds.

### Performance: production vs the refactor (measured 2026-12-07)

The question: does moving /print's state into owners make RecipePrinter faster for customers? Measured,
not changed: `e2e/perf.spec.ts` (opt-in, `E2E_PERF=1`) opens a 120-recipe, 8-chapter cookbook from session
storage on the e2e server (real services blanked, nothing imported or billed), then switches theme six
times, jumps to eight recipes from the rail, and types 40 characters into an ingredient. It records the
browser's own interaction latency (Event Timing, the measure behind INP), React commits and components
rendered (a React DevTools hook stub), long tasks, script, style and layout time (Chrome's Performance
metrics) and heap and DOM size after a forced GC. `scripts/perf-compare.mjs` prints medians.

Production `60fd6f04` against the refactor at `63b13379` (Access, capacity guard, A-1 shadow, A-4,
Output, every BookStore slice), alternating builds, 6 fresh pages each at full speed and at 4x CPU
throttle (roughly a mid-range phone or older laptop). Medians:

| Scenario | Measure | Production 1x | Refactor 1x | Production 4x | Refactor 4x |
|---|---|---|---|---|---|
| Load to idle | time | 1,787 ms | 1,814 ms | 6,064 ms | 6,329 ms |
| Load | components rendered | 29,457 | 30,278 | 26,087 | 26,344 |
| Theme switch | worst / median interaction | 100 / 52 ms | 96 / 56 ms | 324 / 124 ms | 320 / 124 ms |
| Theme switch x6 | components rendered | 66,094 | 66,200 | 67,793 | 65,669 |
| Theme switch x6 | style recalc time | 1,169 ms | 1,170 ms | 5,027 ms | 5,178 ms |
| Rail navigation | worst / median interaction | 120 / 72 ms | 104 / 64 ms | 252 / 240 ms | 256 / 240 ms |
| Typing 40 characters | worst / median keystroke | 72 / 16 ms | 72 / 16 ms | 256 / 28 ms | 264 / 28 ms |
| After load | JS heap / DOM nodes | 13.8 MB / 19,856 | 13.9 MB / 19,819 | 13.7 MB / 19,856 | 13.9 MB / 19,819 |
| After everything | JS heap / DOM nodes | 30.1 MB / 60,233 | 30.2 MB / 60,196 | 30.0 MB / 60,218 | 30.1 MB / 60,010 |

**Result: no tangible change for customers, either way.** Every difference but one is inside the
run-to-run spread (typing's commit count swings between about 16 and 55 in both builds, depending on
whether an autosave lands in the window). That is what this work should show: it moves state into
owners without changing what renders, so it buys maintainability and correctness, not speed.
The one apparent gap, throttled load (+4%), didn't survive a second round with the build order
reversed (refactor first, 4 pages each at 4x): load 5.9 s against production's 5.8 s, with each
build's runs spread from 5.2 to 6.6 s. At 4x the time to settle varies by about 15% from page to page,
so this setup can't see a difference smaller than that in settle time; the counts (components
rendered, style recalcs, layouts) and interaction latencies, which are steadier, match.

What the numbers say about where customer time actually goes, for later work (not changed here):
- **Theme switching is the slowest everyday interaction**: about 11,000 components re-render per
  switch on a 120-recipe book, with about 240 style recalcs each; at 4x CPU a switch's worst
  interaction is about 320 ms and the page takes over two seconds to settle. Style recalculation,
  not React, is most of it.
- **Typing is cheap** (median keystroke at or under the 16 ms floor at full speed; 28 ms at 4x): the
  open field is the browser's own, so a keystroke doesn't re-render the book.
- **The DOM triples while browsing** (about 20,000 nodes after load, 60,000 after visiting pages): pages
  are drawn as they are reached and kept. Memory stays modest (30 MB of JS heap).
- These are the measures A-3 (features reading stores, so a change re-renders only what reads it)
  should move; rerun `e2e/perf.spec.ts` against production after A-3 to see whether it does.

### Performance after A-3's providers (measured 2026-12-07, evening)

Rerun of the same comparison once the stores moved into `PrintStoresProvider`: production `280c9279`
(the live site, with the day's fixes) against the refactor at `08a6559d`, alternating builds, 8 fresh
pages each at full speed and at 4x CPU. Medians:

| Scenario | Measure | Production 1x | Refactor 1x | Production 4x | Refactor 4x |
|---|---|---|---|---|---|
| Load to idle | time | 4,026 ms | 3,469 ms | 6,714 ms | 6,298 ms |
| Load | components rendered | 32,741 | 30,774 | 27,530 | 27,204 |
| Theme switch | worst / median interaction | 136 / 60 ms | 112 / 56 ms | 316 / 164 ms | 304 / 64 ms |
| Theme switch x6 | components rendered | 71,409 | 73,763 | 68,403 | 68,360 |
| Theme switch x6 | style recalc time | 1,400 ms | 1,410 ms | 5,017 ms | 4,731 ms |
| Rail navigation | worst / median interaction | 136 / 104 ms | 124 / 92 ms | 296 / 192 ms | 304 / 188 ms |
| Typing 40 characters | worst / median keystroke | 64 / 24 ms | 72 / 24 ms | 208 / 16 ms | 204 / 24 ms |
| After everything | JS heap / DOM nodes | 30.1 MB / 59,865 | 30.4 MB / 59,828 | 30.0 MB / 59,863 | 30.4 MB / 59,827 |

**Result: still no tangible change for customers.** Load and theme switching lean faster in this
round (load 14% at full speed, the throttled median theme interaction 164 to 64 ms), but both sit
inside the page-to-page spread this setup has shown before, so they are not claimed as wins. What
the providers did change is measured directly rather than in these totals: each store's context now
changes only when that store does (opening the Add menu used to hand five other contexts a new
value), so a pane re-renders only for what it reads. The page itself still reads most stores and
renders as often as it did, which is why the totals barely move; the gain is for features moved off
the page, and for reasoning about them.

**The typing measure was wrong before this round, in both builds.** It clicked the first ingredient
in the deck's DOM, which is a neighbour's page (the deck draws a window around the page the rail went
to). That click scrolled the deck, and about half the time the editor it opened closed under the
typing, so the keys went to the page's shortcuts and paged through the book. The earlier "typing
commits swing between 16 and 55" was that, not autosave. Fixed in `e2e/perf.spec.ts` (it now types
on the active page); with it, typing matches production at full speed (16 commits, 3,200
components). At 4x both builds still show two modes, about 16 commits or about 40 when work lands
in the window (production 2 of 8 runs, refactor 4 of 8; too few runs to tell apart). The closing
editor itself was a production bug: Home, End and the Page keys scroll the deck on a Mac. Fixed with a
test on `claude/neighbour-ingredient-focus`, for every kind of field on the deck (lines, the title,
the details), not only ingredient lines.

### Shipped 2026-12-07: the reliability release

| # | Item | Why | Status |
|---|---|---|---|
| N-1 | Local `npm run verify` and `next build` fail on the gitignored `tmp/` scratch folder (N6, Nov 30) | Every session sees red locally and learns to ignore it | Done |
| N-2 | Next 14.2.29 → 14.2.35 (patch) | Fixes two high Server Components DoS advisories plus four moderate/low ones, without a major upgrade | Done |
| N-3 | Card downloads drop per-part text sizes, photo crops and other book settings (N2, Nov 30) | Pro customers' downloads don't match the preview | Done |
| N-4 | Undo and Upgrade on toasts are found by matching the toast's words | A copy edit would silently remove Undo | Moved to A-12 (Wave 1): no live failure found |
| N-5 | Links with `srsltid`, `igsh`, `_gl`, `gbraid` count as new imports (H1, Nov 2) | Costs customers free imports and bills a second parse | Done |
| N-6 | A book too big to save keeps retrying and re-uploading photos; no save failure is reported anywhere (M5, Nov 2, plus today) | See "Large cookbooks" below | Done |
| N-7 | 5% of card downloads fail with 502 and nothing says which of four causes | The most common paid-path failure, undiagnosable today | Done |
| N-8 | Errors outside an error boundary (rejected promises) and full device storage are never reported | The 10 exceptions a month we see are only the ones that crash a page | Done |
| N-9 | Characterization tests for the save path's untested branches | Needed before the identity work below; approved 2026-12-06 | Done |

---

## Large cookbooks and bulk imports

We sell unlimited recipes per book and bulk imports (Paprika up to 5,000 recipes, CookPilot
libraries). Investigated 2026-12-06.

**Where each copy of a book lives, and its ceiling**

| Copy | Size per recipe | Ceiling | Recipes at the ceiling | What happens past it |
|---|---|---|---|---|
| Account: `printProjects/{id}/content/main` (Firestore) | Paprika ~1.2 KB, website ~2.3 KB, after `slimIngredients` | 1 MiB per document | **~450 website / ~860 Paprika** (~610 for large Paprika recipes) | Every save fails. Before N-6 it failed the same way on every autosave, re-uploading unsaved photos each time, with a generic error |
| Tab: `sessionStorage` queue | ~2.5 KB (unslimmed) | ~5 MB per origin | ~2,000 | Queue stops persisting; a reload loses edits since |
| Device backup: `localStorage` working draft | same as queue | ~5 MB, **shared** with the device shelf (up to 40 whole books) | lower, depends on the shelf | Backup silently stops (console only, until N-8) |
| Cookbook PDF request body (Vercel) | ~2.3 KB | 4.5 MB | ~1,900 | 413, export fails |

Measured: Paprika sizes from `test-files/Test Paprika Export (37 recipes).paprikarecipes` run
through `adaptPaprikaRecipe` and `slimIngredients`; website size from the 80-recipe figure in
`lib/printProjects.ts`. Today's largest real book (175) is about 40% of the account ceiling.

These sizes are JSON lengths. Firestore's own count (`lib/projectSize.ts`, which the save guard
uses) came out about 25% lower on a synthetic 450-recipe book (714 KB), so the account ceilings
above are on the safe side. `project_size_warning` reports the real figure.

**Decision:** not urgent this month, real within months, and the fix is a storage-format change, so:

1. **Done (N-6):** check the size before saving. A book over the limit doesn't attempt the doomed
   write or the photo uploads and reports `project_save_failed` with `reason: "too_large"`. The
   cook still sees the same "Couldn't save" and Retry as any failed save: new copy for this case
   belongs with A-5, when there is something better to tell them. Every other save failure is reported with its
   reason too, and books past 60% of the limit report `project_size_warning` once per session,
   which is the trigger below.
2. **Initiative 1, step 5 (A-5):** split recipe content across several documents in the same transaction
   (`content/main` + `content/part-N`). Only books over the threshold use the new form, so every
   existing book keeps its exact format. Needs: a reader that understands both forms, deletion of
   stale parts when a book shrinks, a Firestore rules check for the new document ids, and a
   guard so a tab on an older release can never load half a book and autosave it. That last
   one is why it gets a design pass first. **Built, inactive** (2026-12-07): see "A-5 and A-6: built, and what each step waits on". The guard is that a split book has no `content/main`, so an older tab refuses to open it.
3. **Watch:** start A-5 as soon as any `project_size_warning` appears, or a book passes 300
   recipes.
4. **Done (Initiative 1, step 3):** the capacity guard (`lib/projectCapacity.ts`). Adding stops at
   80% of the document, in the queue, for every way a recipe gets in: an import is refused before
   it's metered or parsed, a batch keeps what fits, and the cook is told the book has reached its
   current capacity and their recipes are saved. Nothing already in a book is taken out. `project_capacity_reached` reports each
   stop, and is a second A-5 trigger.

---

## Security register

Every security finding from every audit, current state verified 2026-12-06.

| ID | Finding | Status |
|---|---|---|
| S1 | Cookbook unlocks server-authoritative (RevenueCat webhook) | Done (webhook live; rules deny client writes) |
| S6 | Two `firestore.rules` for one backend | Done: this repo's rules are deployed to cookpilot-bbecb. Last byte-compared with live 2026-09-04; **re-compare after the next rules deploy** |
| N5 | `recipe-images/` accepted any file | Done (`69ad3ba9`, deployed) |
| M1a | Paid routes callable from other websites | Done (`1b129069`, Origin check) |
| M1b | Rate limits are per server instance (`lib/server/rateLimit.ts`) | Watch: ~1,900 imports/month; move `/api/parse` and `/api/cookbook-pdf` to a shared counter (Vercel KV) if ScraperAPI or Vercel usage shows abuse |
| — | Next.js advisories | **Done: A-7 shipped (Next 15.5.29, PR 498, 2026-12-09).** The 26 advisories with no 14.x fix, including the two Image Optimization RCEs, are closed by the upgrade. Re-run `npm audit --omit=dev` with the next dependency refresh |
| — | Other dependency advisories (`npm audit --omit=dev`, triaged 2026-12-07) | None reachable. `@grpc/grpc-js` (via firebase): a gRPC *server* auth flaw, we are a client. `dompurify` (via posthog-js only): needs `IN_PLACE` mode with a node-removing hook. `websocket-driver`: a WebSocket *server* flaw, we are a client. `protobufjs`: parsing attacker `.proto` files, never done. `postcss`, `source-map-js`: build time. `nanoid`: negative or zero sizes, never passed. `npm audit fix` would move the Firebase SDK 12.15 → 12.19 and `re2js` a major version, so it goes with A-7's dependency refresh, tested with sign-in, not as a lockfile tidy-up. **Re-run with A-7 (2026-12-07):** six left, none reachable; see "A-7" under "Now" |
| S7 | No security headers | `X-Content-Type-Options` and `Referrer-Policy` done `16351d55`. Open, one small PR now that E-1 has shipped: `frame-ancestors` (must allow PostHog's heatmap frame and partner embeds), `Permissions-Policy`, and a CSP in report-only mode; checked on staging first. See the closeout list, item 17 |
| C1 / B10 | Cookbook PDF prints whatever is sent under an unlocked project id | Decided (Amelia, 2026-11-30): no rule. Reconfirmed as a conscious deferral in the 2026-12-09 closeout; returns only with a product decision that a bought book is fixed |
| M2 | localStorage edit lifts the cookbook preview cap and watermark (the PDF stays protected) | With Studio (its preview rules decide it); downloads stay gated on the server |
| — | `sharedRecipes` readable and listable by anyone (`firestore.rules:172`) | Done 2026-12-07: `get` only, deployed (Wave 1 notes). Was: check whether anything still reads it; then restrict to `get` or remove. Rules deploy needs a go-ahead |
| — | `/api/pro/manage` has no rate limit or origin check | Done `16351d55` (Wave 1) |
| — | Signed-out RevenueCat lookups still live in `/api/card-export` and `/api/print-pass` | Done `16351d55` (Wave 1) |
| B3 | No Firestore point-in-time recovery, no backups, no delete protection on `cookpilot-bbecb` (checked read-only 2026-12-09; staging the same). Storage keeps deleted photos 7 days (soft delete), nothing longer | **Open, urgent:** closeout list, item 3. Enabling needs Amelia's go-ahead (shared CookPilot backend, small storage cost) |
| B9 | Free-import allowance not enforced on the server: `/api/parse` has no meter check and the meter fails open | Deferred with a trigger: ScraperAPI or Vercel cost anomaly (with M1b) |
| B12 | `debug/failed-imports/**` accepts signed-out uploads of any type up to 12 MB with no cleanup; `/api/gift-card` has no origin check or sign-in | Open, small: closeout list, item 17 |
| S4 | SSRF check resolves DNS then fetches (rebinding window) | Leave: `lib/server/publicAddress.ts` checks every hop and redirects are capped at 3; covered by `parseRouteSsrf.test.ts`. Revisit only with a pinned-IP fetch if the route ever fetches more than HTML |
| B6 | Session replay recorded recipe text and the account email; only inputs were masked, and the privacy page promised otherwise | Rejected by Amelia 2026-12-10: the masking fix (PR 513) was closed unmerged and its code deleted. Not open work |

---

## Architecture items: detail (scheduled under "Now")

Measured runtime is fine; the order is by how many recurring bugs each item removes. Schedule and status live under "Now".

| # | Item | Why this order | Notes |
|---|---|---|---|
| A-1 | **One owner for "which document is this"** | The print page tracks identity in 8 places (`?project=`, `savedProjectId` + ref, `meta.projectId`, `projectIdRef`, `everKeptProjectId`, `loadedProjectIdRef`, `appliedProjectIdRef`, `conflictProjectId`) and the save picks one by a fallback chain (`app/print/page.tsx`, `currentProject`). Overwritten books, saves into the wrong account and duplicate projects all came from here | A pure state machine: draft, loading, attached (id + revision), conflicted; events open, first save, saved, conflict, account changed, leave. Unit-test every transition. N-9's tests (`lib/printPageSave.test.tsx`, last four describes) are its safety net. Found while writing them: when a `?project=` read fails, the tab's own earlier working copy is still adopted as a separate project under its own id (it never touches the linked book). Decide in the state machine whether a failed open should keep that copy |
| A-2 | **Workflows as explicit steps, not state + effects** | About 10 "pending" states and refs (print after checkout, add after buying, open on arrival, swap, replace, focus after import) fire from effects; 35 effects have hand-kept dependencies and depend on source order | Convert the ones with bug history first; `untilBookSettled` is the pattern |
| A-3 | **Domain contexts with stable actions** | PrintDeck takes 95 props, PageRail 66, the config panel 50; every commit re-renders 6–9k components. Not slow yet, but nothing can be reasoned about alone | Falls out of A-1 and A-2. Don't split files for line count |
| A-4 | **One render context for every renderer** | `/print`, `/export`, the harness and `/api/card-export` each assemble theme, fonts, scales and page looks by hand; N2 came from that | N-3 fixed today's gap: downloads send every `BOOK_SETTING_KEYS` setting, and the pure page-look rules moved to `lib/pageLookRules.ts` so a route can use them. This removes the pattern |
| A-5 | **Split large books across documents** | See "Large cookbooks" | Initiative 1, step 5 (after A-1) |
| A-6 | **Legacy data cleanup** | `stashedCookbook` (nothing writes it, six readers), pre-split v1 project documents, old recovery keys in `lib/workingDraft.ts` | **Closed 2026-12-09: counted, retained on purpose.** See "Retained on purpose" |
| A-7 | **Next 15.5 / React upgrade and dependency refresh** | Remaining Next advisories, including two critical Image Optimization RCEs with no 14.x fix | **Shipped** PR 498, 2026-12-09 (Next 15.5.29, React 19.2) |
| A-8 | **Bundle budget in CI** | `/print` own chunk 58 → 125 kB gzipped in three months | A failing size check, not a refactor |
| A-9 | **Library reads** | `loadPrintProjectSummaries` reads the whole collection from the server for six callers, no shared cache (F5/F6 related) | Small; one in-flight read per account |
| A-10 | **Theme-switch re-measure** | 2.7 s of background blocking at 100 recipes (PF1 leftover) | Only if books over ~100 recipes become common |
| A-11 | **Security headers** (S7) | See register | |
| A-12 | **Toasts carry their own action** (was N-4) | Undo and Upgrade are shown by matching the toast's words (`app/print/page.tsx`: `startsWith("Deleted ")`, `endsWith("part of Pro.")`, `linkedToast.message`). Checked 2026-12-06: only the page's own two messages match today, so nothing is broken; the risk is a future copy edit silently dropping an action | Moved out of Now because it is a print-page state change with no current failure. Do it with A-2: one `{ message, tone, action? }` value in `useToast`, set in one call, so an action can't outlive or miss its message |

---

## Open correctness and speed items carried from earlier audits

| ID | Item | Status |
|---|---|---|
| H2 | Full-page recipe measured with a header photo | Done (`44dc84b9`) |
| H3 | Changing the cookbook format doesn't re-measure | Done `dcf3a0d6` (Wave 1, PR 474) |
| M9 | Description setting not passed to the measurer | Recheck: "Show on recipes" was removed 2026-12-06, so this may be moot |
| F2 | Opening a project could hang forever | Done (read deadlines in `printProjects.ts` and `cookbookUnlocks.ts`) |
| M3 | Browser gives up at 75 s, server runs to 85 s | Done (Wave 1, PR 474) |
| N4 | Hidden phone sheets reachable by Tab | Done `01323f03` (Wave 1, PR 474) |
| F3, F9, F11 | First card waits for all measuring; Firestore on `/print` for everyone; homepage prefetches `/print` | Leave for now: measured load is fine at real sizes (see table); revisit with A-8 |
| H4 | No limit on parallel photo uploads | Done `d8ddb046` (Wave 1, PR 474) |
| — | Rate of failed imports ~10% (`no_recipe`, `blocked`) | CookPilot's parser, not this repo |

---

## Leave alone (measured, 2026-12-06)

- Layout engine and deck virtualization: DOM size flat from 12 to 100 recipes, idle cost zero.
- Inline editing: typing in an open field causes no React work at all.
- Save transaction: revision check, recipes in a separate document, unchanged content skipped.
- Autosave fingerprint (0.6 ms on 60 recipes, earlier measurement).
- Print button rule and its recordings.
- Server routes (lean, tested), theme registry, dialog system, SEO data in TypeScript.
- Legacy $1.99 theme entitlements: customers paid for them.

## Retained on purpose (decided 2026-12-09)

These read paths are kept by decision. They are **not unfinished migrations**: don't list them as cleanup, debt or remaining architecture work, and don't propose deleting them unless something new changes the reason (a count, a bug, a cost).

- **Pre-split inline projects** (`isInlineDocument`): 3 accounts' projects. Reading them costs one branch.
- **`stashedCookbook`**: 2 projects. Their cookbooks would be lost without the readers.
- **Pre-namespace profile `users/{uid}`** (browser and server): 2 accounts' purchases live only there. `lib/legacyPurchaseRecords.test.ts` keeps them working through pricing changes. A new plan entitlement is covered automatically.
- **Old browser recovery keys** (`LEGACY_KEYS`): uncountable, so kept.

The migration script (`npm run migrate:legacy-data`) stays in the repo, unused. If a migration is ever wanted, the counts above say how small it is.

---

## Done

| Item | Commit |
|---|---|
| Roadmap: both audits reconciled into this file | `49c38cfd` |
| N-1 Type check skips the gitignored `tmp/` | `508fe734` |
| N-2 Next 14.2.35 (6 advisories); remaining ones recorded in the register | `668c8b31` |
| N-3 Card downloads keep text sizes, photo crops, photo position; per-card text size locked on the server. Test: `lib/server/cardExport.test.ts` | `0b4bbf2a` |
| N-5 Import meter and queue drop the full tracking list. Test: `lib/importUrl.test.ts` | `f2982840` |
| N-6 Too-large save guard; `project_save_failed`, `project_size_warning`. Test: `lib/printSaveWrite.test.ts` | `e28c6cec` |
| N-7 Card-export failure reasons on every error and in `card_download_failed` | `cbeb648d` |
| N-8 Uncaught errors to PostHog (production, deduplicated, five per load); `working_draft_backup_failed` | `13a77c15` |
| N-9 Characterization tests: link open, failed open, cookbook first save, both conflict answers | `701ac042` |

| Found in the pre-ship review: a reload after a failed save called the book saved, and reopening it from Projects after the tab closed opened the account's older copy over the device's edits (all failures; a too-large book lost them for good). Test: `lib/printPageSave.test.tsx` "writes the device's edits against the version they came from" | `0b583857` |
| Card downloads leave out the upload list (legacy base64 uploads could pass the 4 MB route limit) | `c452a0ff` |
| Monitoring plan and `scripts/reliability-report.mjs` | `e272c7ef` |

Shipped as PR #472 (merge `8eacc8f5`), live 2026-12-07 08:26 ET. Hashes above are the shipped commits.

**Next.js advisories, checked 2026-12-07 (no action before A-7):** the Windows one needs a Windows host.
The two image-optimizer ones need an attacker's AVIF or SVG to reach the optimizer: SVG is refused
before decoding (`dangerouslyAllowSVG` is off), there are no `remotePatterns`, nothing in `public/` is
AVIF, and no same-site route returns user-supplied image bytes, so only our own files are ever
optimized. Third-party write-ups also report Vercel disabled AVIF decoding in its central optimizer.
Re-check if `remotePatterns`, `dangerouslyAllowSVG` or an image-serving route is ever added before A-7.

**Monitoring:** [docs/reliability-monitoring.md](reliability-monitoring.md) has the baseline, the
thresholds, the check-ins after shipping, rollback per commit, and the line in the Growth Lead's Sunday
digest. `node scripts/reliability-report.mjs` gives every number.

**After shipping, check in PostHog:** `card_download_failed` by `reason` (which of the four 502s
it is), `project_save_failed` by `reason`, any `project_size_warning` (the A-5 trigger), and
`$exception` events with `uncaught` set (new; expect a burst of extension and third-party noise at
first, which may need adding to the ignore list in `lib/analytics.ts`).

---

## How to re-measure

- **Build:** export HEAD to a scratch folder (`git archive HEAD | tar -x -C <dir>`), link
  `node_modules`, build with every `.env.local` variable blanked plus the emulator settings from
  `playwright.config.ts` (`firebaseTestEnv`), then `next start` on a spare port. Nothing reaches real
  Firebase, ScraperAPI or PostHog, and the main tree is untouched.
- **Deck:** seed `recipeprinter:queue:v1`, `recipeprinter:print-job:current:v1` and
  `recipeprinter:project-meta:v1` in session storage before `/print` loads (no parsing, no billing).
- **Browser:** Playwright with `Emulation.setCPUThrottlingRate` 4; count commits with a stub
  `__REACT_DEVTOOLS_GLOBAL_HOOK__`, long tasks and event timing with `PerformanceObserver`, storage
  writes by wrapping `Storage.prototype.setItem`. Wait on `.recipe-print-shell--measuring` clearing.
- **Production numbers:** read-only HogQL (see the PostHog access note); never load the live site.
