#!/usr/bin/env node
/**
 * Pro first against Pro and Studio side by side, in the dialogs that stop a
 * print (lib/cardPlansTest.ts), read-only. While the test is off everyone is
 * in the Pro first row, which is the baseline to start it from
 * (docs/post-release-evaluation.md, "Comparing the printing dialogs").
 *
 *   node scripts/card-plans-report.mjs
 */
import { hogql, table } from "./posthog-query.mjs";
import { comparePresentations, CONVERSION_DAYS, rate } from "./upgrade-funnel.mjs";

const START = "2026-12-24";
/** People in each row before 8% pressing Continue can be told from 16%. */
const ENOUGH = 265;
const EVENTS = [
  "paywall_viewed", "pro_continue_clicked", "purchase_started", "purchase_completed", "print_attempt", "card_download_started",
  "rc_initial_purchase_event", "rc_non_subscription_purchase_event", "rc_product_change_event",
];
const FIELDS = ["presentation", "trigger", "product", "cycle", "gift", "endedBy", "revenue", "product_id"];

const events = [];
// A week at a time: PostHog returns at most 50,000 rows a query. Only people
// who met one of these dialogs, so every other print stays out.
for (let from = Date.parse(`${START}T00:00:00Z`); from < Date.now(); from += 7 * 864e5) {
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const rows = await hogql(`
    select toString(person_id), toUnixTimestamp(timestamp), event, ${FIELDS.map((f) => `toString(properties.${f})`).join(", ")}
    from events
    where timestamp >= '${day(from)}' and timestamp < '${day(from + 7 * 864e5)}'
      and event in (${EVENTS.map((e) => `'${e}'`).join(", ")}) and coalesce(toString(properties.internal), '') != 'true'
      and person_id in (select person_id from events where timestamp >= '${START}' and event = 'paywall_viewed' and coalesce(toString(properties.presentation), '') != '')
    order by timestamp limit 50000`);
  if (rows.length === 50000) throw new Error("More than 50,000 events in a week: read it in shorter steps.");
  for (const [person, t, event, ...values] of rows) {
    const read = Object.fromEntries(FIELDS.map((field, i) => [field, values[i] ?? undefined]));
    events.push({ person, t, event, ...read, gift: Boolean(read.gift) && read.gift !== "false" });
  }
}

const result = comparePresentations(events, { now: Date.now() / 1000 });
const rows = [["Pro first", result.pro_first], ["Side by side", result.side_by_side]];
const usd = (amount) => `$${amount.toFixed(2)}`;

console.log(`# Printing dialogs: Pro first or side by side, ${new Date().toISOString().slice(0, 10)}\n`);
console.log(`People whose first printing dialog was at least ${CONVERSION_DAYS} days ago, and the ${CONVERSION_DAYS} days after it. Each rate has the range it could really be.\n`);
console.log("## Buying\n");
table(["Plans shown", "People", "Bought", "Pro", "Studio", "Yearly", "Revenue", "Revenue per person"],
  rows.map(([name, r]) => [name, r.people, rate(r.paid, r.people), r.pro, r.studio, r.yearly, usd(r.revenue), r.people ? usd(r.revenue / r.people) : "-"]));
console.log("\nRevenue is what RevenueCat charged in those days, in USD, before refunds. Renewals aren't in it.\n");
console.log("## Checkout\n");
table(["Plans shown", "Pressed Continue", "Opened checkout", "Left checkout without buying"],
  rows.map(([name, r]) => [name, rate(r.continued, r.people), rate(r.checkout, r.people), rate(r.left, r.checkout)]));
console.log("\n## Did they get their print?\n");
table(["Plans shown", "Printed or downloaded", "After buying", "For free"],
  rows.map(([name, r]) => [name, rate(r.made, r.people), r.madePaid, r.madeFree]));
console.log("\nA browser can't say whether a print dialog ended in paper, so a print here is one the browser opened.");
const both = result.pro_first.sawBoth + result.side_by_side.sawBoth;
if (both) console.log(`\n${both} people saw both, on two browsers. Each is counted under the first.`);
if (Math.min(result.pro_first.people, result.side_by_side.people) < ENOUGH) {
  console.log(`\nToo few to choose by: that takes about ${ENOUGH} people in each row, for a difference as big as 8% against 16% pressing Continue.`);
}
