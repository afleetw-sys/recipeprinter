import type { CustomerInfo } from "@revenuecat/purchases-js";

/**
 * RecipePrinter partners. Each has their own deal (CookPilot's recipePrinterPartnerPerks.ts):
 * Pro for life, for some months or not at all, and every cookbook, a number of them or none.
 *
 * The RevenueCat `partner` entitlement means "this account has free cookbooks right now", and is
 * all the app checks: it skips the price. The server (CookPilot's `recipePrinterPartner`) decides
 * how many, takes the entitlement away once a count is used up, and writes the same unlock doc a
 * purchase does, so nothing else in the app checks for partners: the 10-recipe cap, the PDF, the
 * library's "Purchased" and duplicate cleanup all read that doc. Pro from a deal is plain
 * promotional `pro`.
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

export type PartnerUnlockResult = { ok: true } | { ok: false; reason: "not_partner" | "allowance_used" };

/**
 * Unlocks this book (saved or not); with an unlimited deal, every cookbook in the account too.
 * `allowance_used`: the deal's count of books has run out, so this one is bought as usual.
 */
export function unlockPartnerCookbooks(projectId: string): Promise<PartnerUnlockResult> {
  return call<PartnerUnlockResult>({ op: "unlock", projectId });
}

/** A partner's deal, as CookPilot's `PartnerPerks`. */
export type PartnerPerks = {
  pro: "lifetime" | { months: number } | null;
  cookbooks: "unlimited" | { count: number } | null;
  untilMs: number | null;
};

/**
 * What an invite is, as CookPilot's `InviteKind`. A partner gets the partner page, the Partner menu
 * row and a referral link; a gift gets the same free things with none of that (/welcome), and can
 * join from Share and earn in the menu.
 * Missing on anything from before kinds, which were all partners.
 */
export type InviteKind = "partner" | "gift";

export type PartnerRedeemResult =
  /** `referralLink`: the code in their recipeprinter.com/p/{CODE} link, when the invite gives one. */
  | { ok: true; kind?: InviteKind; perks: PartnerPerks; referralLink?: string | null }
  | { ok: false; reason: "not_found" | "already_redeemed" };

/** A signed-in account's partner page (/partner), as CookPilot's `partnerMe`. */
export type PartnerMe =
  | { partner: false }
  | {
      partner: true;
      kind?: InviteKind;
      perks: PartnerPerks;
      cookbooksUsed: number;
      referralLink: string | null;
      discountCodes: string[];
      earning: "active" | "paused" | null;
      /** Their link was made from their name when they claimed, and they may change it once. */
      canChangeLink?: boolean;
      /** They may make a link now: a gift joining as a partner, or a partner without one. */
      linkOffer?: { suggested: string | null } | null;
      /** A partner with referral codes: accounts sent and commissions, in cents. */
      referrals: null | { accounts: number; pendingCents: number; readyCents: number; paidCents: number };
      /** How far they've got with being paid. Null or missing while payouts are switched off. */
      payout?: PartnerPayout | null;
    };

/**
 * `incomplete`: Stripe still needs something from them. `review`: Stripe is checking what they
 * sent. `unsupported`: Stripe won't pay this account.
 */
export type PartnerPayout = {
  status: "none" | "incomplete" | "review" | "ready" | "unsupported";
  country: string | null;
};

/** Match PAYOUT_COUNTRIES in CookPilot's recipePrinterPayoutRules.ts. */
export const PAYOUT_COUNTRIES = [
  "US", "AT", "AU", "BE", "BG", "CA", "CH", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GB", "GR", "HR",
  "HU", "IE", "IT", "LI", "LT", "LU", "LV", "MT", "NL", "NO", "PL", "PT", "RO", "SE", "SG", "SI", "SK",
];

export type PayoutLinkResult =
  | { ok: true; url: string }
  | { ok: false; reason: "not_available" | "no_email" | "country" };

/** Stripe's page to give their bank details, or finish giving them. Works once, so ask on each press. */
export function payoutSetupLink(country: string): Promise<PayoutLinkResult> {
  return call<PayoutLinkResult>({ op: "payoutSetup", country });
}

/** Their own Stripe page: payouts, bank account and tax forms. Works once, too. */
export function payoutDashboardLink(): Promise<PayoutLinkResult> {
  return call<PayoutLinkResult>({ op: "payoutDashboard" });
}

export function loadPartnerMe(): Promise<PartnerMe> {
  return call<PartnerMe>({ op: "me" });
}

export type SetLinkResult =
  | { ok: true; referralLink: string }
  | { ok: false; reason: "invalid" | "taken" | "not_allowed" };

/** Makes the signed-in account's referral link. From a gift, this is what joins them as a partner. */
export function setPartnerLink(name: string): Promise<SetLinkResult> {
  return call<SetLinkResult>({ op: "link", code: name });
}

/** What's typed, as it will read in the link: spaces become hyphens. */
export function cleanLinkName(typed: string): string {
  return typed.toLowerCase().replace(/[\s_]+/g, "-");
}

/** Match LINK_PATTERN in CookPilot's recipePrinterPartnerLinkRules.ts, which also refuses some names. */
export function isLinkName(name: string): boolean {
  return /^[a-z0-9](?:[a-z0-9]|-(?!-)){1,22}[a-z0-9]$/.test(name) && /[a-z]/.test(name);
}

/** What an invite gives, without claiming it. Works signed out. */
export function peekPartnerInvite(code: string): Promise<PartnerRedeemResult> {
  return call<PartnerRedeemResult>({ op: "peek", code });
}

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
