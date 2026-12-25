import { describe, expect, test } from "vitest";
import { comparePresentations, doorOf, funnel } from "./upgrade-funnel.mjs";

const DAY = 86400;
const e = (person, day, event, rest = {}) => ({ person, t: day * DAY, event, ...rest });
const always = () => true;

describe("funnel", () => {
  test("counts a person once, and only what they did within three days", () => {
    const events = [
      e("a", 1, "paywall_viewed", { trigger: "print_button" }),
      e("a", 1.1, "paywall_viewed", { trigger: "topbar_button" }),
      e("a", 1.2, "pro_continue_clicked", { cycle: "annual" }),
      e("a", 1.3, "purchase_completed", { product: "pro", cycle: "annual" }),
      e("b", 1, "paywall_viewed", { trigger: "print_button" }),
      e("b", 5, "purchase_completed", { product: "pro", cycle: "monthly" }),
    ];
    expect(funnel(events, always).cards).toEqual({ people: 2, continued: 1, continuedYearly: 1, pro: 1, proYearly: 1, studio: 0 });
  });

  test("a gift is not a sale", () => {
    const events = [e("a", 1, "paywall_viewed", { trigger: "topbar_button" }), e("a", 1.1, "purchase_completed", { product: "pro", gift: true })];
    expect(funnel(events, always).cards.pro).toBe(0);
  });

  test("splits cookbook makers from people printing cards", () => {
    const events = [
      e("tool", 1, "paywall_viewed", { trigger: "studio_cover" }),
      e("maker", 1, "cookbook_workspace_entered"),
      e("maker", 2, "paywall_viewed", { trigger: "import_limit" }),
      e("once", 1, "cookbook_workspace_entered"),
      e("once", 9, "paywall_viewed", { trigger: "import_limit" }),
    ];
    const { cards, cookbook } = funnel(events, always);
    expect([cards.people, cookbook.people]).toEqual([1, 2]);
  });

  test("leaves out people who haven't had their three days yet", () => {
    const events = [e("old", 1, "paywall_viewed", { trigger: "print_button" }), e("new", 5, "paywall_viewed", { trigger: "print_button" })];
    expect(funnel(events, always, { now: 6 * DAY }).cards.people).toBe(1);
  });

  test("by door, counts whoever saw that door", () => {
    const events = [e("a", 1, "paywall_viewed", { trigger: "print_button" }), e("a", 1.1, "paywall_viewed", { trigger: "topbar_button" })];
    for (const [door, people] of [["Print or download", 1], ["Upgrade button", 1], ["Add more", 0]]) {
      expect(funnel(events, always, { door }).cards.people, door).toBe(people);
    }
    expect(doorOf("studio_cover")).toBe("Cookbook tools");
  });
});

describe("comparePresentations", () => {
  const saw = (person, day, presentation) => e(person, day, "paywall_viewed", { trigger: "print_button", presentation });

  test("a person counts once, under the first presentation they saw", () => {
    const { pro_first, side_by_side } = comparePresentations([saw("a", 1, "pro_first"), saw("a", 2, "side_by_side"), saw("b", 1, "side_by_side"), e("c", 1, "paywall_viewed", { trigger: "topbar_button" })]);
    expect([pro_first.people, side_by_side.people]).toEqual([1, 1]);
    expect(pro_first.sawBoth).toBe(1);
  });

  test("revenue is what was charged after the dialog: no gifts, grants, renewals or earlier sales", () => {
    const { pro_first } = comparePresentations([
      e("a", 0.5, "rc_non_subscription_purchase_event", { revenue: "2.99" }),
      saw("a", 1, "pro_first"),
      e("a", 1.1, "purchase_started", { product: "pro" }),
      e("a", 1.2, "purchase_completed", { product: "pro", cycle: "annual" }),
      e("a", 1.2, "rc_initial_purchase_event", { revenue: "39.99", product_id: "pro_annual" }),
      e("a", 1.3, "rc_initial_purchase_event", { revenue: "9.99", product_id: "rc_promo_pro_monthly" }),
      e("a", 2, "rc_renewal_event", { revenue: "39.99" }),
      e("a", 9, "rc_non_subscription_purchase_event", { revenue: "2.99" }),
      saw("b", 1, "pro_first"),
      e("b", 1.1, "purchase_completed", { product: "pro", gift: true }),
    ]);
    expect(pro_first).toMatchObject({ people: 2, paid: 1, pro: 1, studio: 0, yearly: 1, checkout: 1, left: 0, revenue: 39.99 });
  });

  test("getting the print: after buying, for free, or not at all", () => {
    const { side_by_side } = comparePresentations([
      ...["paid", "free", "threw", "before", "left"].map((person) => saw(person, 1, "side_by_side")),
      e("paid", 1.1, "purchase_completed", { product: "studio" }),
      e("paid", 1.2, "print_attempt", { endedBy: "afterprint" }),
      e("free", 1.1, "card_download_started"),
      e("threw", 1.1, "print_attempt", { endedBy: "threw" }),
      e("before", 0.9, "print_attempt", { endedBy: "afterprint" }),
      e("left", 1.1, "purchase_started", { product: "pro" }),
    ]);
    expect(side_by_side).toMatchObject({ people: 5, made: 2, madePaid: 1, madeFree: 1, checkout: 1, left: 1 });
  });
});
