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
 * - A general door (the header's Upgrade, Settings, a sale) and a limit both
 *   plans lift (out of free imports, the hourly photo limit) offer a CHOICE:
 *   Pro and Studio side by side, Pro selected.
 * - A Pro feature (a premium theme, 4×6 cards, several recipes, branding)
 *   and the pricing page's Get Pro LEAD WITH PRO, with Studio one link away for someone making a book too.
 * - A cookbook feature (a book's cover, chapters, layout, download or size)
 *   offers Studio ALONE: Pro doesn't unlock any of it.
 * - A Pro member is only ever offered Studio, as a plan switch; a Pro
 *   feature has nothing to sell them.
 * - A Studio member is offered nothing: every door stays shut.
 */
import type { PlanId } from "@/lib/access/plans";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import { isStudioTrigger } from "@/lib/studioUpgradeCopy";
import { IMAGE_IMPORT_LIMIT_TRIGGER, IMPORT_LIMIT_TRIGGER } from "@/lib/proUpgradeCopy";

export type PaidPlan = "pro" | "studio";

export interface UpgradeOffer {
  /** The plans the dialog can sell, in display order. */
  plans: readonly PaidPlan[];
  /** The plan it opens on. */
  start: PaidPlan;
  /** How the other plan is reached: side by side ("choice"), from a link
      under the plan ("link"), or not at all ("single"). */
  layout: "choice" | "link" | "single";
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

/** Limits both paid plans lift. */
const SHARED_TRIGGERS = new Set<string>([IMPORT_LIMIT_TRIGGER, IMAGE_IMPORT_LIMIT_TRIGGER, "recipe_apps_upgrade"]);

const PRO_ONLY: UpgradeOffer = { plans: ["pro"], start: "pro", layout: "single" };
const STUDIO_ONLY: UpgradeOffer = { plans: ["studio"], start: "studio", layout: "single" };

/** What a door opened by `trigger` offers someone on `current`; null when
    there is nothing to offer (they already have it all). */
export function upgradeOfferFor(
  trigger: string,
  current: PlanId,
  studioLive: boolean = STUDIO_LIVE,
): UpgradeOffer | null {
  // Before Studio: Pro, as today, whoever opens it (a member's checkout
  // answers "already active", as it always has).
  if (!studioLive) return PRO_ONLY;
  if (current === "studio") return null;
  const cookbook = isStudioTrigger(trigger);
  if (current === "pro") return cookbook || GENERAL_TRIGGERS.has(trigger) ? STUDIO_ONLY : null;
  if (cookbook) return STUDIO_ONLY;
  if (GENERAL_TRIGGERS.has(trigger) || SHARED_TRIGGERS.has(trigger)) {
    return { plans: ["pro", "studio"], start: trigger === TOPBAR_IN_BOOK_TRIGGER ? "studio" : "pro", layout: "choice" };
  }
  return { plans: ["pro", "studio"], start: "pro", layout: "link" };
}

/** A door is general when no one feature opened it: its title and pictures
    follow the plan selected rather than the feature. */
export function isGeneralUpgradeTrigger(trigger: string): boolean {
  return GENERAL_TRIGGERS.has(trigger);
}
