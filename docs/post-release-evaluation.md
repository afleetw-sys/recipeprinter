# Post-release evaluation

The same questions, from the same scripts, after every release, so each one is read against the
last. First used for the reliability release (2026-12-09/10) and Studio pricing (2026-12-12).

Everything here is read-only: the scripts only SELECT from PostHog, never load the site and create
no person. Nobody changes pricing on a first read (see "Pricing decisions" below).

## The commands

```bash
node scripts/reliability-report.mjs 7    # saves, downloads, prints, crashes, uncaught errors, page speed
```

```bash
node scripts/pricing-report.mjs 7        # paywall → plan → Continue → paid; RevenueCat sales, renewals, losses
```

```bash
node scripts/upgrade-release-report.mjs  # the upgrade dialogs by design: before Studio, Studio launch, Pro first
```

```bash
node scripts/card-plans-report.mjs       # the printing dialogs: Pro first or side by side
```

The first two compare the window with the one before it. Pass `1` for a day, `28` for four weeks. They read
`POSTHOG_PERSONAL_API_KEY` from the Keychain (service `posthog-personal-api-key`), so they run from any checkout.

Beyond PostHog, one look at each of:

- **The monitor's last week of runs** (`gh run list -R afleetw-sys/recipeprinter-monitor`): any red
  run, and that both workflows actually ran. Its healthchecks.io dashboard says whether a run went
  missing.
- **CookPilot's errors for the window** (Cloud Logging, project `cookpilot-bbecb`, severity ≥ ERROR):
  OpenAI `429` or "no credits", ScraperAPI failures, cold-start `503`s. Hourly pairs of `400` on
  `parserecipefromimages` and `401` on the URL parser are the warm-up pings; ignore them.

## When

| When after the deploy | Read | Looking for |
|---|---|---|
| 2 hours | `reliability-report 1` | New events arriving at all; no new uncaught error; no `permission` save failures |
| Day 1 and day 3 | Both reports, `1` and `3` | Anything past an "Act when" in `docs/reliability-monitoring.md`; triage new uncaught errors |
| Day 7 | Both, `7`, plus the monitor and CookPilot logs | The written evaluation (template below) |
| Day 28, and the first renewal date | `pricing-report 28` | Renewals and cancellations for a pricing release; the 7-day read can't see them |

Sundays, the Growth Lead's digest carries one reliability line and one pricing line from the same
two scripts.

## The written evaluation

One short section per release, added under "Past evaluations" below. Each finding is labelled:

- **Confirmed**: the numbers are large enough, and the cause is seen (in an event, a log or code).
- **Early signal**: a direction, too few people to rule out chance or the season.
- **Too little data**: say what would settle it and when that data arrives.

Then answer, in this order: what works, what got worse, anything unexpected, what needs attention
now, what to keep watching and when to read again. Compare against the baseline in
`docs/reliability-monitoring.md` and against the same weekday span last year where PostHog has it.
Account for traffic: a rate (failures per attempt, Continue per paywall person) not a count.

## Pricing decisions

No price, plan or offer changes on a first evaluation. Studio's first week had 46 people at a
paywall and 4 who paid: any rate from that is noise. A pricing change needs, at minimum:

- 30+ people who pressed Continue under the current plans, and
- one renewal cycle seen (the first monthly renewals fall 30 days after launch, 2027-01-11 onward).

Until then the pricing report is collected, not acted on.

One exception, by Amelia's decision (2026-12-24): how the plans are offered went back to Pro first
before that bar was met, because Pro sales had stopped altogether. No price changed.

## Pro first again (2026-12-24)

What changed, all at once, so no single cause can be named: a card dialog's own title and what's
free; Pro alone with Yearly first; Studio as one line; the free way as a link in the line
under the title; four one-line benefits; Pro's button leading in the general dialog. Cookbook dialogs didn't change,
except those where Pro would do too, which became the recipe cards' side-by-side dialogs with Studio picked, yearly:
the import limit (2026-12-25), then the hourly photo limit, customizing and removing the branding (2026-12-26).

**Baseline** (people, within three days of their first dialog, no gifts or internal use):

| | Before Studio | Studio launch, to 2026-12-24 |
|---|---|---|
| Card printers: pressed Continue | 18 of 235 (7.7%) | 1 of 83 (1.2%) |
| Card printers: bought Pro | 8 | 0 |
| Card printers: bought Studio | 0 | 1 |
| Cookbook makers: pressed Continue | 8 of 21 | 8 of 16 |
| Cookbook makers: bought | 5 Pro | 7 Studio |

"Before Studio" is 2026-09-15 to 12-10 without the sale week. Of its 13 Pro sales, 12 were monthly.
Yearly was the default for 17 of its full-price days (from 2026-11-16): 6 bought then, 5 of them
monthly. So yearly by default didn't stop sales, and didn't sell many years either.

**Reading it** with `upgrade-release-report.mjs`. About 36 card printers a week reach a dialog, and
the report leaves out anyone whose three days aren't up:

| When | Recovering | Not recovering | Studio |
|---|---|---|---|
| Day 7 | Too few to judge. Check `design` and `paywall_closed` arrive | | |
| Day 14, ~70 card printers | 4 or more pressed Continue | 0 or 1: change something then, don't wait for day 28 | Cookbook makers still press Continue at about 1 in 2 |
| Day 28, ~145 | 8 or more pressed Continue, 4 or more bought Pro | 3 or fewer pressed Continue | About 15 sales in the 28 days is the launch pace; under 8 is a warning |

At the launch design's rate, 4 or more of 70 would come up by luck about 1 time in 100. Also read the
yearly share of Pro sales, and refunds and early cancellations of yearly plans in `pricing-report 28`:
yearly should never be something a cook finds on their card and didn't expect. Christmas falls in
the first week, so compare rates, not counts.

## Comparing the printing dialogs (built 2026-12-24, not started)

Two ways to show the same plans to someone whose print stopped (4×6, a theme, customizations, several
recipes, the branding, from Print, Download or the settings banner): Pro first with Studio at the
foot, or Pro and Studio side by side. The words, prices, yearly default, picture, free action and
button are the same in both. Cookbooks, Add more, the import and photo limits and the header aren't in it.

**Starting it** is `CARD_PLANS_TEST_ON` in `lib/cardPlansTest.ts`. Off, everyone gets Pro first, which
Amelia chose, and is recorded as such, so the baseline collects itself. On, each browser gets one at random and
keeps it. Turning it off sends everyone back to Pro first at once.

```bash
node scripts/card-plans-report.mjs
```

| Question | How it's counted, per person, in the three days after their first of these dialogs |
|---|---|
| Completed purchases | Pro or Studio bought (`purchase_completed`), no gifts |
| Revenue per visitor | What RevenueCat charged, in USD, over everyone who saw the dialog. Before refunds, no renewals or promo grants |
| Checkout | Pressed Continue, opened checkout, and left it without buying |
| Did they get their print | A print or download afterwards, split into after buying and for free |

**How long it takes.** 46 people met one of these dialogs in the 28 days to 2026-12-24, about 11 a week.
Telling 8% pressing Continue from 16% takes about 265 people in each half, so **around 11 months**
at that rate, and purchases or revenue longer still. Before then the report can catch something
clearly broken, not pick a winner.

## Deploying with less disruption

What the 2026-12-14 evaluation found: 19 production deploys on 2026-12-10 alone. Every deploy
leaves open tabs on the old build, and the first click that loads code after it used to fail
("reading 'call'", "Loading chunk failed"): 8 such errors reached 7 people from 2026-12-10 to 12-13.

In order of value:

1. **Vercel Skew Protection on** (Amelia: Vercel → recipeprinter-1zf6 → Settings → Advanced → Skew
   Protection, maximum age 1 day or more). Vercel then serves an open tab the scripts of the build
   it loaded, so deploys stop breaking open tabs at all. Production asset URLs carry no `?dpl=`
   today, which means it is off.
2. **The stale-build reload** (`lib/staleBuildRecovery.ts`): if a tab still breaks, it reloads onto
   the new build once, and only when nothing in hand would be lost: no field being typed in, no
   dialog open, no import, save or photo upload under way (`lib/workInProgress.ts`), and the tab's
   copy stored. The reloaded page opens from that copy. Covers what Skew Protection's maximum age
   doesn't.
3. **Group merges into releases.** Queueing several ready PRs together (`scripts/queue.sh 681 682`)
   gives one merge-queue build and one deploy where there were several. Nothing about this slows a fix: an urgent fix still ships alone.
   Per release, not per PR, is also what the 2-hour check above assumes.
4. **Keep risky releases apart.** One release per risk (as with A-1 and pricing) so a regression has
   one cause and one revert.

## Past evaluations

### 2026-12-14: reliability release and Studio pricing

Full report in the session of that date. In short: saves, downloads and prints held or improved;
no regression traced to either release. Gaps found and closed: the reliability alerts had silently
skipped since 2026-12-10 (no PostHog key in the monitor) and now fail instead; the purchase check
covered only RevenueCat's "current" offering and now checks every plan on sale; plan choice,
plan switching, photo fair use, successful saves and page speed had no events. One customer's
cancel never completed (Settings' old Cancel button, since replaced). Photo imports failed for an
hour on 2026-12-13 when OpenAI credits ran out. They were used up by Claude sessions replaying
social links and AI evaluations against production (docs/production-guard.md; CookPilot
`Documentation/OPENAI_SPEND.md`). Some of those failures read as "no recipe" or "try fewer photos"
and are now reported as our outage.

**Unresolved:** the `URIError: URI malformed` errors seen around the print hand-off
(`/print?handoff=1#rp=…`). Our hand-off decoder (`lib/printHandoff.ts`) doesn't call `decodeURI`
and catches its own failures, so what throws, and where the malformed address comes from, is not
known. Nothing ties it to an ad tag or other third-party script, so that is not assumed and no fix
has shipped. Next step: when it recurs, read the event's stack, `$current_url` and referrer.

Next read: day 7 of Studio, 2026-12-19; then 2027-01-11 for the first renewals.
