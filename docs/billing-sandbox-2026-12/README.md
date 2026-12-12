# RevenueCat sandbox run, 2026-12-10

Evidence for the Free, Pro and Studio billing experiments. The write-up, with a result under each
experiment, is the "Sandbox script" tab of the consolidated plan
(https://claude.ai/artifact/JyUwqiFBwTmUC5CE5x4inH). This folder keeps what that write-up is based on.

Everything ran in the **staging** RevenueCat project (`projb7df5ddb`, Web Billing app `app163db7f8fc`)
with Stripe test cards. Customers are throwaway app user IDs starting `sbx-` with public
mailinator.com inboxes. No real customer, account or money was involved.

## Contents

- `raw-events/`: each test customer's full activity, downloaded from the RevenueCat dashboard
  (`/subscribers/<id>/activity?sandbox_mode=true`), several snapshots per customer. These are the
  originals: never edit them.
- `raw-events/sbx-e01-free-to-studio-120559/`: the v2 API's view of one customer (customer,
  subscriptions, purchases, entitlements).
- `raw-events/sbx-e06-pm-to-sa-after-renewal/`: the same view of experiment 10's customer after
  the 18:15 UTC renewal: Studio annual ended at 18:15:17 and Studio monthly started at that moment,
  set to renew, with `studio` and `pro` held throughout. The dashboard activity export wasn't taken
  again, so the fixture's e06 list stops before that renewal.
- `tools/`: the scripts used. `rc.sh` calls the staging v2 API with the secret fetched from Secret
  Manager on each call (nothing stored here). `portal.sh` prints a one-time Customer Portal link.
  `probe/` is the localhost purchase page (purchases-js with staging's public sandbox key).
  `make-fixtures.py` builds the test fixtures below.
- The fixtures tests replay: `lib/billing/__fixtures__/revenuecatSandbox2026-12.json`, one ordered
  webhook-shaped event list per customer, rebuilt with
  `python3 -I docs/billing-sandbox-2026-12/tools/make-fixtures.py docs/billing-sandbox-2026-12/raw-events lib/billing/__fixtures__/revenuecatSandbox2026-12.json`.

## Customers

| App user ID | Experiments |
| --- | --- |
| sbx-e01-free-to-studio | 1 Free to Studio monthly |
| sbx-e02-eur | 2 EUR purchase, 8 downgrade landing at renewal, 11 second subscription, 16 promotional Studio |
| sbx-e03-studiotest | 3 STUDIOTEST discount, 9 downgrade undone, 15 failed renewal and recovery |
| sbx-e04-pm-to-sm | 4 Pro monthly to Studio monthly, 17 renewal extended 60 days |
| sbx-e05-pa-to-sm | 5 Pro annual to Studio monthly, 14 refund |
| sbx-e06-pm-to-sa | 6 Pro monthly to Studio annual, 10 Studio annual to monthly (scheduled) |
| sbx-e07-sm-to-sa | 7 Studio monthly to annual, 12 cancel, 13 uncancel |
| sbx-e18-gift | 18 Gift a Cookbook purchase |

## What the events require of our code

- Entitlements come from RevenueCat's customer record, never from one event. PRODUCT_CHANGE fires
  when a downgrade is *scheduled* (still listing `studio`) and again when it's undone.
- A downgrade lands as a new subscription at renewal; an upgrade as PRODUCT_CHANGE + RENEWAL in the
  same second with no gap in `pro`.
- No event carries a refund amount. After an upgrade, refund = old price minus PRODUCT_CHANGE's
  `price`. Customer-currency amounts are `price_in_purchased_currency` with `currency`; `price` is USD.
- Refunds arrive as CANCELLATION + EXPIRATION, reason CUSTOMER_SUPPORT, price 0.
- A failed renewal sends BILLING_ISSUE + CANCELLATION + EXPIRATION (BILLING_ERROR) at once; access
  ends (no grace period) and a later RENEWAL restores it when the card is fixed.
- SUBSCRIPTION_EXTENDED carries the old `expiration_at_ms`.
- A promotional grant through the API sends **no event at all**, and grants only the entitlement
  named (`studio` without `pro`).
- Checkout doesn't stop a Pro subscriber buying Studio: two live subscriptions.
- Gift purchases are NON_RENEWING_PURCHASE with no entitlements.
