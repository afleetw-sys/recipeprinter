# Import packs

25 extra imports for $2.99, bought once, never expiring (Amelia, 2026-12-20). They're sold only in
the import limit dialog, as one quiet line under Pro. Pro stays the upgrade. A pack isn't a plan,
a pass or a tier: there's no plan card, no pricing-page entry and no entitlement.

## What the customer sees

- **Import limit dialog** (`components/ProUpgradeDialog.tsx`, `importPack` prop): Free customers
  who are out of free imports see "Or get 25 more imports for $2.99" with "One-time purchase. They
  never expire." under it. The line sits at the very foot, under Pro's button and terms, in both
  footers (Pro-led with Studio tucked, and Pro alone). `offersImportPack` in
  `lib/importPackProduct.ts` decides which dialogs show it: only `import_limit`, and only when the
  dialog sells Pro. The hourly photo limit, Add more and every other door never offer a pack.
- **Signed out:** the line goes to sign-in, worded for the pack, then on to checkout. Purchases
  always need an account. If the account already has bought imports, the dialog closes and says
  they're ready, and nothing is sold. When the server says the account last used in this browser
  has bought imports (`extraOnAccount`), the line reads "Sign in to use your extra imports"
  instead.
- **After buying:** the dialog closes and a note says the imports are ready. The import that was
  refused isn't replayed, which is how Pro works too: the cook imports again. While a bought pack
  hasn't reached the account, the line says it's on its way and can't be pressed, so a slow
  webhook can't sell a second pack.
- **Settings** (`components/AccountExtraImports.tsx`): an "Extra imports" card shows how many are
  left, on Free and on Pro or Studio (where they're saved for later). It isn't shown when there
  are none. The account menu adds "Plus N extra imports." under the free count.
- **Hourly limits are unchanged.** Photo imports are paced by the hour on every plan, packs
  included.

## How it works

Everything that counts is server-side, in CookPilot. The browser only shows what the server says.

| Piece | Where |
| --- | --- |
| Product | RevenueCat Web Billing consumable `import_pack_25`, in offering `import_packs`, attached to **no entitlement** |
| Checkout | `purchaseRecipePrinterImportPack` in `lib/recipePrinterPurchases.ts` (the same `checkout()` as every purchase, bought as the Firebase uid) |
| Crediting | CookPilot `recipePrinterRevenueCatWebhook` → `processImportPackEvent` (`functions/src/recipePrinterRevenueCat.ts`) |
| Balance | `products/recipePrinter/users/{uid}/importCredits/balance` (`functions/src/recipePrinterImportCredits.ts`) |
| Ledger | `products/recipePrinter/importPackPurchases/{transactionId}`, one per purchase |
| Spending | `recipePrinterImportMeter` reserve and settle (`functions/src/recipePrinterImportMeter.ts`) |
| Browser | `lib/importMeter.ts` (`extraLeft`, `waitForExtraImports`), `lib/useImportPackPurchase.ts` |

**When a bought import is spent:** only in `enforce` mode, only for a signed-in account, and only
once the free imports for the 30 days are used up. Pro and Studio never spend them, because those
plans are exempt before the balance is read. A repeat of a link already counted in the 30 days is
free, as it is for free imports. A bought import is spent on reserve and given back if the import
fails, the same as a free one.

**The risks checked before building** (tests in CookPilot
`__tests__/recipePrinterImportMeter.test.ts`, "import packs: bought credit…", and
`__tests__/recipePrinterRevenueCat.test.ts`, "import packs"):

- **Duplicate fulfillment:** the ledger is keyed by RevenueCat's transaction id. Redelivery,
  retries and a later event type for the same purchase credit nothing more.
- **Delayed fulfillment:** the webhook answers 500 on a failed write, so RevenueCat retries it. The
  browser waits up to 20 s for the credit (`import_pack_credited` records how long). After that it
  says the imports are on their way, and stops offering another pack for 10 minutes or until the
  credit shows.
- **Refunds:** packs are spent oldest first, and a refund takes back only that pack's unspent
  imports. Imports already used from it stay used, and other packs are untouched. A refund that
  arrives before its purchase blocks the purchase from crediting later. The balance never goes
  below what's been spent.
- **Concurrent reservations:** the balance is read and written inside the reserve transaction.
  Three imports racing for one bought import get one between them.
- **Stale reservations:** a reserve that never settles is let go after the meter's 5-minute
  pending window. A late success with a ticket is spent once. Without tickets it's free, as for
  free imports.
- **Meter entry caps and expiry:** bought imports never enter the meter's own documents, so the
  30-day window, its `expiresAt` TTL and its 30-entry cap are untouched. The balance document has
  no `expiresAt` and keeps only a bounded list of recent spends (31 days, at most 200).
- **No account:** a purchase with no Firebase uid (it can't happen through the site) is recorded
  in the ledger with `needsReview: "no_account"` and credits nothing.

**Commissions:** a pack is on no entitlement, so `commissionKind` gives it none.

## Prices

$2.99 in the US. Every other currency follows the rule every product's local price follows: Pro
Monthly's rate in that currency (local Pro Monthly ÷ $4.99), times $2.99, rounded to the currency's
usual ending (Amelia, 2026-12-21). `IMPORT_PACK_DASHBOARD_PRICES` in `lib/priceCurrency.ts` holds them,
and `lib/priceCurrency.test.ts` holds them to the rule:

| USD | CAD | GBP | EUR | AUD | NZD | CNY | JPY | HKD | SGD | PLN | CHF | BRL |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 2.99 | 4.49 | 2.49 | 2.49 | 4.49 | 5.49 | 20.99 | 500 | 23.99 | 3.99 | 12.29 | 2.69 | 15.99 |

All thirteen are set on `import_pack_25` in the staging RevenueCat project (2026-12-21). A saved
price can't be edited in RevenueCat, so production's must be entered exactly as above. Checkout
always charges what RevenueCat says.

## Rollback

- **Code:** revert the RecipePrinter PR and the line goes away. Bought imports stay on the
  account, and a CookPilot meter that still knows them keeps spending them.
- **CookPilot:** a meter without pack support ignores the balance document, so anyone with bought
  imports left would be held at the free limit. Don't roll the meter back while any balance is
  above zero. Refund those purchases instead, or redeploy the pack-aware meter.
- **Stored data:** new documents only: `importCredits/balance` per account and
  `importPackPurchases/{transactionId}`. No existing document changes shape. In the browser:
  `recipeprinter:import-extra:v1` and `recipeprinter:import-pack-pending:v1` are new keys, and
  `recipeprinter:import-usage:v1` is unchanged, so an older tab reads it as before and ignores
  the new keys.

## Measuring it

`node scripts/import-pack-report.mjs [days]` (read-only HogQL, default 28 days against the 28
before) reports, for people who reached the import limit dialog: revenue per visitor (Pro, Studio
and packs together), the share who started Pro or Studio, who bought a pack, and who bought two or
more. It also lists the dialog's events, how long credits took and pack refunds.

Events: `paywall_viewed` gains `packOffered`, `import_pack_clicked`, `import_pack_credited`, and
`purchase_*` with `product: "import_pack"` and `packsBefore`. Pro and Studio purchase events now
carry `trigger` too, so a Pro sale from the import limit dialog can be counted.

**Don't take the offer down because Pro conversion drops** (Amelia, 2026-12-20). Lower Pro
conversion with higher revenue per visitor means the pack is working. Judge it on revenue per
import-limit visitor once about 30 people have bought from the dialog.

Baseline before packs (2026-12-21, last 7 days): 7 import-limit visitors, $1.43 per visitor,
1 (14%) started Pro or Studio.

## Setting it up in RevenueCat

For each project (staging first, production only with Amelia's go-ahead):

1. Product `import_pack_25`, Consumable, with the thirteen prices in the table above (customer
   title "25 extra imports", description "25 more recipe imports, used after your free ones. They
   never expire."). Done on staging 2026-12-21; production 2026-12-21 (`prod39967bdc5e`).
2. Attach it to **no entitlement**.
3. Offering `import_packs` with one package whose identifier is `import_pack_25` (the v2 API can
   create these; a package's position must be 1 or more). Done on staging 2026-12-21; production
   2026-12-21 in the dashboard (`ofrng48cd5e8914`).
4. The webhook is the existing one: nothing to add.
