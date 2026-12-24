#!/usr/bin/env node
/**
 * Did Pro recover, and did Studio hold? The upgrade dialogs' three designs
 * against each other, read-only (docs/post-release-evaluation.md, "Pro first
 * again"):
 *
 *   Before Studio   2026-09-15 to 2026-12-10, without the Black Friday sale week
 *   Studio launch   2026-12-11 to the first dialog in the new design
 *   Pro first       every dialog marked `design: "pro_first"` (lib/paywallSeen)
 *
 *   node scripts/upgrade-release-report.mjs
 *
 * People, not events, over the same three days from each one's first dialog.
 */
import { hogql, table } from "./posthog-query.mjs";
import { CONVERSION_DAYS, funnel } from "./upgrade-funnel.mjs";

const DESIGN = "pro_first";
const at = (iso) => Date.parse(iso) / 1000;
const START = "2026-09-15";
const SALE = [at("2026-11-24T18:46:00-05:00"), at("2026-12-01T00:00:00-05:00")];
const FREEZE = at("2026-12-10T20:44:00-05:00");
const STUDIO = at("2026-12-11T23:27:00-05:00");
const EVENTS = ["paywall_viewed", "paywall_closed", "paywall_free_way_taken", "pro_continue_clicked", "purchase_completed", "cookbook_workspace_entered", "upgrade_plan_switched"];
const FIELDS = ["trigger", "product", "plan", "cycle", "gift", "design", "seconds"];

const events = [];
const now = Date.now() / 1000;
// A week at a time: PostHog returns at most 50,000 rows a query.
for (let from = Date.parse(`${START}T00:00:00Z`); from / 1000 < now; from += 7 * 864e5) {
  const day = (ms) => new Date(ms).toISOString().slice(0, 10);
  const rows = await hogql(`
    select toString(person_id), toUnixTimestamp(timestamp), event, ${FIELDS.map((f) => `toString(properties.${f})`).join(", ")}
    from events
    where timestamp >= '${day(from)}' and timestamp < '${day(from + 7 * 864e5)}'
      and event in (${EVENTS.map((e) => `'${e}'`).join(", ")}) and coalesce(toString(properties.internal), '') != 'true'
    order by timestamp limit 50000`);
  for (const [person, t, event, ...values] of rows) {
    const read = Object.fromEntries(FIELDS.map((field, i) => [field, values[i] ?? undefined]));
    events.push({ person, t, event, ...read, gift: Boolean(read.gift) && read.gift !== "false" });
  }
}

const released = events.filter((e) => e.event === "paywall_viewed" && e.design === DESIGN).reduce((min, e) => Math.min(min, e.t), Infinity);
const designs = [
  ["Before Studio", (e) => (e.t >= at(`${START}T00:00:00-04:00`) && e.t < SALE[0]) || (e.t >= SALE[1] && e.t < FREEZE)],
  ["Studio launch", (e) => e.t >= STUDIO && e.t < released],
  // By its mark: an old tab goes on showing the old dialog for days.
  ["Pro first", (e) => e.design === DESIGN],
];

/** "7.7% (18)", with the range the true rate is likely in. */
function rate(k, n) {
  if (!n) return "-";
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d, half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return `${(100 * p).toFixed(1)}% (${k}), ${Math.max(0, 100 * (mid - half)).toFixed(0)} to ${(100 * (mid + half)).toFixed(0)}%`;
}

console.log(`# Upgrade dialogs by design, ${new Date().toISOString().slice(0, 10)}\n`);
console.log(Number.isFinite(released) ? `Pro first live since ${new Date(released * 1000).toISOString().slice(0, 16)}Z.` : "Pro first isn't live yet: no dialog carries its mark.");
console.log(`Only people whose first dialog was at least ${CONVERSION_DAYS} days ago. Each rate has the range it could really be.\n`);

const HEADERS = ["Design", "People", "Pressed Continue", "Bought Pro", "of them yearly", "Bought Studio"];
const row = (name, r) => [name, r.people, rate(r.continued, r.people), rate(r.pro, r.people), r.proYearly, rate(r.studio, r.people)];
for (const [key, title] of [["cards", "People printing recipe cards"], ["cookbook", "People making a cookbook"]]) {
  console.log(`\n## ${title}\n`);
  table(HEADERS, designs.map(([name, inPeriod]) => row(name, funnel(events, inPeriod, { now })[key])));
}

console.log("\n## Recipe cards by door\n");
const DOORS = ["Upgrade button", "Print or download", "Add more", "Import limit", "Other"];
table(["Door", ...HEADERS], DOORS.flatMap((door) => designs.map(([name, inPeriod]) => [door, ...row(name, funnel(events, inPeriod, { now, door }).cards)])));

if (Number.isFinite(released)) {
  const marked = events.filter((e) => e.t >= released);
  const closed = marked.filter((e) => e.event === "paywall_closed").map((e) => Number(e.seconds)).sort((a, b) => a - b);
  const free = marked.filter((e) => e.event === "paywall_free_way_taken").length;
  const toStudio = new Set(marked.filter((e) => e.event === "upgrade_plan_switched" && e.plan === "studio").map((e) => e.person)).size;
  console.log(`\nSince Pro first: ${closed.length} dialogs closed without Continue (half within ${closed[Math.floor(closed.length / 2)] ?? "-"} seconds), ${free} free ways taken, ${toStudio} people looked at Studio from a Pro dialog.`);
}
