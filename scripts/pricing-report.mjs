#!/usr/bin/env node
/**
 * The pricing side of a release, read-only: who reached a paywall, which plan
 * and period they picked, who went on to pay, and what RevenueCat billed,
 * renewed and lost. The same questions every time, so each release is read
 * against the one before (docs/post-release-evaluation.md).
 *
 *   node scripts/pricing-report.mjs        # the last 7 days against the 7 before
 *   node scripts/pricing-report.mjs 28     # the last 28 days against the 28 before
 *
 * RevenueCat's events reach PostHog only from 2026-12-06, so a window reaching
 * before that undercounts its "Before" column. Promo grants (rc_promo_*) are
 * left out: they are partner and support gifts, not sales. Measures only;
 * no pricing decision is made from fewer than ~30 paywall-to-checkout people.
 */
import { daysArg, hogql, table } from "./posthog-query.mjs";

const days = daysArg();
const NOT_INTERNAL = "coalesce(toString(properties.internal), '') != 'true'";
const NOT_PROMO = "coalesce(toString(properties.product_id), '') not like 'rc_promo_%'";
const inWindow = `timestamp > now() - interval ${days} day`;

async function counts(label, where) {
  const [row] = await hogql(`
    select
      count(distinct if(${inWindow}, person_id, null)),
      count(distinct if(timestamp <= now() - interval ${days} day, person_id, null)),
      countIf(${inWindow})
    from events
    where timestamp > now() - interval ${days * 2} day and ${NOT_INTERNAL} and ${where}`);
  return [label, ...row];
}

const window = days === 1 ? "last day" : `last ${days} days`;
console.log(`# Pricing, ${window} (vs the ${days === 1 ? "day" : `${days} days`} before), ${new Date().toISOString().slice(0, 10)}\n`);

console.log("## Funnel (people)\n");
const funnel = await Promise.all([
  counts("Saw a paywall", "event = 'paywall_viewed'"),
  counts("Picked a period", "event = 'pro_plan_selected'"),
  counts("Pressed Continue on a plan", "event = 'pro_continue_clicked'"),
  counts("Paid (app's purchase_completed)", "event = 'purchase_completed'"),
  counts("New subscriptions (RevenueCat)", `event = 'rc_initial_purchase_event' and ${NOT_PROMO}`),
  counts("One-time purchases (RevenueCat)", `event = 'rc_non_subscription_purchase_event' and ${NOT_PROMO}`),
  counts("Renewals", `event = 'rc_renewal_event' and ${NOT_PROMO}`),
  counts("Turned off renewal", `event = 'rc_cancellation_event' and ${NOT_PROMO}`),
  counts("Expired", `event = 'rc_expiration_event' and ${NOT_PROMO}`),
  counts("Photo fair use reached", "event = 'recipe_import_failed' and properties.cookPilotReason = 'image_fair_use_limit'"),
]);
table(["", "People", "Before", "Events"], funnel);

const [[revenue, before]] = await hogql(`
  select sumIf(toFloat(properties.revenue), ${inWindow}), sumIf(toFloat(properties.revenue), timestamp <= now() - interval ${days} day)
  from events
  where timestamp > now() - interval ${days * 2} day and ${NOT_PROMO}
    and event in ('rc_initial_purchase_event', 'rc_renewal_event', 'rc_non_subscription_purchase_event', 'rc_product_change_event')`);
console.log(`\nRevenue RevenueCat reported (USD, before refunds): ${Number(revenue ?? 0).toFixed(2)}, before ${Number(before ?? 0).toFixed(2)}.`);

console.log("\n## What was bought and lost (RevenueCat, this window)\n");
table(["Event", "Product", "Offering shown", "Events", "Revenue"], await hogql(`
  select replaceAll(replaceAll(event, 'rc_', ''), '_event', ''), toString(properties.product_id), toString(properties.presented_offering_id),
    count(), round(sum(toFloat(properties.revenue)), 2)
  from events
  where ${inWindow} and event like 'rc_%' and ${NOT_PROMO}
  group by 1, 2, 3 order by 1, 4 desc limit 40`));

console.log("\n## Funnel by plan (people)\n");
// Which plans a paywall showed. `offered` is sent from 2026-12-20; for older
// paywalls it follows from what opened them (lib/upgradeOffer.ts): Pro alone
// before Studio launched, Studio alone for a cookbook trigger or for someone
// already on Pro, both otherwise. Off for a partner customer's Add more (Pro
// alone), which events don't mark.
// UTC said out loud: PostHog reads a bare time in the project's own zone (ET),
// which put the launch five hours late.
const STUDIO_LAUNCH = "2026-12-12 05:00:00";
const STUDIO_TRIGGER_LIST = "'studio_cover', 'studio_chapters', 'studio_layout', 'studio_download', 'studio_large_book', 'studio_general'";
const OFFERED = `multiIf(
  p.offered != '', p.offered,
  p.timestamp < toDateTime('${STUDIO_LAUNCH}', 'UTC'), 'pro',
  p.trigger in (${STUDIO_TRIGGER_LIST}), 'studio',
  m.first_pro > toDateTime('2000-01-01') and m.first_pro < p.timestamp, 'studio',
  'both')`;
async function sawOffered(label, plan) {
  const [row] = await hogql(`
    select
      count(distinct if(p.timestamp > now() - interval ${days} day, p.person_id, null)),
      count(distinct if(p.timestamp <= now() - interval ${days} day, p.person_id, null)),
      countIf(p.timestamp > now() - interval ${days} day)
    from (select person_id, timestamp, toString(properties.trigger) as trigger, coalesce(toString(properties.offered), '') as offered
          from events
          where timestamp > now() - interval ${days * 2} day and ${NOT_INTERNAL} and event = 'paywall_viewed') p
    left join (select person_id, min(timestamp) as first_pro from events
          where event = 'purchase_completed' and toString(properties.product) = 'pro' and properties.gift is null
          group by person_id) m on m.person_id = p.person_id
    where ${OFFERED} in ('${plan}', 'both')`);
  return [label, ...row];
}
const planSteps = (plan) => [
  ["Pressed Continue on it", `event = 'pro_continue_clicked' and toString(properties.plan) = '${plan}'`],
  ["Checkout opened", `event = 'purchase_started' and toString(properties.product) = '${plan}'`],
  ["Paid (app's purchase_completed)", `event = 'purchase_completed' and toString(properties.product) = '${plan}'`],
];
for (const plan of ["studio", "pro"]) {
  const name = plan === "studio" ? "Studio" : "Pro";
  console.log(`### ${name}\n`);
  table(["", "People", "Before", "Events"], await Promise.all([
    sawOffered(`Saw ${name} offered`, plan),
    ...planSteps(plan).map(([label, where]) => counts(label, where)),
  ]));
  console.log("");
}

console.log("\n## Plan chosen at Continue\n");
table(["Plan", "Period", "Door led with", "Where", "People", "Presses"], await hogql(`
  select coalesce(toString(properties.plan), '(not sent)'), toString(properties.cycle),
    coalesce(toString(properties.led), '-'), coalesce(toString(properties.surface), 'dialog'),
    count(distinct person_id), count()
  from events
  where ${inWindow} and ${NOT_INTERNAL} and event = 'pro_continue_clicked'
  group by 1, 2, 3, 4 order by 5 desc limit 20`));

const [[switched, toggled]] = await hogql(`
  select
    count(distinct if(event = 'pro_continue_clicked' and properties.led is not null and properties.plan != properties.led, person_id, null)),
    count(distinct if(event = 'upgrade_plan_switched', person_id, null))
  from events
  where ${inWindow} and ${NOT_INTERNAL} and event in ('pro_continue_clicked', 'upgrade_plan_switched')`);
console.log(`\nChose the plan the door didn't lead with: ${switched} people. Toggled plans in a one-plan-at-a-time dialog: ${toggled} people.`);

console.log("\n## Period picks\n");
table(["Period", "For plan", "People"], await hogql(`
  select toString(properties.cycle), coalesce(toString(properties.plan), '(not sent)'), count(distinct person_id)
  from events
  where ${inWindow} and ${NOT_INTERNAL} and event = 'pro_plan_selected'
  group by 1, 2 order by 3 desc limit 12`));

console.log("\n## Paywalls by what stopped them\n");
table(["Trigger", "People", "Then pressed Continue"], await hogql(`
  select p.trigger, count(distinct p.person_id), count(distinct c.person_id)
  from (select person_id, toString(properties.trigger) as trigger from events
        where ${inWindow} and ${NOT_INTERNAL} and event = 'paywall_viewed') p
  left join (select distinct person_id from events
        where ${inWindow} and ${NOT_INTERNAL} and event = 'pro_continue_clicked') c on c.person_id = p.person_id
  group by p.trigger order by 2 desc limit 15`));
