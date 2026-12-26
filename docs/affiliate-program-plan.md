# Affiliate program for partners: plan

Status: planned 2026-12-02. Decisions made 2026-12-04 (below). Phase 0 (configurable perks) built
2026-12-04: CookPilot 3046e44 on main, RecipePrinter 58f16c7f. Phase 1 (referral tracking) built
2026-12-05: CookPilot 97e6457, RecipePrinter 8de1c7cc. Both phases live 2026-12-06 (CookPilot functions
deployed, RecipePrinter #459). Partner page and menu row live 2026-12-06 (#463). Phase 2
(commissions) built and live 2026-12-06: CookPilot 55bfdc2, RecipePrinter 3c3d09ca. Gift invites live
2026-12-06 (#467). Phase 3 payouts: Stripe Connect, planned 2026-12-06 (section 4). Builds on the partner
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

- Pro and Studio payments, renewals included;
- gifts it buys (Gift a Cookbook included; the buyer's referrer earns, never the recipient's);

all in the account's **first year**, counted from the first of these it bought. Single
cookbooks stopped being sold when Studio launched (2026-12-11); the code still pays on one. After that it earns
nothing (Amelia, 2026-12-26; before that, plans stopped at 12 months and cookbooks and gifts never
did). A yearly plan renews as the year ends, so it earns once.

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
  `{status: "active" | "paused", rates: [{fromMs, proFirst, proRenewal, cookbook, gift, withCode?, windowMonths}], payout: {method, handle}}`.
  `affiliate: null` means the partner earns no commission.
- `products/recipePrinter/affiliateCodes/{CODE}` → `{affiliateId}`, one document read per lookup.
  It covers both the link code and any discount codes.
- A default rate table in code (40% of everything since 2026-12-26), saved on each partner when
  they start earning. The terms guarantee a partner their rate for their first 12 months, so
  lowering the default changes only who joins later. A partner with no saved rates follows the
  default: give them some before lowering it.
- Rates carry start dates. **Each commission saves the rate it used**, so a new deal never changes
  past earnings.
- `withCode` is an optional per-partner rate for sales made with their discount code. That's for
  deals where the discount comes out of the partner's share (for example 10% off plus 15% to them).
  Without it, you absorb the discount and they earn their normal rate on the discounted price.
- Commission is separate from perks and from the `partner` entitlement. Setting either is the same
  script.

### Links partners make themselves (built 2026-12-23, released 2026-12-26)

Amelia still sends the invites, so she chooses who's in. She no longer makes links.

- **Partner invite:** claiming it makes a link from their name (the invite's, else their first
  name). They can change it once; the first keeps crediting them.
- **Gift invite:** nothing about earning on `/welcome`. Their avatar menu has **Share and earn**
  (`recipePrinterCanJoin` on the user doc), which opens `/partner`: what it is, a name for their link,
  and the partner terms. Joining makes them a partner at the default 40% and keeps their free things.
- **A partner with no link** (claimed before this): **Create your referral link** on `/partner`.
- **Paused by Amelia:** can't make a link or join again.
- Rules: CookPilot `recipePrinterPartnerLinkRules.ts`; transactions: `recipePrinterPartnerLink.ts`.
  These links are `affiliateCodes/{CODE}` docs with `linkOnly: true`, so one named like a discount
  code is never credited for that discount. Discount codes still come from the script.
- **Release order:** functions first, then the app. New fields are additive and an old app ignores
  them; if the app is reverted, links already made keep crediting. Gifts claimed before this don't
  have `recipePrinterCanJoin`: run the script's `--kind=gift --uid=<uid>` for each one, once.

### 3. Commissions (decoupled from the webhook)

- **The webhook only records the event.** For `INITIAL_PURCHASE`, `RENEWAL`,
  `NON_RENEWING_PURCHASE` and `CANCELLATION` it writes `affiliateEvents/{event.id}` with
  `create()`. That's one write, and a retried delivery is a no-op. Nothing about commissions can
  make the webhook fail, so Pro access, cookbook unlocks and gifts are never delayed by it.
- **A Firestore `onDocumentCreated` trigger** on `affiliateEvents` does the work, with retries on:
  1. Skip if sandbox (reuse `RECIPEPRINTER_ACCEPT_SANDBOX_EVENTS`) or the account has no
     attribution.
  2. Purchase or renewal: find the rate in force at purchase time, check the first-year window, and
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

### 4. Payouts and tax forms: Stripe Connect (decided 2026-12-06)

Amelia doesn't pay anyone by hand or handle a tax form. Partners are paid by **Stripe
Connect** on the Stripe account RevenueCat Web Billing already charges through, and
Stripe collects W-9 / W-8 forms and files 1099s. This replaces the earlier "PayPal email + payout
script" plan. (Compared 2026-12-06: Rewardful, Tolt, FirstPromoter, PromoteKit, Dub Partners,
Impact, PartnerStack, Trolley. Dub was the runner-up: about $90/mo plus 5% of payouts, and we'd
have to feed it our commissions.)

**Cost** (stripe.com/connect/pricing, /connect/1099, checked 2026-12-06): $2 per partner in a month
they're paid, plus 0.25% + 25¢ per payout; nothing in a month with no payouts. 1099s: $2.99 federal +
$1.49 state per form, only for partners over the 1099-NEC threshold ($2,000 from 2026 payments).
Five partners paid $100 each in a month: about $12.50.

**Built 2026-12-26** on Stripe's Accounts v2 (its Express accounts are now legacy). Each partner is a
payout-only "recipient" account with Stripe's Express dashboard. We pay Stripe's fees and cover a
balance below zero, which Stripe requires for this kind of account.

**Partner side** (`/partner`, `components/PartnerPayouts.tsx`), by `me.payout.status`:
- `none`: pick a country, then **Set up payouts** opens Stripe's own pages (bank, identity, tax form).
- `incomplete`: **Continue with Stripe**. `review`: Stripe is checking, nothing to do.
- `ready`: **Open Stripe**, their own Express dashboard (payouts, bank account, 1099s).
- `unsupported`: Stripe won't pay this account; they email us.

**CookPilot** (`recipePrinterPayouts.ts`, `recipePrinterPayoutRules.ts`, `recipePrinterStripe.ts`; the
browser never sees a Stripe id or key):
- Secret `RECIPEPRINTER_STRIPE_PAYOUTS_KEY`, a restricted key: v2 accounts and transfers, read and
  write. Live keys work only in production and test keys only outside it.
- `RECIPEPRINTER_PARTNER_PAYOUTS`: `off` (default; the section is hidden), `setup` (partners can add
  their details, nothing is sent) or `on`. `RECIPEPRINTER_PAYOUT_EMAIL`: who hears how a run went.
- `partners/{uid}.payout`: `{stripeAccountId, country, status, checkedAtMs, payAll?}`. Status is read
  from Stripe when they open their page, so there's no Stripe webhook to run.
- `recipePrinterPartnerPayouts` runs on the 3rd at 15:00 UTC, then daily to the 9th for anything that
  didn't go. One payout a partner a month, `affiliatePayouts/{uid}_{YYYY-MM}`:
  1. **Reserve**, in one transaction: the payout is `sending` and its commissions get their `payoutId`.
  2. **Send**: look for a transfer already in this payout's transfer group, then make one if there
     isn't. (Stripe forgets idempotency keys after a day, so the key alone isn't enough.)
  3. **Settle**: `sent`; or, only when Stripe clearly refused, `failed`, and the commissions are free
     for the next try. No answer leaves it `sending`, and the next run finishes it.
- A paused partner is still paid what they earned before. When a partnership ends, the invite
  script's `--final=<uid>` also pays what's left under $25.
- **Rollback:** an older release ignores `payout` and `affiliatePayouts`, and already counts
  commissions with a `payoutId` as paid. Setting the switch to `off` stops everything.

**Once a year (January):** Stripe prepares the 1099s from the transfers. Amelia reviews and files them
in the Stripe Dashboard: a few clicks, no forms to collect.

**Check before building:**
1. **Checked 2026-12-23:** RevenueCat Web Billing charges through Amelia's own Stripe account
   (Good Problem, LLC; Pro, Studio and cookbook sales are all there). Connect isn't turned on: its
   page offers "Get started", which Amelia does herself.
2. **Balance.** A transfer needs *available* balance, and Stripe's automatic payouts to Amelia's bank
   may leave none. **Checked 2026-12-23:** payouts to her bank run automatically every Friday, and
   Stripe can keep a minimum balance (on, set to $10). Raise that minimum above what partners are
   owed before the first run.
3. Countries: a US platform can pay accounts in the 35 countries in `PAYOUT_COUNTRIES`. Anyone else
   is asked to email us.
4. 1099 settings in the Dashboard: 1099-NEC, collect tax info at onboarding, e-delivery.

### As built (phase 2)

- `recipePrinterCommissionRules.ts` (pure) and `recipePrinterCommission.ts` (webhook record,
  `recipePrinterAffiliateEvent` trigger, refunds, claim catch-up).
- The webhook keeps an event only for payments and real refunds; auto-renew cancellations are never
  stored. If keeping one fails, the webhook finishes everything else and answers 500, so
  RevenueCat redelivers (every other step is safe to repeat).
- Sandbox events are kept only when `RECIPEPRINTER_ACCEPT_SANDBOX_EVENTS` is on, the same switch as
  the rest of the webhook.
- Amounts are whole cents. `affiliateAttribution.firstPaidMs` holds the first purchase that
  earned, where the first year starts (`proStartMs`, from a plan only, before 2026-12-26). A paused partner earns nothing while paused.
- A referral claimed after its purchase (a typed code) credits that purchase: the claim re-runs the
  account's events from the last two hours. Both orders are idempotent.
- Each event doc keeps an `outcome` (commission, not_referred, window_over, refund_voided...)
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
| Earnings page | Totals on `/partner`, transfers in the partner's Stripe Express dashboard | Same trust, far less to build and maintain. |
| PayPal payouts by hand, payout script | Stripe Connect transfers on a monthly schedule | Nobody pays by hand or collects tax forms. |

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
   - Partner terms and privacy policy line: approved by Amelia 2026-12-23, with Studio
     added to what earns and import packs named as not earning. Row 23 of the roadmap tracks it.
   - Stripe Connect payouts (section 4): `payoutSetup` / `payoutDashboard` / `me.payout`, the "Get
     paid" section on `/partner`, the monthly payout function, 1099 settings.
   - Done when: a test partner finishes onboarding in Stripe test mode, a test commission
     past its hold is transferred once on a forced run, a second run transfers nothing, and the
     commission shows paid on `/partner`.
4. **Later, only if needed:** earnings page, admin page for rates.

## Tests

Under the repo's rules this is a feature, so no new tests unless Amelia asks. Two places are worth
asking for: the commission maths (rate in force, renewal window, refund handling) as pure functions,
and the "first referral can't be replaced" claim.

## Decisions (Amelia, 2026-12-04)

- Default commission: ~~20%~~ **40%** (2026-12-26, guaranteed for a partner's first year) of what was paid **after tax** (not after store fees).
- ~~Pro renewals earn for 12 months.~~ An account earns for its **first year**, everything included (2026-12-26).
- A free account that signed up before the click **can** be claimed, as long as it never bought
  anything.
- Cookbook counts are a **lifetime total**. Pro options: lifetime, N months, none.
- Hold **30 days**; payouts monthly, **$25 minimum**. ~~By hand, PayPal~~: changed 2026-12-06 to
  automatic **Stripe Connect** transfers, with Stripe collecting tax forms and filing 1099s.
- A partner still paying for Pro: Amelia tells them to cancel (`--list` flags them).
- Still as planned: 90-day referral cookie, attribution permanent once claimed, codes never
  override a first referral.
