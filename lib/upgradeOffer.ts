/**
 * Which plans one upgrade dialog offers, and how (Amelia, 2026-12-10: one
 * upgrade experience that adapts to the customer's plan, what they're doing
 * and what opened it, rather than a Pro dialog and a Studio dialog).
 *
 * Every door into `ProUpgradeDialog` asks this with its trigger and the plan
 * the customer is on.
 *
 * - A general door (the header's Upgrade, Settings, a sale) offers both
 *   plans as a pricing TABLE: a card each, side by side.
 * - Anything both plans unlock (a premium theme, 4×6 cards, several recipes,
 *   branding, out of free imports, the hourly photo limit) offers a CHOICE
 *   (Amelia, 2026-12-10, after Canva's): the feature's own heading, picture
 *   and reason. Pro is the plan shown, with Studio one line under it
 *   (Amelia, 2026-12-24); inside a cookbook both are plans to pick from, with
 *   Studio selected.
 * - A cookbook feature (a book's cover, chapters, layout, download or size)
 *   offers Studio ALONE: Pro doesn't unlock any of it.
 * - A Pro member is only ever offered Studio, as a plan switch; a Pro
 *   feature has nothing to sell them.
 * - A Studio member is offered nothing: every door stays shut.
 */
import type { PlanId, Place } from "@/lib/access/plans";
import { proCycleToOpenOn } from "@/lib/blackFriday";
import type { ProBillingCycle } from "@/lib/proProduct";
import { DEFAULT_STUDIO_CYCLE } from "@/lib/studioProduct";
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

const STUDIO_ONLY: UpgradeOffer = { plans: ["studio"], start: "studio", layout: "single" };

/** What a door opened by `trigger` offers someone on `current`; null when
    there is nothing to offer (they already have it all). */
export function upgradeOfferFor(
  trigger: string,
  current: PlanId,
  /** The customer is working on a cookbook: a choice opens on Studio. */
  inCookbook = false,
): UpgradeOffer | null {
  if (current === "studio") return null;
  const cookbook = isStudioTrigger(trigger);
  if (current === "pro") return cookbook || GENERAL_TRIGGERS.has(trigger) ? STUDIO_ONLY : null;
  if (cookbook) return STUDIO_ONLY;
  const inBook = inCookbook || trigger === TOPBAR_IN_BOOK_TRIGGER;
  const layout = GENERAL_TRIGGERS.has(trigger) ? "table" : "choice";
  return inBook ? { plans: ["pro", "studio"], start: "studio", layout, inBook } : { plans: ["pro", "studio"], start: "pro", layout };
}

/**
 * The billing period each plan opens on (Amelia, 2026-12-24). Pro leads by the
 * year. Studio leading, which is every cookbook door but the import and photo
 * limits (components/ProUpgradeDialog), is by the month, and so
 * is Studio picked from the line under Pro, whose price that line quotes. Side
 * by side, one switch sets both, so both open on Pro's.
 */
export function openingCycles(
  offer: Pick<UpgradeOffer, "start" | "layout">,
  /** Already picked somewhere else (/pricing's switch, before signing in). */
  chosen?: ProBillingCycle,
): Record<PaidPlan, ProBillingCycle> {
  if (chosen) return { pro: chosen, studio: chosen };
  if (offer.start === "studio") return { pro: DEFAULT_STUDIO_CYCLE, studio: DEFAULT_STUDIO_CYCLE };
  const pro = proCycleToOpenOn();
  return { pro, studio: offer.layout === "table" ? pro : DEFAULT_STUDIO_CYCLE };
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
 * just paid for.
 */
export function headerUpgradeShown(current: PlanId, place: Place): boolean {
  const inBook = place.kind === "book";
  if (current === "studio") return false;
  if (inBook && place.bought) return false;
  return !(current === "pro" && !inBook);
}

/** Which plans a paywall shows, as `pro_plan_selected`'s `plan` reports it:
    one plan, or both side by side (scripts/pricing-report.mjs groups by it). */
export function plansOnOffer(offer: Pick<UpgradeOffer, "plans" | "start">): PaidPlan | "both" {
  return offer.plans.length > 1 ? "both" : offer.start;
}

/** What `paywall_viewed` reports about the plans a paywall showed, so a
    Studio funnel and a Pro funnel each start from the paywalls that offered
    that plan: `offered` is `pro`, `studio` or `both`, `start` the plan it
    opened on. */
export function paywallOffer(offer: Pick<UpgradeOffer, "plans" | "start">): { offered: PaidPlan | "both"; start: PaidPlan } {
  return { offered: plansOnOffer(offer), start: offer.start };
}
