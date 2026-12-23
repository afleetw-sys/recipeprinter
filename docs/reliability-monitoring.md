# Reliability monitoring

What to watch after the reliability release (branch `claude/reliability-ship`, roadmap N-2 to N-9)
and from then on. One command gives every number below, read-only:

```bash
node scripts/reliability-report.mjs      # last 7 days vs the 7 before; pass 1 for a day
```

It reads PostHog's query API with `POSTHOG_PERSONAL_API_KEY` (environment, else the Keychain service `posthog-personal-api-key`). It never loads the
site and creates no person, so it can't pollute production analytics.

## Baseline (30 days to 2026-12-07, before the release)

| Signal | Baseline |
|---|---|
| Card downloads made / failed | 153 / 8 (5.0%). All 8 failures were one person, in the week of Nov 29 |
| Print presses | 746 by 211 people |
| Errors caught by a crash screen (`$exception`) | 10 by 6 people, all chunk-load errors after deploys |
| Unsaved edits recovered on open | 4 by 3 people |
| Account save failures, size warnings, backup failures, uncaught errors | not reported before this release |

## Each signal, what's normal, and what to do

| Event | Normal | Act when | What it usually means, and the first move |
|---|---|---|---|
| `card_download_failed` by `reason` | Under 5% of attempts | Over 10% in a week, or 3+ people on one reason | `renderer_unreachable` / `renderer_failed` (+ `rendererStatus`) / `renderer_timeout` / `renderer_invalid`: CookPilot's PDF renderer; find the request in its logs by time. `photo_unavailable`: a site blocking our renderer. `plan_unavailable`: RevenueCat or Auth lookups failing. `invalid` or `needs_pro` rising after the release: the server and the print page disagree about a deck, which is a bug in this release (see Rollback) |
| `project_save_failed` by `reason` | A few `offline` / `timeout` | Any `permission`; any `too_large`; 5+ people a day on `other` or `timeout` | `permission`: rules or sign-in broken, urgent. `too_large`: a real customer hit the one-document limit; start roadmap A-5 now. `conflict`: two tabs or devices; a jump after the release is the reload fix showing conflicts that used to be overwritten silently, expected at a low level |
| `project_conflict_resolved` by `answer` (from 2026-12-21) | Mostly `combined` | Any `load_newer` or `overwrite` with `discarded` over 0; or people with a `conflict` save failure and no answer (the report's "Newer version found" line) | `combined`: both versions' changes kept, nothing lost; it runs on its own since 2026-12-23 (`auto`), so no answer now means a real clash, a book with nothing to compare against, or a tab closed first. A chosen answer means the same recipe or setting was changed both ways, and `discarded` changes went with it. A conflict nobody answered leaves that tab's changes only on its device: find the person, and the book is recovered from that device's copy when they reopen it there |
| `project_size_warning` | None yet (largest book is 175 recipes, ~40% of the limit) | Any | Roadmap A-5's trigger. Note the recipe count and KB |
| `working_draft_backup_failed` | Rare | 3+ people a week | The device's storage is full (the device shelf shares it). A large book is then only in the tab. Plan trimming the shelf or moving it to IndexedDB |
| `working_copy_unstored` by `part` | None yet (new) | 3+ people a week | The tab couldn't store its own copy of a big book (`queue` or `meta`), so a reload can't bring back what's on screen. Usually the same full storage as a backup failure; check the two together |
| `$exception` with `uncaught` set | Unknown until the first week | After week one: a new message reaching 5+ people a day | Week one is mostly browser-extension and third-party noise. Add those messages to `IGNORED_UNCAUGHT` in `lib/analytics.ts`, then treat what's left as real |
| `unsaved_edits_recovered` | ~1 a week | Over 5 a week | The reload fix makes device copies win more often when they hold real edits. A jump with no matching save failures would mean copies are being marked unsaved wrongly |
| `print_attempt` | ~170 a week, ~55% phone or tablet | A fall of over 30% week on week that the season doesn't explain | Not changed by this release; watched because `/print` changed |

## Automatic alerts

Every signal above with an "Act when" is also checked automatically by the private
`recipeprinter-monitor` repo (`checks/reliability.mjs`, workflow `reliability`), read-only like the
report. A red run is the alert: GitHub emails it. Its `SIGNALS` table is the source of truth for the
numbers; change them there.

| Checked | Raises on |
|---|---|
| Hourly (urgent) | Any `permission` save failure; any `book_identity_anomaly`; `cookbook_export_failed` (not `sign_in`) for 2+ people in 24 hours; `card_download_failed` over 10% of 5+ attempts with 2+ people failing |
| Daily, 12:40 UTC | `too_large` save (1+ a week); `timeout`/`other` saves (5+ people a day); uncaught errors (5+ people a day); crash screens (3+ a day); `working_draft_backup_failed` or `working_copy_unstored` (3+ people a week each); `project_capacity_reached` (1+ a week); `print_attempt` ending `cap` or `threw`, Google app left out (4+ people a day); `import_meter_unavailable` (5+ a day); imports failing on our side, `backend_unavailable`/`timeout`/`unknown` (4+ a day); all import failures over 40% of 20+ started |

A signal only raises when one of its events arrived since the last run, so one old event never
keeps it red. It needs the `POSTHOG_PERSONAL_API_KEY` repository secret; without it the run fails (it
skipped, green, until 2026-12-14). A healthchecks.io heartbeat after each run says when one goes
missing. After a release, `docs/post-release-evaluation.md` says what to read when.
Internal sessions (`?internal`) are left out.

## Check-ins after shipping

| When | Who | What |
|---|---|---|
| 2 hours after the deploy | Engineering session | `node scripts/reliability-report.mjs 1`: new events arriving at all (`card_download_started` keeps flowing; `$exception` with `uncaught` appears), no `invalid` / `needs_pro` card failures, no `permission` save failures |
| Day 1 and day 3 | Engineering session | Same, plus triage uncaught errors into the ignore list |
| Day 7 | Engineering session | The 7-day report against this baseline; set the uncaught-error normal; record it here |
| Every Sunday from then on | Growth Lead's data pass | One "Reliability" line in the weekly digest scoreboard (see below) |

## Rollback

Revert one commit, not the release: every item is its own commit.

- Card downloads failing with `invalid` or `needs_pro`, or downloads made falling with no matching
  failures: revert "Card downloads keep each card's text sizes and photo crops" (and the follow-up that
  leaves out the upload list).
- Account saves failing with `too_large` on books well under 1 MB (the event carries `kb`): revert
  "A book too big to save stops before uploading".
- A burst of conflict prompts after a reload: revert "A reload keeps edits the account never got".
- `$exception` volume costing real money: revert "Report uncaught errors and a failed device backup".

## In the Growth Lead's Sunday digest

Product reliability affects conversion, so the weekly digest carries one line, from the same script:

> Reliability (last 7 days): card downloads X made / Y failed (Z%), account save failures N
> (top reason), books near the size limit N, device backup failures N. Flag anything past its
> "Act when" threshold above for Amelia; otherwise one line, no commentary.

The standing rule for this is on the Marketing HQ's "Rules and feedback" tab. The Growth Lead reads,
reports and flags; fixes come from an engineering session.
