#!/usr/bin/env node
/**
 * Import packs against Pro at the import limit, read-only (docs/import-packs.md,
 * "Measuring it"). The question is whether the pack adds money at the import
 * limit, not only whether Pro conversion moved:
 *
 * - revenue per import-limit visitor: everything RevenueCat billed the people
 *   who reached the import limit dialog, from their first visit in the window
 *   on, divided by how many they were (Pro, Studio and packs together);
 * - Pro conversion: the share of them who went on to start Pro or Studio;
 * - packs: who bought one, and who came back for another.
 *
 *   node scripts/import-pack-report.mjs        # the last 28 days against the 28 before
 *   node scripts/import-pack-report.mjs 56
 *
 * The offer is never taken down from this report alone (Amelia, 2026-12-20):
 * a lower Pro conversion with higher revenue per visitor is the pack working.
 * Small numbers mean little: read it once ~30 people have bought something
 * from the dialog. Revenue is RevenueCat's (USD, before refunds); refunds are
 * listed separately.
 */
import { daysArg, hogql, table } from "./posthog-query.mjs";

const days = daysArg(process.argv[2] ?? 28);
const NOT_INTERNAL = "coalesce(toString(properties.internal), '') != 'true'";
const NOT_PROMO = "coalesce(toString(properties.product_id), '') not like 'rc_promo_%'";
const PACK_PRODUCT = "import_pack_25";
const PAID = "('rc_initial_purchase_event', 'rc_renewal_event', 'rc_non_subscription_purchase_event', 'rc_product_change_event')";

/** Each window's import-limit visitors, with when they first saw the dialog. */
function visitors(from, to) {
  return `
    select person_id, min(timestamp) as first_seen, max(toString(properties.packOffered) = 'true') as offered
    from events
    where event = 'paywall_viewed' and properties.trigger = 'import_limit' and ${NOT_INTERNAL}
      and timestamp > now() - interval ${from} day and timestamp <= now() - interval ${to} day
    group by person_id`;
}

async function windowRow(label, from, to) {
  const [row] = await hogql(`
    with v as (${visitors(from, to)}),
    paid as (
      select e.person_id as person_id,
        sum(toFloat(e.properties.revenue)) as revenue,
        sumIf(toFloat(e.properties.revenue), toString(e.properties.product_id) = '${PACK_PRODUCT}') as pack_revenue,
        countIf(e.event = 'rc_non_subscription_purchase_event' and toString(e.properties.product_id) = '${PACK_PRODUCT}') as packs,
        countIf(e.event = 'rc_initial_purchase_event') as subscriptions
      from events e join v on e.person_id = v.person_id
      where e.event in ${PAID} and ${NOT_PROMO.replaceAll("properties", "e.properties")}
        and e.timestamp >= v.first_seen and e.timestamp <= now() - interval ${to} day
      group by e.person_id
    )
    select
      count(),
      countIf(v.offered),
      round(sum(coalesce(paid.revenue, 0)), 2),
      round(sum(coalesce(paid.revenue, 0)) / greatest(count(), 1), 3),
      countIf(coalesce(paid.subscriptions, 0) > 0),
      round(100 * countIf(coalesce(paid.subscriptions, 0) > 0) / greatest(count(), 1), 1),
      countIf(coalesce(paid.packs, 0) > 0),
      countIf(coalesce(paid.packs, 0) > 1),
      round(sum(coalesce(paid.pack_revenue, 0)), 2)
    from v left join paid on paid.person_id = v.person_id`);
  return [label, ...row];
}

const span = `${days} days`;
console.log(`# Import packs at the import limit, last ${span} vs the ${span} before, ${new Date().toISOString().slice(0, 10)}\n`);
table(
  ["", "Visitors", "Shown a pack", "Revenue", "Per visitor", "Started Pro/Studio", "Pro %", "Bought a pack", "Bought 2+", "Pack revenue"],
  await Promise.all([windowRow("This window", days, 0), windowRow("Before", days * 2, days)]),
);

console.log("\n## From the dialog and Settings (app events, this window)\n");
table(["Event", "Where", "Product", "People", "Events"], await hogql(`
  select event, coalesce(toString(properties.trigger), ''), coalesce(toString(properties.product), ''), count(distinct person_id), count()
  from events
  where timestamp > now() - interval ${days} day and ${NOT_INTERNAL}
    and (event in ('import_pack_clicked', 'import_pack_credited')
      or (event like 'purchase_%' and properties.trigger in ('import_limit', 'account_settings')))
  group by 1, 2, 3 order by 1, 2, 3`));

console.log("\n## Packs credited late or not seen landing (this window)\n");
table(["Landed", "Events", "Median wait (ms)", "Slowest (ms)"], await hogql(`
  select toString(properties.landed), count(), quantile(0.5)(toFloat(properties.waitedMs)), max(toFloat(properties.waitedMs))
  from events
  where timestamp > now() - interval ${days} day and event = 'import_pack_credited' and ${NOT_INTERNAL}
  group by 1`));

console.log("\n## Pack refunds (RevenueCat, this window)\n");
table(["Event", "Count"], await hogql(`
  select event, count()
  from events
  where timestamp > now() - interval ${days} day and toString(properties.product_id) = '${PACK_PRODUCT}'
    and event in ('rc_cancellation_event', 'rc_refund_event', 'rc_expiration_event')
  group by 1`));
