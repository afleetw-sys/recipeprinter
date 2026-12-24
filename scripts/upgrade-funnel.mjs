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
