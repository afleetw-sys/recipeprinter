import { describe, expect, test } from "vitest";
import { doorOf, funnel } from "./upgrade-funnel.mjs";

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
