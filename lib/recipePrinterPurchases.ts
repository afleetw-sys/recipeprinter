import type {
  EntitlementInfo,
  CustomerInfo,
  Offering,
  Offerings,
  Package,
  Purchases,
  PurchasesError,
} from "@revenuecat/purchases-js";
import { cardJobLocks, proLockReasons, type ProLocks, type ProLockReason } from "@/lib/access/cardJob";
import { holdsPlan, PLAN_ENTITLEMENTS, PLANS, type Ownership, type Place } from "@/lib/access/plans";
import {
  entitlementForTemplate,
  isPremiumTemplate,
  type PremiumRecipePrintTemplate,
} from "@/lib/premiumTemplates";
import type { User } from "firebase/auth";
import { isProductionRuntime } from "@/lib/appEnvironment";
import { localStore } from "@/lib/storage";
import { metaCheckoutAttributes } from "@/lib/adTags";
import {
  RECIPEPRINTER_COOKBOOK_DISCOUNT_PACKAGE_ID,
  RECIPEPRINTER_COOKBOOK_DISCOUNT_PRODUCT_ID,
  RECIPEPRINTER_COOKBOOK_OFFERING_ID,
  RECIPEPRINTER_COOKBOOK_PACKAGE_ID,
  RECIPEPRINTER_COOKBOOK_PRODUCT_ID,
  type CookbookOffer,
} from "@/lib/cookbookProduct";
import {
  proPackageId,
  proProductId,
  RECIPEPRINTER_PRO_ENTITLEMENT_ID,
  RECIPEPRINTER_PRO_OFFERING_ID,
  type ProBillingCycle,
} from "@/lib/proProduct";
import {
  RECIPEPRINTER_STUDIO_ENTITLEMENT_ID,
  RECIPEPRINTER_STUDIO_OFFERING_ID,
  studioPackageId,
  studioProductId,
  type StudioBillingCycle,
} from "@/lib/studioProduct";
import {
  BLACK_FRIDAY_PRO_MONTHLY_PACKAGE_ID,
  BLACK_FRIDAY_PRO_MONTHLY_PRODUCT_ID,
  isBlackFridayLive,
} from "@/lib/blackFriday";
import type { PrintCardSize, RecipePrintTemplate } from "@/types/recipe";
import { revenueCatIdentityTransition } from "@/lib/purchaseAccess";
import { localCurrenciesLive, type PricedProduct, type PriceSheet } from "@/lib/priceCurrency";
import { GIFT_PRODUCT_IDS, giftOfferingFor, type GiftKind } from "@/lib/giftProduct";
import { setLivePriceSheet, visitorCurrency } from "@/lib/visitorCurrency";
import { prefillsDiscountCode } from "@/lib/discountCode";
import { IMPORT_PACK_OFFERING_ID, IMPORT_PACK_PRODUCT_ID } from "@/lib/importPackProduct";
import { STUDIO_ADDON_OFFERING_ID, STUDIO_ADDON_PRODUCT_ID, studioAddonStatus, type PlanEntitlementSnapshot, type StudioAddonStatus } from "@/lib/studioAddon";

type PurchasesModule = typeof import("@revenuecat/purchases-js");

let purchasesModulePromise: Promise<PurchasesModule> | null = null;
let purchasesInstance: Purchases | null = null;
let configuredUserId: string | null = null;
let configuringPromise: Promise<Purchases> | null = null;

const RECIPEPRINTER_CUSTOMER_STORAGE_KEY = "recipeprinter:revenuecat-user-id:v1";
const RECIPEPRINTER_KNOWN_CUSTOMER_STORAGE_KEY =
  "recipeprinter:revenuecat-known-customer:v1";
const RECIPEPRINTER_LINKED_UID_STORAGE_KEY = "recipeprinter:revenuecat-linked-uid:v1";

// A page refresh always looks like "just signed in" to Firebase Auth (the
// session rehydrates from storage a moment after mount), so without this
// the alias call and its toast would fire on every reload for a signed-in
// user instead of once per account per browser.
function hasLinkedRecipePrinterCustomer(uid: string): boolean {
  return localStore.get(RECIPEPRINTER_LINKED_UID_STORAGE_KEY) === uid;
}

function markRecipePrinterCustomerLinked(uid: string): void {
  localStore.set(RECIPEPRINTER_LINKED_UID_STORAGE_KEY, uid);
}

/**
 * Has this browser ever had a reason to exist in RevenueCat?
 *
 * RevenueCat is a billing ledger: a customer record should mean "someone with
 * a purchase relationship", not "someone who opened the site". Calling
 * `configure()` is what mints that record, so it's deferred until there is
 * actually something to find — a purchase, or a signed-in account that might
 * own one. A first-time anonymous visitor has
 * no entitlements *by definition*, so asking RevenueCat about them is a
 * guaranteed empty answer bought with a permanent row in the customer list.
 */
function isKnownRecipePrinterCustomer(): boolean {
  // Unreadable storage must answer "not known": the whole point is to avoid
  // minting a customer record for someone who has never purchased, and a
  // false positive here would do exactly that.
  return localStore.get(RECIPEPRINTER_KNOWN_CUSTOMER_STORAGE_KEY) === "1";
}

function markRecipePrinterCustomerKnown(): void {
  localStore.set(RECIPEPRINTER_KNOWN_CUSTOMER_STORAGE_KEY, "1");
}

function revenueCatApiKey(): string {
  const apiKey = process.env.NEXT_PUBLIC_REVENUECAT_WEB_API_KEY;
  if (!apiKey) {
    throw new Error("Premium templates are temporarily unavailable.");
  }
  return apiKey;
}

async function loadPurchasesModule(): Promise<PurchasesModule> {
  purchasesModulePromise ??= import("@revenuecat/purchases-js");
  return purchasesModulePromise;
}

// RevenueCat's own anonymous-id format: the `$RCAnonymousID:` prefix followed
// by a v4 UUID with the dashes stripped. This is a byte-for-byte replica of
// `Purchases.generateRevenueCatAnonymousAppUserId()` (see purchases-js —
// literally `\`$RCAnonymousID:${uuid().replace(/-/g,"")}\``), reproduced here so
// an id can be minted WITHOUT loading the SDK. RevenueCat decides anonymity by
// a prefix check (`appUserId.startsWith("$RCAnonymousID:")`), so an id made
// here is indistinguishable from one the SDK would make, both to the SDK when
// it later configures with it and to the backend.
const REVENUECAT_ANONYMOUS_PREFIX = "$RCAnonymousID:";

function generateAnonymousAppUserId(): string {
  const hex =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "")
      : Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");
  return `${REVENUECAT_ANONYMOUS_PREFIX}${hex}`;
}

function clearClaimedAnonymousCustomerId(): void {
  localStore.remove(RECIPEPRINTER_CUSTOMER_STORAGE_KEY);
}

/**
 * This browser's RevenueCat app-user id — read from storage, or minted locally.
 *
 * Deliberately does NOT load the purchases SDK. The identity effect on the
 * print page calls this the moment there's something to print, and this used
 * to `await loadPurchasesModule()` purely to call the SDK's id generator —
 * pulling ~700KB of billing code onto every /print visit just to produce a
 * string, which is exactly what the dynamic `import()` everywhere else in this
 * file exists to avoid. The SDK now loads only when `getPurchases()` actually
 * configures it, i.e. on a real purchase, claim, or login.
 *
 * Still async so its call sites don't change; it just no longer awaits anything.
 */
export async function recipePrinterCustomerId(): Promise<string> {
  const stored = localStore.get(RECIPEPRINTER_CUSTOMER_STORAGE_KEY);
  if (stored) return stored;

  // A fresh id either way. When the write fails (or we're on the server) the
  // caller still gets a usable id for this call; it just won't be the same one
  // next time, which is the unavoidable cost of having nowhere to remember it.
  const next = generateAnonymousAppUserId();
  localStore.set(RECIPEPRINTER_CUSTOMER_STORAGE_KEY, next);
  return next;
}

/**
 * Configures the SDK, creating the RevenueCat customer if it doesn't exist.
 *
 * Read that again before adding a caller: reaching this function is what puts
 * a row in the customer list, permanently. It is only legitimate once the user
 * has shown purchase intent, signed in, or already bought something. Loading
 * anything "just to have it ready" on mount — prices, entitlements, offerings
 * — turns every visitor into a customer record. That mistake has been made
 * three separate times in this file's callers; `loadRecipePrinterCustomerInfo`
 * exists precisely so the read-only path can't.
 */
async function getPurchases(userId: string): Promise<Purchases> {
  const { Purchases } = await loadPurchasesModule();

  if (purchasesInstance) {
    if (configuredUserId !== userId) {
      await purchasesInstance.changeUser(userId);
      configuredUserId = userId;
    }
    return purchasesInstance;
  }

  // Concurrent first-time callers (e.g. two effects both requesting the SDK
  // on mount) must await the same configure() rather than each racing past
  // the `!purchasesInstance` check above. If the in-flight configure was for
  // a different identity, switch before returning so entitlement reads don't
  // accidentally use a stale anonymous customer while Firebase is logging in.
  if (configuringPromise) {
    const instance = await configuringPromise;
    if (configuredUserId !== userId) {
      await instance.changeUser(userId);
      configuredUserId = userId;
    }
    return instance;
  }

  if (!configuringPromise) {
    const apiKey = revenueCatApiKey();
    configuringPromise = (async () => {
      try {
        const instance = Purchases.configure({ apiKey, appUserId: userId });
        purchasesInstance = instance;
        configuredUserId = userId;
        // This call is what creates the customer record, so this is the
        // honest moment to record that one now exists. Marking here rather
        // than at each call site means every future path — purchase, login,
        // price lookup — stays covered without having to remember.
        markRecipePrinterCustomerKnown();
        return instance;
      } catch (error) {
        configuringPromise = null;
        throw error;
      }
    })();
  }

  return configuringPromise;
}

export function hasTemplateEntitlement(
  customerInfo: CustomerInfo | null,
  template: PremiumRecipePrintTemplate,
): boolean {
  const entitlement = entitlementForTemplate(template);
  return entitlement !== null && Boolean(customerInfo?.entitlements.active[entitlement]);
}

/**
 * Active RecipePrinter Pro subscriber — every theme, every Pro-only card
 * size, printing multiple recipes at once, advanced layout/customization.
 * The single check every Pro-gated surface should call, so "what counts as
 * Pro" never drifts between call sites.
 *
 * Deliberately the ONLY thing that grants any of those. A legacy $1.99
 * template purchase (`hasTemplateEntitlement`) and a cookbook purchase
 * (a separate, per-project system — see lib/cookbookUnlocks.ts) are each
 * their own narrow entitlement and never imply this one, in either
 * direction: Pro doesn't touch cookbook ownership, and no combination of
 * legacy purchases adds up to Pro. See lib/recipePrinterPurchases.test.ts's
 * "access model" tests for every combination this must hold for.
 */
export function hasProEntitlement(customerInfo: CustomerInfo | null): boolean {
  // From the plan model: any plan that includes everything Pro does is Pro
  // here. Studio does, and a promotional Studio grant carries `studio` alone
  // (RevenueCat sandbox, 2026-12-10).
  return holdsPlan(ownershipFromCustomerInfo(customerInfo), "pro");
}

/**
 * Paying for Pro through a subscription (not a promotional grant, not
 * Studio). Choosing Studio then changes that plan in the customer portal
 * rather than starting a second subscription (decision D16).
 */
export function hasPaidProSubscription(customerInfo: CustomerInfo | null): boolean {
  if (hasStudioEntitlement(customerInfo)) return false;
  const pro = customerInfo?.entitlements.active[RECIPEPRINTER_PRO_ENTITLEMENT_ID];
  if (!pro || !hasLiveEntitlement(customerInfo, RECIPEPRINTER_PRO_ENTITLEMENT_ID)) return false;
  return pro.store !== "promotional";
}

/** A live Studio: every book tool and every download (lib/access/plans.ts). */
export function hasStudioEntitlement(customerInfo: CustomerInfo | null): boolean {
  return holdsPlan(ownershipFromCustomerInfo(customerInfo), "studio");
}

function hasLiveEntitlement(customerInfo: CustomerInfo | null, entitlementId: string): boolean {
  const entitlement = customerInfo?.entitlements.active[entitlementId];
  if (!entitlement) return false;
  // `active` was decided when customerInfo was fetched, and a page reads it
  // once per identity. Its own end date says whether it is still true now, so
  // a tab left open past the end of a plan locks its features and meters
  // imports again without a reload. A renewal the tab hasn't heard of yet is
  // settled by the server: the meter's own check reads the webhook mirror.
  const expiresAt = entitlement.expirationDate;
  return !expiresAt || expiresAt.getTime() > Date.now();
}

function snapshotOf(customerInfo: CustomerInfo | null, entitlementId: string): PlanEntitlementSnapshot | null {
  const held = customerInfo?.entitlements.active[entitlementId];
  if (!held) return null;
  return { productIdentifier: held.productIdentifier, store: held.store, expiresAtMs: held.expirationDate?.getTime() ?? null };
}

/** Whether this account may add Studio to its Pro Annual, already has the
    add-on, or neither (lib/studioAddon.ts). */
export function studioAddonStatusOf(customerInfo: CustomerInfo | null): StudioAddonStatus {
  return studioAddonStatus({
    pro: snapshotOf(customerInfo, RECIPEPRINTER_PRO_ENTITLEMENT_ID),
    studio: snapshotOf(customerInfo, RECIPEPRINTER_STUDIO_ENTITLEMENT_ID),
    nowMs: Date.now(),
  });
}

/**
 * When the cached Pro ends, so the page can fetch customerInfo again at that
 * moment (one read, only then). Null when there's no Pro, or it never ends.
 */
export function proEntitlementEndsAt(customerInfo: CustomerInfo | null): Date | null {
  // The first plan to end (Pro or Studio) is when what the page allows changes.
  const ends = PLAN_ENTITLEMENTS
    .map((id) => customerInfo?.entitlements.active[id]?.expirationDate ?? null)
    .filter((date): date is Date => date !== null);
  return ends.length > 0 ? new Date(Math.min(...ends.map((date) => date.getTime()))) : null;
}

export type { ProLocks, ProLockReason } from "@/lib/access/cardJob";

/** What this customer owns, for lib/access/plans.ts: every plan whose
    entitlement is live, and each single theme bought on its own. */
export function ownershipFromCustomerInfo(customerInfo: CustomerInfo | null): Ownership {
  return {
    plans: new Set(
      PLANS.filter((plan) => plan.entitlement !== null && hasLiveEntitlement(customerInfo, plan.entitlement)).map((plan) => plan.id),
    ),
    ownsTheme: (template) => isPremiumTemplate(template) && hasTemplateEntitlement(customerInfo, template),
  };
}

/**
 * Every Pro-gate boolean the print page needs, from what this customer owns
 * (RevenueCat's customer info) and the one card-job rule the server applies
 * too (lib/access/cardJob.ts, `cardJobLocks`). `customized` comes from
 * `cardLooksCustomized`, never from fields picked by hand, so the page and
 * `/api/card-export` can't disagree about what counts.
 */
export function computeProLocks({
  customerInfo,
  cookbookMode,
  template,
  cardSize,
  recipeCount,
  customized = false,
  place,
}: {
  customerInfo: CustomerInfo | null;
  cookbookMode: boolean;
  /** The open book's place (lib/access/plans.ts `bookPlace`), when known. */
  place?: Place;
  template: RecipePrintTemplate;
  cardSize: PrintCardSize;
  recipeCount: number;
  /** Anything in Customize theme, or a part's own text size
      (`cardLooksCustomized`). Previewing it is free, like a locked theme. */
  customized?: boolean;
}): ProLocks {
  return cardJobLocks({
    owned: ownershipFromCustomerInfo(customerInfo),
    cookbookMode,
    template,
    cardSize,
    recipeCount,
    customized,
    place,
  });
}

/**
 * Whether an import arriving from a landing page or the homepage replaces the
 * recipe already on `/print`, instead of joining it.
 *
 * It does for an account that can hold only one recipe: the capture block
 * means "start me a fresh recipe" (see the pending-import effect in
 * app/print/page.tsx). It must not for Pro, whose recipes accumulate.
 *
 * That import is replayed the moment the queue has loaded, which is before
 * the purchase SDK has answered, so `customerInfo` alone reads every Pro
 * member as free there. Until the SDK answers, a browser that last knew the
 * cook as Pro keeps their recipes; once it has, its answer is the only one.
 */
export function captureImportStartsFresh({
  entitlementLoaded,
  rememberedPro,
  ...locks
}: Parameters<typeof computeProLocks>[0] & {
  /** The purchase SDK has answered for this page load. */
  entitlementLoaded: boolean;
  /** This browser's last answer was Pro (`importsKnownUnlimited`). */
  rememberedPro: boolean;
}): boolean {
  if (!entitlementLoaded && rememberedPro) return false;
  return computeProLocks(locks).multiRecipeAddLocked;
}

/**
 * One place to name which lock(s) are actually in effect — reused by
 * analytics (`pro_feature_encountered`/`pro_feature_used`) and by the
 * upgrade dialog's own title/description, so none of them can report or
 * describe a different reason for the same click.
 *
 * Clicking "Add more recipes" always names multi-recipe printing alone, even
 * if a locked theme or card size also happens to be true at that moment —
 * the cook pressed a specific control asking specifically about adding a
 * recipe, so that's the one reason worth naming, not a "few things" message
 * that buries what they actually clicked. Only the print button (or any
 * other non-"add_more_recipes" trigger) reports every lock currently in
 * effect, since pressing Print really is asking "can this whole job go
 * through," and every restriction on it is relevant there. At that moment
 * the job still only holds one recipe (the second hasn't been added yet),
 * so `multiRecipeLocked` alone wouldn't see the "add_more_recipes" case —
 * the trigger name stands in for it (see `openAddRecipeBelow` in
 * app/print/page.tsx).
 */
export function activeProLockReasons(
  locks: Pick<ProLocks, "themeLocked" | "cardSizeLocked" | "fontScaleLocked" | "multiRecipeLocked">,
  trigger: string,
): ProLockReason[] {
  if (trigger === "add_more_recipes" || trigger === "multi_recipe_found") return ["multi_recipe"];
  return proLockReasons(locks);
}

/**
 * Entitlements for a customer we already know exists.
 *
 * Returns null — without configuring, and so without creating anything — when
 * this browser has never purchased, claimed, or signed in. Callers treat null
 * exactly as "owns nothing", which is what it means.
 *
 * A signed-in account is always asked about, whatever this browser remembers:
 * Pro can reach an account without a checkout ever happening here (granted by
 * hand in RevenueCat, or bought on another device), and skipping the read left
 * that account on Free through every reload. Only an anonymous id can be
 * answered without asking.
 */
export async function loadRecipePrinterCustomerInfo(
  userId: string,
): Promise<CustomerInfo | null> {
  const signedOut = userId.startsWith(REVENUECAT_ANONYMOUS_PREFIX);
  if (signedOut && !isKnownRecipePrinterCustomer()) return null;
  const purchases = await getPurchases(userId);
  // Prices ride along with the entitlement read: every surface that learns who
  // this customer is (account page, /print, the homepage banner) then quotes
  // RevenueCat's real prices without each having to remember to ask.
  void loadRecipePrinterPrices(purchases, userId);
  prefetchCheckout(purchases, userId);
  return purchases.getCustomerInfo();
}

/**
 * Where Stripe.js comes from: the exact URL RevenueCat's bundled Stripe loader
 * looks for. It reuses a `<script>` already on the page with this src instead
 * of adding its own, so loading it ourselves first is a head start, not a
 * second copy. lib/checkoutLoad.test.ts reads the version out of the installed
 * SDK, so an upgrade that moves to a new Stripe.js fails there, not silently.
 */
export const STRIPE_JS_URL = "https://js.stripe.com/dahlia/stripe.js";

/**
 * Start downloading Stripe.js now, alongside the RevenueCat requests checkout
 * waits on, rather than after them (it used to be the second-last step of a
 * strictly serial chain). Only on a click to buy: Stripe.js is a third party
 * with its own cookies, so it has no business on a page nobody is paying on.
 *
 * Exported for the purchase hooks, which call it at the press, before they
 * wait for the account to be linked to RevenueCat: Stripe.js doesn't depend
 * on who is buying. Safe to call more than once; the first tag wins.
 */
export function loadStripeEarly(): void {
  if (typeof document === "undefined") return;
  // No RevenueCat, no checkout to open (`revenueCatApiKey` refuses it), so
  // nothing to fetch Stripe for. Since this runs before the account link, it
  // would otherwise reach Stripe on builds that can never take a payment.
  if (!process.env.NEXT_PUBLIC_REVENUECAT_WEB_API_KEY) return;
  if (document.querySelector('script[src^="https://js.stripe.com/"]')) return;
  const script = document.createElement("script");
  script.src = STRIPE_JS_URL;
  // RevenueCat's loader waits for a found script's `load`/`error` events, so a
  // tag that has already failed would hang checkout forever. Take it away and
  // the loader adds a fresh one of its own.
  script.addEventListener("error", () => script.remove(), { once: true });
  (document.head || document.body).appendChild(script);
}

const OFFERINGS_FRESH_MS = 10 * 60 * 1000;
const offeringsCache = new Map<string, { at: number; offerings: Promise<Offerings> }>();

/**
 * Offerings for this customer in the page's currency, fetched once and shared
 * by the price sheet, the prefetch and checkout itself. Each fetch is two
 * requests in a row (offerings, then their products), which checkout used to
 * pay at the click every time. A failure is forgotten so the next ask retries,
 * and an answer is kept ten minutes, so a tab left open does not sell from a
 * price list days old.
 */
function cachedOfferings(purchases: Purchases, userId: string): Promise<Offerings> {
  const currency = visitorCurrency();
  const key = `${userId}|${currency}`;
  const hit = offeringsCache.get(key);
  if (hit && Date.now() - hit.at < OFFERINGS_FRESH_MS) return hit.offerings;
  const offerings = purchases.getOfferings({ currency });
  const entry = { at: Date.now(), offerings };
  offeringsCache.set(key, entry);
  offerings.catch(() => {
    if (offeringsCache.get(key) === entry) offeringsCache.delete(key);
  });
  return offerings;
}

/**
 * Everything checkout needs that does not need the click: the offerings and
 * RevenueCat's branding (`purchase()` awaits `preload()` before it even asks
 * for a checkout session). Only for a customer whose SDK is already
 * configured, so it can never be the reason a customer record exists.
 */
function prefetchCheckout(purchases: Purchases, userId: string): void {
  cachedOfferings(purchases, userId).catch(() => undefined);
  void purchases.preload().catch(() => undefined);
}

let pricesRequested = false;

/**
 * RevenueCat's own prices for this customer, in the currency checkout will
 * charge, published to every price on screen (`setLivePriceSheet`).
 *
 * Takes an already-configured SDK on purpose, so it can never be the reason a
 * customer record exists. Asks for the same currency `offeringFor` asks for at
 * checkout, and reports the currency RevenueCat answered in rather than the
 * one requested: if a currency is missing from the dashboard, the page shows
 * the dollars the customer will really be charged. Once per visit, and a
 * failure just leaves the built-in table showing.
 */
async function loadRecipePrinterPrices(purchases: Purchases, userId: string): Promise<void> {
  if (!localCurrenciesLive() || pricesRequested) return;
  pricesRequested = true;
  try {
    const { all } = await cachedOfferings(purchases, userId);
    const price = (offeringId: string, packageId: string, productId: string) =>
      findPackage(all[offeringId] ?? null, packageId, productId)?.webBillingProduct.price;
    const prices: Record<PricedProduct, ReturnType<typeof price>> = {
      studio_monthly: price(RECIPEPRINTER_STUDIO_OFFERING_ID, studioPackageId("monthly"), studioProductId("monthly")),
      studio_annual: price(RECIPEPRINTER_STUDIO_OFFERING_ID, studioPackageId("annual"), studioProductId("annual")),
      pro_monthly: price(RECIPEPRINTER_PRO_OFFERING_ID, proPackageId("monthly"), proProductId("monthly")),
      pro_annual: price(RECIPEPRINTER_PRO_OFFERING_ID, proPackageId("annual"), proProductId("annual")),
      cookbook: price(
        RECIPEPRINTER_COOKBOOK_OFFERING_ID,
        RECIPEPRINTER_COOKBOOK_PACKAGE_ID,
        RECIPEPRINTER_COOKBOOK_PRODUCT_ID,
      ),
      cookbook_pro_first: price(
        RECIPEPRINTER_COOKBOOK_OFFERING_ID,
        RECIPEPRINTER_COOKBOOK_DISCOUNT_PACKAGE_ID,
        RECIPEPRINTER_COOKBOOK_DISCOUNT_PRODUCT_ID,
      ),
    };
    const found = Object.values(prices);
    const currency = found[0]?.currency;
    // All or nothing, and all in one currency: a sheet that mixed
    // RevenueCat's numbers with the table's could quote a saving or a discount
    // that neither side actually offers.
    if (!currency || found.some((entry) => entry?.currency !== currency)) return;
    const sheet: PriceSheet = {
      currency,
      amounts: Object.fromEntries(
        Object.entries(prices).map(([product, entry]) => [
          product,
          Math.round(entry!.amountMicros / 10_000),
        ]),
      ) as Record<PricedProduct, number>,
    };
    setLivePriceSheet(sheet);
  } catch (error) {
    pricesRequested = false;
    console.warn("RecipePrinter: could not load live prices", error);
  }
}

/**
 * Links the current RevenueCat customer to a CookPilot account after login.
 *
 * Unlike `changeUser` (a plain identity switch), `identifyUser` aliases the
 * current anonymous customer's purchase history into `uid` when the current
 * identity is anonymous — this is what recovers a template bought before the
 * user ever logged in. `wasCreated` tells the caller whether `uid` already
 * had a RevenueCat customer record (i.e. purchases made under this account
 * elsewhere) versus being brand new.
 */
/**
 * The signed-in account at this moment, never the anonymous session. A
 * checkout fired straight after signing in runs from a render that hasn't seen
 * the new user yet; Firebase already has.
 */
export async function currentAccountUser(): Promise<User | null> {
  const { getFirebaseAuth } = await import("@/lib/firebase/client");
  const user = getFirebaseAuth().currentUser;
  return user && !user.isAnonymous ? user : null;
}

type IdentifyResult = { customerInfo: CustomerInfo; wasCreated: boolean; alreadyLinked: boolean };

// One link per account at a time. Sign-in starts one and a checkout pressed
// straight after starts another; two `identifyUser` calls racing on the same
// guest customer is not something to leave to chance.
let identifying: { uid: string; promise: Promise<IdentifyResult> } | null = null;

export function identifyRecipePrinterCustomer(uid: string): Promise<IdentifyResult> {
  if (identifying?.uid === uid) return identifying.promise;
  const promise = identifyOnce(uid).finally(() => {
    if (identifying?.promise === promise) identifying = null;
  });
  identifying = { uid, promise };
  return promise;
}

async function identifyOnce(uid: string): Promise<IdentifyResult> {
  const alreadyLinked = hasLinkedRecipePrinterCustomer(uid);

  // A reload clears the in-memory SDK instance but not the anonymous buyer ID.
  // Configure that stored buyer first so signing in can still claim a purchase
  // made before the reload instead of jumping straight to an empty account.
  if (!purchasesInstance) {
    const browserCustomerId = localStore.get(RECIPEPRINTER_CUSTOMER_STORAGE_KEY);
    if (browserCustomerId?.startsWith(REVENUECAT_ANONYMOUS_PREFIX)) {
      await getPurchases(browserCustomerId);
    }
  }

  const transition = revenueCatIdentityTransition(configuredUserId, uid);
  if (!purchasesInstance || transition !== "identify") {
    const purchases = await getPurchases(uid);
    markRecipePrinterCustomerLinked(uid);
    return { customerInfo: await purchases.getCustomerInfo(), wasCreated: false, alreadyLinked };
  }

  const result = await purchasesInstance.identifyUser(uid);
  configuredUserId = uid;
  markRecipePrinterCustomerLinked(uid);
  // The just-claimed anonymous ID now belongs to this account. Prepare a new
  // guest identity for any future signed-out purchase in this browser.
  clearClaimedAnonymousCustomerId();
  return { ...result, alreadyLinked };
}

export async function syncRecipePrinterCustomerAttributes({
  userId,
  email,
  displayName,
}: {
  userId: string;
  email?: string | null;
  displayName?: string | null;
}): Promise<void> {
  const purchases = await getPurchases(userId);
  await purchases.setAttributes({
    recipeprinter_customer_id: userId,
    // Lets a Customer List filter on environment in the dashboard, so any
    // test record that slips through is findable without matching id strings.
    environment: isProductionRuntime() ? "production" : "development",
    ...(email ? { $email: email } : {}),
    ...(displayName ? { $displayName: displayName } : {}),
  });
}

/**
 * The named offering, falling back to whatever RevenueCat marks current.
 *
 * The currency is always named, dollars included, and dollars are what it is
 * until local currencies are switched on. Left to itself RevenueCat geolocates
 * the customer and charges in their currency the moment a price for it exists
 * in the dashboard, whatever the page quoted, and its idea of where someone is
 * can differ from the country cookie the displayed price came from. Naming it
 * is what makes the checkout charge the currency the paywall showed.
 */
async function offeringFor(
  purchases: Purchases,
  userId: string,
  offeringId: string,
): Promise<Offering | null> {
  const offerings = await cachedOfferings(purchases, userId);
  return offerings.all[offeringId] ?? offerings.current ?? null;
}

/**
 * Resolves one purchasable package within an offering.
 *
 * Three lookups because RevenueCat dashboard configuration drifts: the product
 * identifier is the reliable key, but packages have historically been reachable
 * only by package id, so both are tried.
 *
 * The closing identity check is the part that matters, and the reason this is
 * one function instead of four copies. The two fallbacks match by *package* id,
 * which is a dashboard-side label — if it were ever pointed at a different
 * product, they would happily return a package that charges for something else.
 * Returning null unless the resolved package's product identifier is exactly
 * the one asked for makes selling the wrong item structurally impossible, and
 * having it in one place means it can't be forgotten at a fifth call site.
 */
function findPackage(
  offering: Offering | null,
  packageId: string,
  productId: string,
): Package | null {
  const candidate =
    offering?.availablePackages.find(
      (option) => option.webBillingProduct.identifier === productId,
    ) ??
    offering?.packagesById[packageId] ??
    offering?.availablePackages.find((option) => option.identifier === packageId);

  return candidate?.webBillingProduct.identifier === productId ? candidate : null;
}

/**
 * Stripe's floating "Developer Tools" launcher, which Stripe.js appends to the
 * page of its own accord once RevenueCat's checkout loads it.
 *
 * Every class on it is build-hashed (`z7mZYGiW__FloatingActionButton`), so the
 * label is the only part of it that will still match after Stripe's next
 * deploy. It is a button, and the whole pill — logo, caret, the panel it opens
 * — lives inside it, so removing this one node takes the widget with it.
 */
const STRIPE_DEV_TOOLS_LAUNCHER = '[aria-label="Open Stripe Developer Tools"]';

/** Does React manage this node? Its fibers hang off the element as own keys. */
function isReactOwned(node: Element): boolean {
  return Object.keys(node).some((key) => key.startsWith("__react"));
}

/**
 * The top of the subtree a vendor built, starting from a node inside it.
 *
 * Walks up while the parent still belongs to the vendor — stopping at `<body>`
 * or at the first node React manages — so the positioning wrapper a widget
 * sits in goes with it, and nothing inside our own tree is ever unmounted from
 * under React.
 */
function vendorSubtreeRoot(node: Element): Element {
  let top = node;
  while (
    top.parentElement &&
    top.parentElement !== document.body &&
    !isReactOwned(top.parentElement)
  ) {
    top = top.parentElement;
  }
  return top;
}

/**
 * Take the checkout's leftovers back out of the document once the sheet is
 * done with them.
 *
 * Two vendors leave two different things behind, and both of them floated over
 * the print preview and then printed with the recipe. It makes no difference
 * whether the cook paid or dismissed the sheet: they arrive with the checkout,
 * and only a reload cleared them.
 *
 * RevenueCat: `purchase()` mounts the checkout into a div it appends to
 * `<body>` and never takes away — and it creates that div with a CLASS of
 * `rcb-ui-root` while looking an existing one up by ID, so the lookup never
 * matches and every trip through checkout leaves another one behind.
 *
 * Stripe: `Stripe.js` adds its own Developer Tools launcher, outside anything
 * RevenueCat owns, so clearing RevenueCat's mount never touched it.
 *
 * Nothing reads any of these nodes afterwards: both SDKs build fresh UI for the
 * next purchase whether or not they find the old, so removing them is safe and
 * self-healing. Called when the flow settles, never while it is open.
 */
function releaseCheckoutMount() {
  if (typeof document === "undefined") return;
  document.querySelectorAll(".rcb-ui-root, #rcb-ui-root").forEach((node) => node.remove());
  document
    .querySelectorAll(STRIPE_DEV_TOOLS_LAUNCHER)
    .forEach((node) => vendorSubtreeRoot(node).remove());
}

/** A purchase that went through: what was charged before tax, and the
    store's id for it (the same one the RevenueCat webhook records). The amount
    is null when a discount code was applied: RevenueCat doesn't hand the
    browser the charged amount, so the package price would be a guess, and no
    ad platform is sent a guess. */
export interface PaidPurchase {
  transactionId: string | null;
  amountMicros: number | null;
  currency: string | null;
}

interface CheckoutResult {
  customerInfo: CustomerInfo;
  cancelled: boolean;
  paid?: PaidPurchase;
  /** The discount code applied when the purchase went through, if any. */
  discountCode?: string | null;
}

/**
 * Checkout's discount-code field, for the purchases that take codes (only the
 * cookbook). `initial` opens checkout with that code already applied, for a
 * code that came in a link (lib/discountCode). Without this, there's no field.
 */
interface DiscountCodeOptions {
  initial: string | null;
}

/**
 * Take one package to checkout.
 *
 * The two exported purchases below differ only in which package they resolve
 * and what they tag the sale with. Everything after that is identical and is
 * identical for a reason: a cancel has to come back as `cancelled` rather than
 * throwing (the caller shows a different message), and `releaseCheckoutMount`
 * has to run down EVERY path including the throw, because RevenueCat and
 * Stripe each leave a node behind that otherwise floats over the print preview
 * and prints with the recipe.
 *
 * That made it two copies of one delicate `try/catch/finally`, which is how a
 * fix lands in one of them. Same argument as `findPackage` above: the part
 * that must not be forgotten belongs in one place.
 */
async function checkout(
  purchases: Purchases,
  rcPackage: Package,
  email: string | null | undefined,
  metadata: Record<string, string>,
  discountCodes?: DiscountCodeOptions,
): Promise<CheckoutResult> {
  // The SDK applies `initial` without calling `onDiscountCodeChanged`, so it
  // starts as the applied code and the callback tracks the cook's edits.
  let appliedCode = discountCodes?.initial ?? null;
  try {
    const result = await purchases.purchase({
      rcPackage,
      customerEmail: email ?? undefined,
      metadata,
      skipSuccessPage: true,
      showDiscountCodeField: Boolean(discountCodes),
      ...(discountCodes?.initial ? { discountCode: discountCodes.initial } : {}),
      ...(discountCodes
        ? {
            onDiscountCodeChanged: (code: string | null) => {
              appliedCode = code;
            },
          }
        : {}),
    });
    return {
      customerInfo: result.customerInfo,
      cancelled: false,
      paid: {
        transactionId: result.storeTransaction?.storeTransactionId ?? null,
        amountMicros: appliedCode ? null : rcPackage.webBillingProduct.price.amountMicros,
        currency: appliedCode ? null : rcPackage.webBillingProduct.price.currency,
      },
      discountCode: appliedCode,
    };
  } catch (error) {
    const { ErrorCode } = await loadPurchasesModule();
    if (isPurchasesError(error) && error.errorCode === ErrorCode.UserCancelledError) {
      return { customerInfo: await purchases.getCustomerInfo(), cancelled: true };
    }
    throw error;
  } finally {
    releaseCheckoutMount();
  }
}

/**
 * Resolves the package for the price this cook was offered
 * (lib/cookbookProduct.ts `cookbookOfferFor`): the regular cookbook, the
 * 20%-off-first one, or a Black Friday one. All unlock the same way; only the
 * price and product id differ. A missing package fails the purchase rather
 * than falling back, so nobody is ever charged a price they weren't shown.
 */
async function packageForCookbook(
  purchases: Purchases,
  userId: string,
  offer: Pick<CookbookOffer, "packageId" | "productId">,
): Promise<Package> {
  const offering = await offeringFor(purchases, userId, RECIPEPRINTER_COOKBOOK_OFFERING_ID);
  const rcPackage = findPackage(offering, offer.packageId, offer.productId);
  if (!rcPackage) throw new Error("The cookbook upgrade isn't ready to buy yet.");
  return rcPackage;
}

export async function purchaseRecipePrinterCookbook({
  userId,
  email,
  projectId,
  offer,
  discountCode,
}: {
  userId: string;
  email?: string | null;
  projectId: string;
  offer: Pick<CookbookOffer, "packageId" | "productId" | "discount">;
  /** A code from a link, to open checkout with it applied. Only on the
      products the code covers (lib/discountCode `prefillsDiscountCode`); the
      code field is shown on every cookbook checkout either way. */
  discountCode?: string | null;
}): Promise<CheckoutResult> {
  loadStripeEarly();
  const purchases = await getPurchases(userId);
  // All at once: none of these needs another's answer, and run in a row they
  // were most of the wait for the payment form (see lib/checkoutLoad.test.ts).
  const [rcPackage] = await Promise.all([
    packageForCookbook(purchases, userId, offer),
    purchases.preload(),
    // Give the cookbook-unlock webhook a reliable purchase→project map. Webhook
    // payloads carry subscriber attributes, but not the purchase-time `metadata`
    // below — so set both (attribute for the server, metadata kept for parity).
    // See docs/cookbook-unlock-webhook.md. The Meta keys tell the same webhook
    // whether this browser may be measured, for the server copy of the Purchase
    // (lib/adTags.ts `metaCheckoutAttributes`); they are cleared when it may not.
    // Still settled before checkout opens, so the attributes are on the
    // customer before any purchase can be.
    purchases
      .setAttributes({ cookbook_project_id: projectId, ...metaCheckoutAttributes() })
      .catch(() => undefined),
  ]);

  return checkout(purchases, rcPackage, email, {
    product: "recipeprinter",
    offer: "cookbook",
    cookbook_project_id: projectId,
    ...(offer.discount ? { discount: offer.discount } : {}),
  }, {
    initial: discountCode && prefillsDiscountCode(offer.productId) ? discountCode : null,
  });
}

async function packageForPro(
  purchases: Purchases,
  userId: string,
  cycle: ProBillingCycle,
): Promise<Package> {
  // During the sale, monthly is the intro-priced product (lib/blackFriday.ts).
  // Missing, the purchase fails rather than charging $4.99 where $2.49 was shown.
  const onSale = cycle === "monthly" && isBlackFridayLive();
  const rcPackage = findPackage(
    await offeringFor(purchases, userId, RECIPEPRINTER_PRO_OFFERING_ID),
    onSale ? BLACK_FRIDAY_PRO_MONTHLY_PACKAGE_ID : proPackageId(cycle),
    onSale ? BLACK_FRIDAY_PRO_MONTHLY_PRODUCT_ID : proProductId(cycle),
  );
  if (!rcPackage) throw new Error("Pro isn't ready to buy yet.");
  return rcPackage;
}

export async function purchaseRecipePrinterPro({
  userId,
  email,
  cycle,
}: {
  userId: string;
  email?: string | null;
  cycle: ProBillingCycle;
}): Promise<{ customerInfo: CustomerInfo; cancelled: boolean }> {
  loadStripeEarly();
  const purchases = await getPurchases(userId);
  const [rcPackage] = await Promise.all([
    packageForPro(purchases, userId, cycle),
    purchases.preload(),
    refuseSecondSubscription(purchases, "pro"),
  ]);
  return checkout(purchases, rcPackage, email, {
    product: "recipeprinter",
    offer: "pro",
    cycle,
    ...(cycle === "monthly" && isBlackFridayLive() ? { discount: "black_friday" } : {}),
  });
}

/**
 * Checkout was about to sell a plan this account already pays for, or Studio
 * to a paying Pro member (who changes plan in the portal instead).
 * `useProPurchase` turns it into "already-active" or "switch-plan".
 */
export class AlreadySubscribedError extends Error {
  constructor(readonly outcome: "already-active" | "switch-plan") {
    super(outcome === "switch-plan" ? "Change to Studio from your Pro plan." : "This plan is already on your account.");
    this.name = "AlreadySubscribedError";
  }
}

/**
 * The last word before a subscription checkout opens, read fresh here rather
 * than trusted from the page: a page whose own read of the account failed holds
 * nothing, and would otherwise sell a second subscription on top of the first.
 */
async function refuseSecondSubscription(
  purchases: Awaited<ReturnType<typeof getPurchases>>,
  plan: "pro" | "studio",
): Promise<void> {
  const info = await purchases.getCustomerInfo();
  // Only a paid plan: a promotional grant (a gift, a partner) has nothing
  // behind it to charge twice, and its holder may subscribe ahead of its end.
  const studio = info.entitlements.active[RECIPEPRINTER_STUDIO_ENTITLEMENT_ID];
  const paidStudio = hasStudioEntitlement(info) && studio?.store !== "promotional";
  if (paidStudio || (plan === "pro" && hasPaidProSubscription(info))) throw new AlreadySubscribedError("already-active");
  if (plan === "studio" && hasPaidProSubscription(info)) throw new AlreadySubscribedError("switch-plan");
}

/**
 * Studio checkout (lib/studioProduct.ts), the same path as Pro's. Only ever for
 * someone with no paid plan: a paying Pro member changes plan through the
 * customer portal instead, so checkout never starts a second subscription
 * (decision D16; RevenueCat's own product change is still beta, D17).
 */
export async function purchaseRecipePrinterStudio({
  userId,
  email,
  cycle,
  discountCode = null,
}: {
  userId: string;
  email?: string | null;
  cycle: StudioBillingCycle;
  /** A code from a link (lib/discountCode.ts), applied as checkout opens. */
  discountCode?: string | null;
}): Promise<CheckoutResult> {
  loadStripeEarly();
  const purchases = await getPurchases(userId);
  const [offering] = await Promise.all([
    offeringFor(purchases, userId, RECIPEPRINTER_STUDIO_OFFERING_ID),
    purchases.preload(),
    refuseSecondSubscription(purchases, "studio"),
  ]);
  const rcPackage = findPackage(offering, studioPackageId(cycle), studioProductId(cycle));
  if (!rcPackage) throw new Error("Studio isn't ready to buy yet.");
  const productId = studioProductId(cycle);
  return checkout(purchases, rcPackage, email, { product: "recipeprinter", offer: "studio", cycle }, {
    initial: discountCode && prefillsDiscountCode(productId) ? discountCode : null,
  });
}

/**
 * Studio added to a paying Pro Annual subscription (lib/studioAddon.ts): a
 * second, monthly subscription beside Pro, on the `studio` entitlement only.
 * Read fresh here, as `refuseSecondSubscription` is: only an account that may
 * add it gets a checkout, so nobody pays for the add-on on top of Studio, or
 * without the Pro Annual it's for.
 */
export async function purchaseRecipePrinterStudioAddon({
  userId,
  email,
}: {
  userId: string;
  email?: string | null;
}): Promise<CheckoutResult> {
  loadStripeEarly();
  const purchases = await getPurchases(userId);
  const [offering, info] = await Promise.all([
    offeringFor(purchases, userId, STUDIO_ADDON_OFFERING_ID),
    purchases.getCustomerInfo(),
    purchases.preload(),
  ]);
  const status = studioAddonStatusOf(info);
  if (status === "has_addon" || hasStudioEntitlement(info)) throw new AlreadySubscribedError("already-active");
  if (status !== "eligible") throw new Error("Studio can be added only to a Pro Annual plan.");
  const rcPackage = findPackage(offering, STUDIO_ADDON_PRODUCT_ID, STUDIO_ADDON_PRODUCT_ID);
  if (!rcPackage) throw new Error("Studio isn't ready to add yet.");
  return checkout(purchases, rcPackage, email, { product: "recipeprinter", offer: "studio_addon", cycle: "monthly" });
}

/**
 * An import pack (lib/importPackProduct.ts): 25 imports, once. A consumable on
 * no entitlement, so nothing about the account's plan changes; CookPilot's
 * webhook adds the imports to the account (recipePrinterImportCredits), once
 * per purchase. Bought as the account's own id only, like everything else.
 */
export async function purchaseRecipePrinterImportPack({
  userId,
  email,
}: {
  userId: string;
  email?: string | null;
}): Promise<CheckoutResult> {
  loadStripeEarly();
  const purchases = await getPurchases(userId);
  const [offering] = await Promise.all([
    offeringFor(purchases, userId, IMPORT_PACK_OFFERING_ID),
    purchases.preload(),
  ]);
  const rcPackage = findPackage(offering, IMPORT_PACK_PRODUCT_ID, IMPORT_PACK_PRODUCT_ID);
  if (!rcPackage) throw new Error("Extra imports aren't ready to buy yet.");
  return checkout(purchases, rcPackage, email, { product: "recipeprinter", offer: "import_pack" });
}

/**
 * A gift for someone else: same checkout, a gift product (attached to no
 * entitlement, so the buyer gets nothing), tagged with this checkout's
 * `giftId` so the buyer's page can find the code CookPilot's webhook makes.
 * Set as attributes too, because a webhook may carry only those (same reason
 * as `cookbook_project_id` above).
 */
export async function purchaseRecipePrinterGift({
  userId,
  email,
  kind,
  giftId,
  toName,
  fromName,
  design,
  message = "",
}: {
  userId: string;
  email?: string | null;
  kind: GiftKind;
  giftId: string;
  /** The card's "For" name. CookPilot keeps it with the gift so a card
   *  downloaded again later still carries it. */
  toName: string;
  fromName: string;
  /** The card design, kept with the gift so the recipient sees the card they were given. */
  design: string;
  message?: string;
}): Promise<CheckoutResult> {
  const purchases = await getPurchases(userId);
  const productId = GIFT_PRODUCT_IDS[kind];
  const rcPackage = findPackage(await offeringFor(purchases, userId, giftOfferingFor(kind)), productId, productId);
  if (!rcPackage) throw new Error("Gifts aren't ready to buy yet.");
  const giftFields = { gift_id: giftId, gift_to: toName, gift_from: fromName, gift_design: design, gift_message: message };
  await purchases
    .setAttributes({ ...giftFields, ...metaCheckoutAttributes() })
    .catch(() => undefined);
  return checkout(purchases, rcPackage, email, {
    product: "recipeprinter",
    offer: productId,
    ...giftFields,
  });
}

/** RevenueCat's hosted billing-management link for the signed-in customer —
 *  where a subscriber changes plan or cancels. Null when the SDK has no
 *  portal URL to offer (e.g. no purchase relationship yet). */
export function proManagementUrl(customerInfo: CustomerInfo | null): string | null {
  return customerInfo?.managementURL ?? null;
}

/** What the server could do about opening the billing portal (see
 *  app/api/pro/manage). */
export type ProPortalLink =
  /** A portal link that opens already signed in. */
  | { kind: "url"; url: string }
  /** RevenueCat confirms there is no web subscription behind this cook's Pro
   *  (e.g. a promotional grant): there is no portal, and nothing a new
   *  checkout could double-charge against. */
  | { kind: "no-subscription" }
  /** Couldn't tell — not configured, signed out, or RevenueCat unreachable. */
  | { kind: "unknown" };

export async function authenticatedProManagementUrl(idToken: string): Promise<ProPortalLink> {
  try {
    const response = await fetch("/api/pro/manage", {
      method: "POST",
      headers: { authorization: `Bearer ${idToken}` },
      cache: "no-store",
    });
    if (response.status === 404) return { kind: "no-subscription" };
    if (!response.ok) return { kind: "unknown" };
    const body = (await response.json()) as { url?: unknown };
    return typeof body.url === "string" ? { kind: "url", url: body.url } : { kind: "unknown" };
  } catch {
    return { kind: "unknown" };
  }
}

export interface ProSubscriptionDetails {
  /** Which plan this is: Studio when the account has a Studio entitlement,
      which includes Pro, so a Studio member is shown Studio, not Pro. */
  plan: "pro" | "studio";
  cycle: ProBillingCycle | null;
  /** True even while canceled (`willRenew: false`) — access lasts through
   *  `expiresAtMs`, it isn't revoked the moment someone cancels. */
  active: boolean;
  willRenew: boolean;
  expiresAtMs: number | null;
  /** Studio added to this Pro Annual (lib/studioAddon.ts): the plan above
      stays Pro, its own subscription, and this is the add-on's. */
  studioAddon: { willRenew: boolean; expiresAtMs: number | null } | null;
}

/** Everything the account menu's Pro section needs to render, derived from
 *  RevenueCat's own `EntitlementInfo` rather than scattered field reads at
 *  each render site. Returns nulls/false across the board when there is no
 *  Pro entitlement at all (never subscribed). */
/** The plan entitlement an account's plan is described by: a live Studio
    first, else Pro, else whichever one it ever had (an ended plan still says
    which plan ended). */
function planEntitlementOf(customerInfo: CustomerInfo | null): { plan: "pro" | "studio"; entitlement: EntitlementInfo } | null {
  const all = customerInfo?.entitlements.all;
  const studio = all?.[RECIPEPRINTER_STUDIO_ENTITLEMENT_ID];
  const pro = all?.[RECIPEPRINTER_PRO_ENTITLEMENT_ID];
  // Studio added to Pro (lib/studioAddon.ts) is described by the Pro it sits on.
  const addon = studio?.productIdentifier === STUDIO_ADDON_PRODUCT_ID;
  if (studio && hasStudioEntitlement(customerInfo) && !(addon && pro)) return { plan: "studio", entitlement: studio };
  if (pro) return { plan: "pro", entitlement: pro };
  return studio ? { plan: "studio", entitlement: studio } : null;
}

function addonDetails(customerInfo: CustomerInfo | null): ProSubscriptionDetails["studioAddon"] {
  const studio = customerInfo?.entitlements.active[RECIPEPRINTER_STUDIO_ENTITLEMENT_ID];
  if (!studio || studio.productIdentifier !== STUDIO_ADDON_PRODUCT_ID || !hasStudioEntitlement(customerInfo)) return null;
  return { willRenew: studio.willRenew, expiresAtMs: studio.expirationDate ? studio.expirationDate.getTime() : null };
}

export function proSubscriptionDetails(customerInfo: CustomerInfo | null): ProSubscriptionDetails {
  const held = planEntitlementOf(customerInfo);
  if (!held) {
    return { plan: "pro", cycle: null, active: false, willRenew: false, expiresAtMs: null, studioAddon: null };
  }
  const { plan, entitlement } = held;
  const product = entitlement.productIdentifier;
  const cycle: ProBillingCycle | null =
    product === proProductId("annual") || product === studioProductId("annual")
      ? "annual"
      : product === proProductId("monthly") ||
          product === BLACK_FRIDAY_PRO_MONTHLY_PRODUCT_ID ||
          product === studioProductId("monthly")
        ? "monthly"
        : null;
  return {
    plan,
    cycle,
    active: entitlement.isActive,
    willRenew: entitlement.willRenew,
    expiresAtMs: entitlement.expirationDate ? entitlement.expirationDate.getTime() : null,
    studioAddon: addonDetails(customerInfo),
  };
}

/**
 * What this subscriber actually pays for Pro, in minor units, or null when
 * RevenueCat does not say (a promotional grant, or the Firestore mirror
 * standing in for a failed live read). Their plan is quoted from this and
 * never from today's price list: someone who subscribed in dollars keeps
 * paying dollars wherever they are now.
 */
export function proPaidPrice(
  customerInfo: CustomerInfo | null,
): { amount: number; currency: string } | null {
  const productId = planEntitlementOf(customerInfo)?.entitlement.productIdentifier;
  const price = productId ? customerInfo?.subscriptionsByProductIdentifier?.[productId]?.price : null;
  return price ? { amount: Math.round(price.amountMicros / 10_000), currency: price.currency } : null;
}

function isPurchasesError(error: unknown): error is PurchasesError {
  return (
    typeof error === "object" &&
    error !== null &&
    "errorCode" in error &&
    typeof (error as { errorCode?: unknown }).errorCode === "number"
  );
}
