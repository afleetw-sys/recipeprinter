# Affiliate program for partners: plan

Status: planned 2026-12-02. Decisions made 2026-12-04 (below). Phase 0 (configurable perks) built
2026-12-04: CookPilot 3046e44 on main, RecipePrinter 58f16c7f. Phase 1 (referral tracking) built
2026-12-05: CookPilot 97e6457, RecipePrinter 8de1c7cc. Both phases live 2026-12-06 (CookPilot functions
deployed, RecipePrinter #459). Partner page and menu row live 2026-12-06 (#463). Phase 2
(commissions) built 2026-12-06: CookPilot 55bfdc2, RecipePrinter 3c3d09ca; not deployed. Builds on the partner
setup (PR #420, CookPilot `recipePrinterPartner`) and the RevenueCat webhook.

## Goal

Partners earn a percentage of every purchase made by the readers they send. The first partner to
refer an account keeps it for good: credit never depends on a code typed at checkout. Rates are set
per partner. Partners may also have a discount code for their readers.

What a partner gets for themselves is set per partner too. Lifetime Pro and every cookbook free is
one possible deal, not the default for everyone. A partner can have any mix of perks and
commission, including commission with no perks, or perks with no commission.

## What a partner is paid for

Per purchase, never per sign-up. An account a partner referred earns them a commission on:

- its first Pro payment, and Pro renewals for a set number of months (default 12);
- every cookbook it buys;
- every gift it buys (the buyer's referrer earns, never the recipient's).

Commission is a percentage of what was actually paid, after tax: `price × (1 − tax_percentage)`,
both from RevenueCat's webhook. `price` is already in USD, so there is no currency conversion.

## Design

### 0. Partner perks (configurable per partner)

Today every partner gets the same thing: lifetime `pro` and the `partner` entitlement, which
unlocks every cookbook. Both are hard-coded in `grantPartner()` and the invite script. That becomes
a per-partner setting.

- **One doc per partner:** `products/recipePrinter/partners/{uid}` holds both halves of the deal:
  ```
  {
    name,
    perks: {
      pro: "lifetime" | {months: number} | null,
      cookbooks: "unlimited" | {count: number} | null,
      untilMs?: number          // optional end to the cookbook perk
    },
    affiliate: {status, rates, payout} | null   // section 2; null = no commission
  }
  ```
  This replaces the separate `affiliates/{uid}` doc in section 2. Codes still live in
  `affiliateCodes/{CODE}`.
- **Invites carry the perks.** `partnerInvites/{code}` gets the same `perks` (and optional
  `affiliate`) block. The script takes them as flags, for example
  `--pro=lifetime|12m|none --cookbooks=unlimited|3|none`. On redeem, the server copies them to
  `partners/{uid}` and grants only what they say.
- **Existing accounts use the same invite.** An invite is claimed by whoever signs in and opens it,
  new account or not, so the RevenueCat dashboard step goes away and every partner has a doc.
  `--list` prints every partner, their deal, books used, and who still pays for Pro.
- **Pro:** `"lifetime"` keeps today's lifetime promotional grant. `{months}` uses the existing
  `grantPromotionalPro(uid, endMs)`. `null` grants nothing. A paid Pro the account already has is
  left alone, and the claim sets `paysForPro` so `--list` shows who to tell to cancel.
- **Cookbooks:**
  - `"unlimited"`: today's behaviour. Grant the `partner` entitlement, unlock every book on redeem
    and each new one when opened.
  - `{count}`: grant the `partner` entitlement, but unlock **on demand only**, never all on redeem.
    The server counts unlock docs with `source: "partner"` and refuses past the count.
  - `null`: no `partner` entitlement. Books are bought like anyone else's.
  - The `partner` entitlement means "has free cookbooks right now". It's granted with the
    perk's end date (`untilMs`) and revoked when a count is used up, so the app stops skipping the
    price. The allowance is decided by the server from the perks doc, never the client.
- **When the allowance is used up** (or `untilMs` has passed), `unlock` returns
  `{ok: false, reason: "allowance_used"}` and the app opens the normal cookbook checkout. Today the
  app assumes a partner never sees checkout, so this fallback is the one app change.
- **Existing partners:** a partner with the entitlement but no perks doc is treated as
  `{pro: "lifetime", cookbooks: "unlimited"}`, so nobody already set up loses anything.
- **Changing a deal:** edit the doc (or rerun the script with new flags). Pro changes go through
  RevenueCat, done by the script. Books already unlocked stay unlocked, as a bought book would.

### 1. Referral tracking (attribution)

- **Link:** `recipeprinter.com/p/{CODE}`. A route handler sets a first-party cookie
  (`rp_affiliate`, 90 days) and redirects to `/`. It reads no database, so it can't fail or slow
  down. A cookie that already exists is never replaced: the first link wins.
- **Discount-code links count too:** `?code=GREATFUL` is already kept in localStorage
  (`lib/discountCode.ts`). The claim below sends it along, and the server maps code to affiliate.
- **Claim:** one CookPilot callable, `recipePrinterAffiliate {op: "claim", affiliateCode?, discountCode?}`,
  called by the app after sign-in only when it holds an unclaimed cookie or code. In one transaction
  it writes `affiliateAttribution` on `products/recipePrinter/users/{uid}` **only if none exists**:
  `{affiliateId, via: "link" | "code", clickedAtMs, claimedAtMs}`. Client writes to that field are
  denied by `firestore.rules`.
- **Rules:**
  - Set once, never changed.
  - Refused if the affiliate is the account itself (no self-referral). This is the only
    self-referral check, on purpose: someone who makes a second account to refer themselves still
    paid, so it costs a discount, not money. Don't add detection for it. Stolen-card abuse is what
    the 30-day hold is for.
  - Refused if the account has already bought anything (existing customers aren't "referred").
  - Every purchase already needs sign-in, so every paid account is attributed before checkout.
- **Typed code with no link (built):** the app sends the code to `claim` right after checkout (it
  already knows it, as it reports it to PostHog). "Existing customer" ignores purchases from the
  last hour (`PURCHASE_GRACE_MS`), so the purchase the code was used on doesn't block its own claim.
  RevenueCat's `offer_code` could back this up server-side in phase 2 if a sandbox purchase shows
  Web Billing fills it.
- **As built:** `/p/{CODE}?to=/page` may land on one of our pages (same-site paths only) and adds
  `utm_source=partner&utm_campaign={code}`. The cookie is server-set, so Safari keeps the full 90
  days. The app sends a claim only when it holds a cookie or code, once per account and code
  (`lib/affiliate.ts`); everyone else loads nothing. Codes are reserved by the invite script
  (`--link`, `--discount`, or `--affiliate=<uid>` for a partner who already claimed) and start
  counting when the invite is claimed. Pausing: set `affiliate.status` to "paused".
- **Rules need no change:** a client can write only listed profile fields on its user doc, and
  `partners`, `affiliateCodes` and `partnerInvites` have no client rules at all, so all are
  server-only already.
- **Copies for visibility only:** PostHog person `$set_once` and a RevenueCat subscriber attribute.
  Money is decided only by the Firestore field.

### 2. Affiliates and rates

- The `affiliate` block of `products/recipePrinter/partners/{partnerUid}` (section 0):
  `{status: "active" | "paused", rates: [{fromMs, proFirst, proRenewal, proRenewalMonths, cookbook, gift, withCode?}], payout: {method, handle}}`.
  `affiliate: null` means the partner earns no commission.
- `products/recipePrinter/affiliateCodes/{CODE}` → `{affiliateId}`, one document read per lookup.
  It covers both the link code and any discount codes.
- A default rate table in code, so a partner only needs rates of their own if negotiated.
- Rates carry start dates. **Each commission saves the rate it used**, so a new deal never changes
  past earnings.
- `withCode` is an optional per-partner rate for sales made with their discount code. That's for
  deals where the discount comes out of the partner's share (for example 10% off plus 15% to them).
  Without it, you absorb the discount and they earn their normal rate on the discounted price.
- Commission is separate from perks and from the `partner` entitlement. Setting either is the same
  script.

### 3. Commissions (decoupled from the webhook)

- **The webhook only records the event.** For `INITIAL_PURCHASE`, `RENEWAL`,
  `NON_RENEWING_PURCHASE` and `CANCELLATION` it writes `affiliateEvents/{event.id}` with
  `create()`. That's one write, and a retried delivery is a no-op. Nothing about commissions can
  make the webhook fail, so Pro access, cookbook unlocks and gifts are never delayed by it.
- **A Firestore `onDocumentCreated` trigger** on `affiliateEvents` does the work, with retries on:
  1. Skip if sandbox (reuse `RECIPEPRINTER_ACCEPT_SANDBOX_EVENTS`) or the account has no
     attribution.
  2. Purchase or renewal: find the rate in force at purchase time, check the renewal window, and
     write `affiliateCommissions/{event.id}` with
     `{affiliateId, uid, eventType, productId, kind, transactionId, priceUsd, taxPct, baseUsd, ratePct, amountUsd, purchasedAtMs, code?, voided: false, payoutId: null}`.
  3. Refund: **only** `CANCELLATION` with `cancel_reason == "CUSTOMER_SUPPORT"`. A plain
     `CANCELLATION` is someone turning off auto-renew and must not void anything. Find the commission
     by `transactionId`: unpaid, set `voided`; already paid, write a negative commission for the next
     payout.
- **Keyed by event `id`, not transaction id:** RevenueCat says two Stripe `RENEWAL` events can share
  one `transaction_id`.
- **No scheduled job.** "Approved" is computed at payout time: older than the hold (30 days), not
  voided, not paid. There's no pending-to-approved status to move and nothing that can fall behind.

### 4. Payouts and statements (no earnings page in v1)

- `scripts/recipeprinter-affiliate-payout.mjs` (CookPilot, same pattern as the invite script):
  - lists approved, unpaid commissions per affiliate, applying a minimum (for example $25);
  - writes a statement per partner (date, product, amount, no customer details);
  - after you pay, marks those commissions with a `payoutId`.
- Pay by PayPal or Wise by hand each month. Build an earnings page only if partners ask for one.
- Clicks and sign-ups come from PostHog, which already records pageviews and attribution. There's no
  click log in Firestore.

### As built (phase 2)

- `recipePrinterCommissionRules.ts` (pure) and `recipePrinterCommission.ts` (webhook record,
  `recipePrinterAffiliateEvent` trigger, refunds, claim catch-up).
- The webhook keeps an event only for payments and real refunds; auto-renew cancellations are never
  stored. If keeping one fails, the webhook finishes everything else and answers 500, so
  RevenueCat redelivers (every other step is safe to repeat).
- Sandbox events are kept only when `RECIPEPRINTER_ACCEPT_SANDBOX_EVENTS` is on, the same switch as
  the rest of the webhook.
- Amounts are whole cents. `affiliateAttribution.proStartMs` holds the first paid Pro charge, where
  the 12-month renewal window starts. A paused partner earns nothing while paused.
- A referral claimed after its purchase (a typed code) credits that purchase: the claim re-runs the
  account's events from the last two hours. Both orders are idempotent.
- Each event doc keeps an `outcome` (commission, not_referred, renewal_window_over, refund_voided...)
  for looking back.
- `/partner` shows cooks sent, on hold, ready to pay and paid so far.

## What the audit changed, and why

| Earlier plan | Now | Why |
|---|---|---|
| Commissions written inside the webhook | Webhook records the event; a separate trigger computes it | A commission bug can't block or delay Pro, unlocks or gifts. |
| Keyed by transaction id | Keyed by event `id` | Stripe renewals can share a transaction id. |
| "Refund = CANCELLATION" (as cookbooks do) | Only `cancel_reason: CUSTOMER_SUPPORT` | Otherwise every Pro auto-renew cancel would void a commission. |
| Scheduled job moving pending to approved | Approval computed at payout | One less moving part, nothing to stall. |
| Click log in Firestore | PostHog | No writes on a public, unauthenticated path; no abuse surface. |
| Slug lookup in the link route | Code in the link, checked at claim | The redirect never touches the database. |
| Code-to-affiliate stored on the affiliate | `affiliateCodes/{CODE}` doc | One document read instead of a query. |
| Client reports typed codes after checkout | Try `offer_code` from the webhook first | Server-side, survives a closed tab. |
| Currency conversion | `price` is already USD | Nothing to convert. |
| Earnings page | Monthly statement from the payout script | Same trust, far less to build and maintain. |

## Known limits

- RevenueCat only sends a refund event when the **latest** period of a subscription is refunded.
  A refund of an earlier renewal isn't seen. The 30-day hold covers most real cases.
- `offer_code` is documented for Stripe. Whether Web Billing fills it is unconfirmed (phase 1 checks).
- A code that leaks to coupon sites still credits its partner. Limit with an end date or use cap
  in RevenueCat if that matters.
- Cookie consent for EU visitors and the 1099 threshold need checking with someone qualified.

## Phases

Each phase ships on its own and is safe to stop after.

0. **Configurable perks (can ship before any affiliate work)**
   - `partners/{uid}` with `perks`, perks on invites, script flags and `--list`,
     `{count}` unlocks with the `allowance_used` fallback to checkout, legacy partners treated as
     unlimited.
   - Done when: a test invite with `--pro=none --cookbooks=1` unlocks one book, the second book
     opens checkout, and an existing partner still unlocks everything.
1. **Tracking (ship first, so early clicks count)**
   - `/p/{CODE}` route, `affiliateCodes`, the `claim` callable, the app's claim after sign-in,
     the `firestore.rules` denial, PostHog `$set_once`.
   - Optional: one sandbox purchase with a code, to see whether `offer_code` is filled.
   - Done when: a test account signed up through a link shows `affiliateAttribution`, and a second
     link doesn't change it.
2. **Commissions**
   - `affiliateEvents` write in the webhook, the trigger, and the affiliate and rate docs.
   - Done when: a sandbox purchase (with sandbox events allowed) writes one commission, a redelivery
     writes nothing new, an auto-renew cancel voids nothing, and a refund voids it.
3. **Payouts**
   - Payout and statement script, partner terms (affiliate disclosure, payout schedule), privacy
     policy line, and tax forms.
4. **Later, only if needed:** earnings page, admin page for rates.

## Tests

Under the repo's rules this is a feature, so no new tests unless Amelia asks. Two places are worth
asking for: the commission maths (rate in force, renewal window, refund handling) as pure functions,
and the "first referral can't be replaced" claim.

## Decisions (Amelia, 2026-12-04)

- Default commission: **20%** of what was paid **after tax** (not after store fees).
- Pro renewals earn for **12 months**.
- A free account that signed up before the click **can** be claimed, as long as it never bought
  anything.
- Cookbook counts are a **lifetime total**. Pro options: lifetime, N months, none.
- Hold **30 days**; payouts monthly by hand, **$25 minimum, PayPal**.
- A partner still paying for Pro: Amelia tells them to cancel (`--list` flags them).
- Still as planned: 90-day referral cookie, attribution permanent once claimed, codes never
  override a first referral.
