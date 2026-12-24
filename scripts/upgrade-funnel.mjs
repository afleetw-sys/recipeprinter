/**
 * How a set of upgrade events converted, for scripts/upgrade-release-report.mjs.
 * Pure, so the rules that decide who counts are tested (upgrade-funnel.test.mjs).
 *
 * An event: { person, t (seconds), event, trigger, product, plan, cycle, gift }.
 * A person belongs to the design they first saw a dialog in during the period,
 * and has CONVERSION_DAYS from that dialog to press Continue or pay.
 */
export const CONVERSION_DAYS = 3;
const WINDOW = CONVERSION_DAYS * 86400;

export const isCookbookDoor = (trigger = "") => trigger.startsWith("studio_") || trigger === "topbar_button_cookbook";

/** Which door a dialog was opened from, in the groups the audit used. */
export function doorOf(trigger) {
  if (["topbar_button", "account_menu", "sale_banner"].includes(trigger)) return "Upgrade button";
  if (["print_button", "download_button"].includes(trigger)) return "Print or download";
  if (trigger === "add_more_recipes") return "Add more";
  if (trigger === "import_limit") return "Import limit";
  if (isCookbookDoor(trigger)) return "Cookbook tools";
  return "Other";
}

/**
 * People, Continue and purchases by who they are: someone printing recipe
 * cards, or someone making a cookbook (a cookbook door, or in a cookbook
 * within the conversion window either side of their first dialog).
 *
 * `matured`: only people whose conversion window has ended by `now`, so a
 * fresh release isn't read as converting badly because its people had an hour.
 */
export function funnel(events, inPeriod, { now = Infinity, door = null } = {}) {
  const people = new Map();
  for (const event of events) {
    if (!people.has(event.person)) people.set(event.person, []);
    people.get(event.person).push(event);
  }
  const empty = () => ({ people: 0, continued: 0, continuedYearly: 0, pro: 0, proYearly: 0, studio: 0 });
  const out = { cards: empty(), cookbook: empty() };
  for (const own of people.values()) {
    const seen = own.filter((e) => e.event === "paywall_viewed" && inPeriod(e)).sort((a, b) => a.t - b.t);
    const first = seen.find((e) => !door || doorOf(e.trigger) === door);
    if (!first || first.t + WINDOW > now) continue;
    const cookbook =
      seen.some((e) => isCookbookDoor(e.trigger)) ||
      own.some((e) => e.event === "cookbook_workspace_entered" && Math.abs(e.t - seen[0].t) <= WINDOW);
    const row = out[cookbook ? "cookbook" : "cards"];
    const after = own.filter((e) => e.t >= first.t && e.t <= first.t + WINDOW);
    const continued = after.filter((e) => e.event === "pro_continue_clicked");
    const paid = after.filter((e) => e.event === "purchase_completed" && !e.gift);
    row.people += 1;
    row.continued += continued.length > 0;
    row.continuedYearly += continued.some((e) => e.cycle === "annual");
    row.pro += paid.some((e) => e.product === "pro");
    row.proYearly += paid.some((e) => e.product === "pro" && e.cycle === "annual");
    row.studio += paid.some((e) => e.product === "studio");
  }
  return out;
}

/** "7.7% (18), 5 to 12%": a rate, its count, and the range the true rate is
    likely in. */
export function rate(k, n) {
  if (!n) return "-";
  const z = 1.96, p = k / n, d = 1 + (z * z) / n;
  const mid = (p + (z * z) / (2 * n)) / d, half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return `${(100 * p).toFixed(1)}% (${k}), ${Math.max(0, 100 * (mid - half)).toFixed(0)} to ${(100 * (mid + half)).toFixed(0)}%`;
}

/** What RevenueCat charged: the sale itself, never a renewal or a promo grant. */
const SALES = new Set(["rc_initial_purchase_event", "rc_non_subscription_purchase_event", "rc_product_change_event"]);
const isPromo = (e) => String(e.product_id ?? "").startsWith("rc_promo_");
/** A print that reached the browser, or a file that was made. */
const madeIt = (e) => e.event === "card_download_started" || (e.event === "print_attempt" && e.endedBy !== "threw");

/**
 * Pro first against side by side (lib/cardPlansTest.ts), for
 * scripts/card-plans-report.mjs. One row each, in people: a person belongs to
 * the presentation of the first printing dialog they saw, and what they did in
 * the CONVERSION_DAYS after it counts, whichever dialog it came from. `events`
 * also carry `presentation`, `endedBy`, `revenue` (USD) and `product_id`.
 */
export function comparePresentations(events, { now = Infinity } = {}) {
  const people = new Map();
  for (const event of events) {
    if (!people.has(event.person)) people.set(event.person, []);
    people.get(event.person).push(event);
  }
  const empty = () => ({ people: 0, continued: 0, checkout: 0, left: 0, paid: 0, pro: 0, studio: 0, yearly: 0, revenue: 0, made: 0, madePaid: 0, madeFree: 0, sawBoth: 0 });
  const out = { pro_first: empty(), side_by_side: empty() };
  for (const own of people.values()) {
    const seen = own.filter((e) => e.event === "paywall_viewed" && out[e.presentation]).sort((a, b) => a.t - b.t);
    const first = seen[0];
    if (!first || first.t + WINDOW > now) continue;
    const after = own.filter((e) => e.t >= first.t && e.t <= first.t + WINDOW);
    const did = (event) => after.filter((e) => e.event === event && !e.gift);
    const paid = did("purchase_completed").filter((e) => e.product === "pro" || e.product === "studio");
    const paidAt = Math.min(...paid.map((e) => e.t));
    const made = after.filter(madeIt);
    const row = out[first.presentation];
    row.people += 1;
    row.sawBoth += seen.some((e) => e.presentation !== first.presentation);
    row.continued += did("pro_continue_clicked").length > 0;
    row.checkout += did("purchase_started").length > 0;
    row.left += did("purchase_started").length > 0 && did("purchase_completed").length === 0;
    row.paid += paid.length > 0;
    row.pro += paid.some((e) => e.product === "pro");
    row.studio += paid.some((e) => e.product === "studio");
    row.yearly += paid.some((e) => e.cycle === "annual");
    row.revenue += after.filter((e) => SALES.has(e.event) && !isPromo(e)).reduce((sum, e) => sum + (Number(e.revenue) || 0), 0);
    row.made += made.length > 0;
    row.madePaid += made.some((e) => e.t >= paidAt);
    row.madeFree += made.length > 0 && !made.some((e) => e.t >= paidAt);
  }
  return out;
}
