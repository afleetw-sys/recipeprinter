/**
 * Studio as an add-on for Pro Annual subscribers (Amelia, 2026-12-18).
 *
 * A Pro Annual member who wants Studio for a few months shouldn't have to give
 * up the year they paid for. They add Studio for $5 a month on top of it, and
 * cancel it when their cookbook's done. Only paying Pro Annual subscribers can
 * buy it: Pro Monthly members switch to Studio Monthly as before (the same
 * total, nothing to give up), and a gifted, promotional or partner Pro isn't a
 * subscription. Someone who wants a year of Studio switches to Studio Annual,
 * which credits their unused Pro.
 *
 * In RevenueCat the add-on is its own monthly product attached to the `studio`
 * entitlement only, so every Studio check (lib/access/plans.ts, the server's
 * mirror) already treats its holder as on Studio, and Pro stays their own
 * annual subscription. CookPilot's webhook cancels the add-on when Pro ends or
 * changes to anything but Pro Annual: it stops renewing, and the month already
 * paid for runs out (RevenueCat's v2 subscription cancel).
 *
 * Pure: no SDK types, so the browser, the tests and CookPilot's copy of the
 * rule read the same thing.
 */
import { proProductId } from "@/lib/proProduct";

/** The RevenueCat product (and package) id, the same in staging and production. */
export const STUDIO_ADDON_PRODUCT_ID = "studio_addon_monthly";

/** The offering that sells it, on its own so no plan picker ever lists it. */
export const STUDIO_ADDON_OFFERING_ID = "studio_addon";

/** USD list price, for words written before checkout states the charged one. */
export const STUDIO_ADDON_PRICE_FALLBACK = "$5";

/** A live or ended plan entitlement, as much of RevenueCat's as the rule needs. */
export interface PlanEntitlementSnapshot {
  productIdentifier: string;
  /** RevenueCat's store: "promotional" for a grant with no subscription behind it. */
  store: string;
  /** Null for no end (lifetime). */
  expiresAtMs: number | null;
}

/**
 * - `eligible`: a paying Pro Annual subscriber with no Studio, who may add it.
 * - `has_addon`: the add-on is live (whatever Pro is doing: CookPilot cancels
 *   it once Pro ends, and it runs out at the end of its paid month).
 * - `not_eligible`: anyone else, who buys or switches to Studio as before.
 */
export type StudioAddonStatus = "eligible" | "has_addon" | "not_eligible";

const live = (held: PlanEntitlementSnapshot | null, nowMs: number): held is PlanEntitlementSnapshot =>
  held !== null && (held.expiresAtMs === null || held.expiresAtMs > nowMs);

export function studioAddonStatus({
  pro,
  studio,
  nowMs,
}: {
  pro: PlanEntitlementSnapshot | null;
  studio: PlanEntitlementSnapshot | null;
  nowMs: number;
}): StudioAddonStatus {
  if (live(studio, nowMs)) return studio.productIdentifier === STUDIO_ADDON_PRODUCT_ID ? "has_addon" : "not_eligible";
  if (!live(pro, nowMs)) return "not_eligible";
  return pro.productIdentifier === proProductId("annual") && pro.store !== "promotional" ? "eligible" : "not_eligible";
}
