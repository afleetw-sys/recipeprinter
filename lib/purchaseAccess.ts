export type PurchaseGate =
  | "unlock-cookbook"
  | "unlock-pro"
  | "continue";

/**
 * `proLocked` covers both a locked theme and a locked card size — both are
 * the same purchase now (RecipePrinter Pro), so both resolve to the same
 * `"unlock-pro"` gate. There is no `"unlock-template"` branch: a single
 * premium-template purchase is retired for new sales, so nothing reaches
 * this function locked on a theme it doesn't also consider Pro-unlockable
 * (see `canUse` in lib/access/plans.ts) — an
 * already-owned legacy theme is simply not locked in the first place.
 */
export function purchaseGate({
  cookbookLocked,
  proLocked,
}: {
  cookbookLocked: boolean;
  proLocked: boolean;
}): PurchaseGate {
  if (cookbookLocked) return "unlock-cookbook";
  if (proLocked) return "unlock-pro";
  return "continue";
}

export function revenueCatIdentityTransition(
  currentUserId: string | null,
  targetUserId: string,
): "identify" | "reuse" | "switch" {
  if (currentUserId === targetUserId) return "reuse";
  if (currentUserId?.startsWith("$RCAnonymousID:")) return "identify";
  return "switch";
}
