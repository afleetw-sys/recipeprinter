import type { CustomerInfo } from "@revenuecat/purchases-js";

/**
 * RecipePrinter partners: lifetime Pro plus every cookbook free.
 *
 * A partner holds a lifetime promotional `partner` entitlement in RevenueCat (next to a lifetime
 * `pro`). The server (CookPilot's `recipePrinterPartner`) writes the same unlock doc a purchase
 * does for each of their cookbooks, so nothing else in the app checks for partners: the
 * 10-recipe cap, the PDF, the library's "Purchased" and duplicate cleanup all read that doc.
 */
export const PARTNER_ENTITLEMENT_ID = "partner";

export function hasPartnerEntitlement(customerInfo: CustomerInfo | null): boolean {
  const partner = customerInfo?.entitlements.active[PARTNER_ENTITLEMENT_ID];
  if (!partner) return false;
  const expiresAt = partner.expirationDate;
  return !expiresAt || expiresAt.getTime() > Date.now();
}

async function call<T>(data: Record<string, unknown>): Promise<T> {
  const [{ httpsCallable }, { getFns }] = await Promise.all([
    import("firebase/functions"),
    import("@/lib/firebase/functions"),
  ]);
  return (await httpsCallable(getFns(), "recipePrinterPartner")(data)).data as T;
}

/** Unlocks this book (saved or not) and every cookbook already in the partner's account. */
export async function unlockPartnerCookbooks(projectId: string): Promise<boolean> {
  const result = await call<{ ok: boolean }>({ op: "unlock", projectId });
  return result.ok;
}

export type PartnerRedeemResult = { ok: true } | { ok: false; reason: "not_found" | "already_redeemed" };

export function redeemPartnerInvite(code: string): Promise<PartnerRedeemResult> {
  return call<PartnerRedeemResult>({ op: "redeem", code });
}

/** Where /partner/{code} leaves the code for the /partner page (app/partner/[code]/route.ts). */
export const PARTNER_INVITE_COOKIE = "rp_partner_invite";

/** Match CODE_PATTERN in CookPilot's recipePrinterGiftGrantRules.ts. */
export function normalizePartnerCode(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const code = raw.replace(/[\s-]/g, "").toUpperCase();
  return /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{8}$/.test(code) ? code : null;
}
