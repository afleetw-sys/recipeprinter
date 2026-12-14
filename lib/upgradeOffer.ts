/**
 * Which plans one upgrade dialog offers, and how (Amelia, 2026-12-10: one
 * upgrade experience that adapts to the customer's plan, what they're doing
 * and what opened it, rather than a Pro dialog and a Studio dialog).
 *
 * Every door into `ProUpgradeDialog` asks this with its trigger and the plan
 * the customer is on. Before Studio is live the answer is always Pro alone,
 * for everyone, exactly as today.
 *
 * Once it's live:
 * - A general door (the header's Upgrade, Settings, a sale) offers both
 *   plans as a pricing TABLE: a card each, side by side.
 * - Anything both plans unlock (a premium theme, 4×6 cards, several recipes,
 *   branding, out of free imports, the hourly photo limit) offers a CHOICE
 *   (Amelia, 2026-12-10, after Canva's): the feature's own heading, picture
 *   and reason, with Pro and Studio as two plans to pick from. Pro is
 *   selected, or Studio when the customer is inside a cookbook.
 * - A cookbook feature (a book's cover, chapters, layout, download or size)
 *   offers Studio ALONE: Pro doesn't unlock any of it.
 * - A Pro member is only ever offered Studio, as a plan switch; a Pro
 *   feature has nothing to sell them.
 * - A Studio member is offered nothing: every door stays shut.
 */
import type { PlanId, Place } from "@/lib/access/plans";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { isStudioTrigger } from "@/lib/studioUpgradeCopy";

export type PaidPlan = "pro" | "studio";

export interface UpgradeOffer {
  /** The plans the dialog can sell, in display order. */
  plans: readonly PaidPlan[];
  /** The plan it opens on. */
  start: PaidPlan;
  /** How the plans are shown: a card each with its own button ("table"),
      plans to pick from beside the feature's picture ("choice"), or one plan
      ("single"). */
  layout: "table" | "choice" | "single";
  /** Offered from inside a cookbook, where both plans are on show: Studio is
      marked as the one for a book, and Pro says plainly that cookbook design
      and downloads aren't in it (Amelia, 2026-12-11). */
  inBook?: boolean;
}

/** The header's Upgrade pressed inside a cookbook: both plans, opening on
    Studio, since the book is what they're doing. */
export const TOPBAR_IN_BOOK_TRIGGER = "topbar_button_cookbook";

/** Doors with no one feature behind them. */
const GENERAL_TRIGGERS = new Set<string>([
  "topbar_button",
  TOPBAR_IN_BOOK_TRIGGER,
  "sale_banner",
  "account_menu",
  "studio_general",
  "upgrade_general",
]);

const PRO_ONLY: UpgradeOffer = { plans: ["pro"], start: "pro", layout: "single" };
const STUDIO_ONLY: UpgradeOffer = { plans: ["studio"], start: "studio", layout: "single" };

/** What a door opened by `trigger` offers someone on `current`; null when
    there is nothing to offer (they already have it all). */
export function upgradeOfferFor(
  trigger: string,
  current: PlanId,
  studioLive: boolean = STUDIO_LIVE,
  /** The customer is working on a cookbook: a choice opens on Studio. */
  inCookbook = false,
): UpgradeOffer | null {
  // Before Studio: Pro, as today, whoever opens it (a member's checkout
  // answers "already active", as it always has).
  if (!studioLive) return PRO_ONLY;
  if (current === "studio") return null;
  const cookbook = isStudioTrigger(trigger);
  if (current === "pro") return cookbook || GENERAL_TRIGGERS.has(trigger) ? STUDIO_ONLY : null;
  if (cookbook) return STUDIO_ONLY;
  const inBook = inCookbook || trigger === TOPBAR_IN_BOOK_TRIGGER;
  const layout = GENERAL_TRIGGERS.has(trigger) ? "table" : "choice";
  return inBook ? { plans: ["pro", "studio"], start: "studio", layout, inBook } : { plans: ["pro", "studio"], start: "pro", layout };
}

/** A door is general when no one feature opened it: its title and pictures
    follow the plan selected rather than the feature. */
export function isGeneralUpgradeTrigger(trigger: string): boolean {
  return GENERAL_TRIGGERS.has(trigger);
}

/**
 * Whether the header's Upgrade (the crown on a phone) shows.
 *
 * Hidden once there is nothing left to sell where the customer is: a Studio
 * member anywhere, a Pro member on cards, and anyone inside a book they have
 * bought (Amelia, 2026-12-14). A bought book already includes everything used
 * inside it (lib/access/plans.ts), so an Upgrade there only offers what they
 * just paid for. Before Studio, any book or any paid plan hides it.
 */
export function headerUpgradeShown(
  current: PlanId,
  place: Place,
  onPaidPlan: boolean,
  studioLive: boolean = STUDIO_LIVE,
): boolean {
  const inBook = place.kind === "book";
  if (!studioLive) return !inBook && !onPaidPlan;
  if (current === "studio") return false;
  if (inBook && place.bought) return false;
  return !(current === "pro" && !inBook);
}

/** Which plans a paywall shows, as `pro_plan_selected`'s `plan` reports it:
    one plan, or both side by side (scripts/pricing-report.mjs groups by it). */
export function plansOnOffer(offer: Pick<UpgradeOffer, "plans" | "start">): PaidPlan | "both" {
  return offer.plans.length > 1 ? "both" : offer.start;
}
