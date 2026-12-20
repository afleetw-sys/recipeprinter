"use client";

import { useEffect, useRef, useState } from "react";
import type { User } from "firebase/auth";
import type { CookbookOffer } from "@/lib/cookbookProduct";
import { friendlyPurchaseSetupError } from "@/lib/friendlyErrors";
import { track, truncateReason } from "@/lib/analytics";
import { reportCookbookCheckoutStarted, reportCookbookPurchase } from "@/lib/adTags";
import {
  forgetDiscountCode,
  prefillsDiscountCode,
  rememberedDiscountCode,
} from "@/lib/discountCode";
import {
  loadStripeEarly,
  purchaseRecipePrinterCookbook,
} from "@/lib/recipePrinterPurchases";
import {
  isCookbookProjectUnlocked,
  loadCookbookProjectUnlock,
  markCookbookProjectUnlockedLocal,
  markCookbookUnlockPending,
  pendingCookbookUnlock,
  waitForServerCookbookUnlock,
} from "@/lib/cookbookUnlocks";
import { unlockPartnerCookbooks } from "@/lib/partner";
import { claimAffiliateIfPending } from "@/lib/affiliate";

/** How long a book waits on RevenueCat to learn whether this is a partner, when the page opens. */
const PARTNER_WAIT_MS = 4000;

/** The longest a download straight after checkout waits for the webhook's unlock (it usually
    lands within a minute). After that the PDF route's own just-bought retries take over. */
const JUST_BOUGHT_UNLOCK_WAIT_MS = 2 * 60 * 1000;

interface UseCookbookPurchaseOptions {
  cookPilotUser: User | null;
  cookbookMode: boolean;
  projectId: string;
  /** The price THIS purchase is offered at, right now, and the package that
      charges it (lib/cookbookProduct.ts `cookbookOfferFor`) — computed by the
      caller from `effectiveCustomerInfo`/the signed-in profile, re-checked
      fresh at call time rather than cached here. */
  offer: CookbookOffer;
  /** A partner (lib/partner.ts): every cookbook is theirs free. Null while RevenueCat hasn't
      answered yet, which is waited on (at most PARTNER_WAIT_MS) as part of opening the page. */
  isPartner: boolean | null;
  /** The account's plan downloads every book (`downloadsEveryBook` in
      lib/access/plans.ts). The book isn't bought: nothing records an
      unlock, and it's locked again if Studio ends. */
  downloadsEveryBook?: boolean;
  showToast: (message: string) => void;
  /** For a failure the cook needs to notice. Optional: a caller with only one
      kind of message (the account menu's inline status) falls back to `showToast`. */
  showErrorToast?: (message: string) => void;
  clearToast: () => void;
  onFreshPurchase: () => void;
  /** Fired once a purchase actually grants (never on cancel/failure) with
      whether it used the discount — lets the caller optimistically mark
      this account as no longer eligible immediately, without waiting for a
      Firestore round trip, so a second cookbook purchase started later in
      the same session can't also resolve the discounted product. */
  onCookbookGranted: (usedDiscount: boolean) => void;
  /** Buy was pressed signed out. Checkout doesn't open; the caller asks the
      cook to sign in and resumes the purchase once they have (see
      `lib/purchaseAfterSignIn`, which carries it across a phone's redirect). */
  onSignInRequired: () => void;
  /** Links the account to RevenueCat before checkout when sign-in's own link
      hasn't landed (`usePremiumTemplatePurchase`'s `linkAccountCustomer`). */
  linkCustomer: (uid: string) => Promise<unknown>;
}

/**
 * Owns the "make it a cookbook" paywall: whether this project is already
 * unlocked, and the purchase flow triggered at export time. Mirrors
 * usePremiumTemplatePurchase's unlock-then-continue shape, against a
 * per-project unlock rather than a per-template entitlement.
 *
 * It takes no RevenueCat `CustomerInfo`, deliberately. It used to accept
 * `customerInfo` and `refreshCustomerInfo` and read neither — both were left
 * behind when the account-wide entitlement bridge below was deleted, and while
 * they sat in the signature this looked like a hook that consults entitlements.
 * It does not: ACCESS here is one thing, a server-written unlock document,
 * unrelated to Pro. `offer` is the one exception, and it's
 * PRICE, not access — an offer the caller has already resolved
 * (Pro status and prior-grant history live entirely outside this hook), used
 * only to pick which of two identically-unlocking RevenueCat products to
 * check out with.
 */
export type GiftCreditChoice = "use" | "pay" | "cancel";

export function useCookbookPurchase({
  cookPilotUser,
  cookbookMode,
  projectId,
  offer,
  isPartner,
  downloadsEveryBook = false,
  showToast,
  showErrorToast = showToast,
  clearToast,
  onFreshPurchase,
  onCookbookGranted,
  onSignInRequired,
  linkCustomer,
}: UseCookbookPurchaseOptions) {
  const [cookbookPurchaseBusy, setCookbookPurchaseBusy] = useState(false);
  const [projectUnlocked, setProjectUnlocked] = useState(() =>
    isCookbookProjectUnlocked(projectId),
  );
  const unlockKey = cookPilotUser ? `${cookPilotUser.uid}:${projectId}` : null;
  const [resolvedUnlockKey, setResolvedUnlockKey] = useState<string | null>(() =>
    isCookbookProjectUnlocked(projectId) ? unlockKey : null,
  );

  useEffect(() => {
    setProjectUnlocked(isCookbookProjectUnlocked(projectId));
    if (!cookPilotUser) {
      // Signed out there is no server to ask, so the local marker is the only
      // answer available — see `loadCookbookProjectUnlock`.
      setResolvedUnlockKey(null);
      return;
    }
    // Signed in, ALWAYS ask, even when the cache says unlocked. Skipping the
    // read on a cached "yes" is what let a stale marker outrank the account:
    // /projects (reading Firestore) showed "Not purchased" while this page
    // showed an unlocked book, and no amount of deleting documents could
    // change it. The answer below can now revoke as well as grant.
    const key = `${cookPilotUser.uid}:${projectId}`;
    let cancelled = false;
    loadCookbookProjectUnlock(cookPilotUser.uid, projectId)
      .then((unlocked) => {
        if (!cancelled) setProjectUnlocked(unlocked);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setResolvedUnlockKey(key);
      });
    return () => {
      cancelled = true;
    };
    // The uid, not the User object: Firebase replaces that object on every
    // token refresh, and depending on its identity re-issued both unlock reads
    // for an account that had not changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookPilotUser?.uid, projectId]);

  // A purchase that completed on THIS device but whose webhook write hasn't
  // landed yet. `markCookbookUnlockPending` is set at checkout and cleared once
  // the project is marked, so this only ever matches the project just bought —
  // it cannot grant a different one.
  useEffect(() => {
    if (projectUnlocked || pendingCookbookUnlock() !== projectId) return;
    markCookbookProjectUnlockedLocal(projectId);
    setProjectUnlocked(true);
  }, [projectId, projectUnlocked]);

  // Partners (lib/partner.ts). Whether someone is one is settled when the page opens: a book
  // waits for RevenueCat's answer (at most PARTNER_WAIT_MS) as part of loading, never later.
  // A partner's book is unlocked from then on, with no price, cap or loading screen, while the
  // server writes its unlock in the background. Only the PDF needs that unlock, so a download
  // waits for it (`cookbookAccessReady`). One request per book per page.
  const [partnerWaitOver, setPartnerWaitOver] = useState(false);
  useEffect(() => {
    if (isPartner !== null) return;
    const timer = window.setTimeout(() => setPartnerWaitOver(true), PARTNER_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [isPartner]);
  // A deal with a count of books (lib/partner.ts) can run out while RevenueCat still says partner:
  // the server then refuses, and this account buys books as usual for the rest of the page.
  const [partnerAllowanceUsed, setPartnerAllowanceUsed] = useState(false);
  const partnerUnknown = Boolean(cookbookMode && cookPilotUser && isPartner === null && !partnerWaitOver);
  const partnerAccess = Boolean(cookbookMode && cookPilotUser && isPartner === true && !partnerAllowanceUsed);
  const partnerUnlocks = useRef(new Map<string, Promise<boolean>>());
  const currentUnlockKey = useRef(unlockKey);
  currentUnlockKey.current = unlockKey;
  function partnerUnlock(): Promise<boolean> {
    const key = unlockKey;
    if (!key) return Promise.resolve(false);
    const existing = partnerUnlocks.current.get(key);
    if (existing) return existing;
    const pending = unlockPartnerCookbooks(projectId)
      .then((result) => {
        if (!result.ok && result.reason === "allowance_used") setPartnerAllowanceUsed(true);
        return result.ok;
      })
      .catch(() => false)
      .then((ok) => {
        if (ok) {
          markCookbookProjectUnlockedLocal(projectId);
          if (currentUnlockKey.current === key) setProjectUnlocked(true);
        } else {
          // Not cached, so the next download asks again.
          partnerUnlocks.current.delete(key);
        }
        return ok;
      });
    partnerUnlocks.current.set(key, pending);
    return pending;
  }
  useEffect(() => {
    if (!partnerAccess || projectUnlocked || resolvedUnlockKey !== unlockKey) return;
    void partnerUnlock();
    // partnerUnlock reads only what these already cover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [partnerAccess, projectUnlocked, resolvedUnlockKey, unlockKey]);

  // Checkout closed on this page: RevenueCat's webhook writes the unlock the PDF route reads
  // seconds to a minute later. Listened for from the moment the payment clears.
  const justBoughtUnlock = useRef<{ key: string; landed: Promise<boolean> } | null>(null);

  /** Whether the server holds this book's unlock: true at once for anyone but a partner whose
      background unlock hasn't landed yet, or a book bought on this page moments ago, which
      this waits for (behind the export's own "Preparing…"). Call before downloading. */
  async function cookbookAccessReady(): Promise<boolean> {
    const justBought = justBoughtUnlock.current;
    // Waited for, but never a "no": if it still hasn't landed, the PDF route's retries carry on.
    if (justBought && justBought.key === unlockKey) await justBought.landed;
    if (!partnerAccess || projectUnlocked || isCookbookProjectUnlocked(projectId)) return true;
    return partnerUnlock();
  }

  /* The legacy account-wide bridge lived here, and it was a free-unlock hole.
     It granted access to whatever project was open whenever the RevenueCat
     `cookbook` entitlement was present and no unlock doc was found — guarded
     only by a localStorage key, so a fresh browser profile re-armed it. Buy one
     cookbook, open another in incognito, and it unlocked. The Firestore rules
     lockdown could not touch it: it writes nothing, it just flips local state.

     It is deleted rather than repaired because it protects nobody: the cookbook
     was not yet on sale when it went, so no customer can hold the former
     account-wide unlock. Entitlement is now one thing only: a server-written
     unlock document. */

  // The local marker is evidence of NEITHER answer for a signed-in account: a
  // missing one may just be a new device, and a present one may be stale (a
  // deleted or refunded unlock). So while signed in, access stays tri-state
  // until the server answers — neither the paid workspace nor its paywall
  // renders on a guess, in either direction.
  //
  // This deliberately no longer exits `loading` early when the cache says
  // unlocked. Doing so is what produced a book that showed as owned on this
  // page and "Not purchased" on /projects at the same time.
  const cookbookUnlockLoading = Boolean(
    cookbookMode && cookPilotUser && resolvedUnlockKey !== unlockKey,
  );
  const cookbookAccessStatus: "loading" | "unlocked" | "locked" = !cookbookMode
    ? "unlocked"
    : partnerAccess
      ? "unlocked"
      : cookbookUnlockLoading || partnerUnknown
      ? "loading"
      : projectUnlocked
        ? "unlocked"
        : "locked";
  const cookbookLocked = cookbookAccessStatus === "locked" && !downloadsEveryBook;

  // A redeemed gift Cookbook (lib/gift.ts) waiting to be spent. Asked once the
  // book is known to be locked, in the background, so the buy button can say
  // so and the press never waits on it. Signed in only: credits belong to an
  // account. Any failure reads as none, and the button buys as usual.
  const [giftCredits, setGiftCredits] = useState(0);
  useEffect(() => {
    if (!cookbookLocked || !cookPilotUser) {
      setGiftCredits(0);
      return;
    }
    let cancelled = false;
    import("@/lib/gift")
      .then(({ cookbookCredits }) => cookbookCredits())
      .then((count) => {
        if (!cancelled) setGiftCredits(count);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookbookLocked, cookPilotUser?.uid]);

  // Spending a gift credit is asked first, not done on the press (Amelia,
  // 2026-12-01): the cook may be keeping it for another book. "pay" buys this
  // one as usual and keeps the credit; "cancel" (the X) does nothing.
  const [giftCreditPrompt, setGiftCreditPrompt] = useState<{ credits: number } | null>(null);
  const giftCreditAnswer = useRef<((choice: GiftCreditChoice) => void) | null>(null);
  function askToUseGiftCredit(): Promise<GiftCreditChoice> {
    giftCreditAnswer.current?.("cancel");
    return new Promise((resolve) => {
      giftCreditAnswer.current = resolve;
      setGiftCreditPrompt({ credits: giftCredits });
    });
  }
  function answerGiftCreditPrompt(choice: GiftCreditChoice) {
    const resolve = giftCreditAnswer.current;
    giftCreditAnswer.current = null;
    setGiftCreditPrompt(null);
    resolve?.(choice);
  }

  /** Buys the cookbook entitlement, then hands control back to `onUnlocked`
      (typically re-running the export/print gate) rather than printing
      directly — the caller may still have a locked premium template to
      resolve after this purchase clears. */
  async function purchaseCookbookAndContinue(onUnlocked: (freshPurchase: boolean) => void) {
    // Sold to an account only. A signed-out purchase was meant to reach the
    // account on RevenueCat's TRANSFER at sign-in, but signing up aliases the
    // anonymous id instead and no TRANSFER fires, so the buyer signed in to a
    // book that said it was never bought.
    if (!cookPilotUser) {
      onSignInRequired();
      return;
    }
    let useGiftCredit = false;
    if (giftCredits > 0 && !isCookbookProjectUnlocked(projectId)) {
      const choice = await askToUseGiftCredit();
      if (choice === "cancel") return;
      useGiftCredit = choice === "use";
    }
    // Bought as the account's own id, linked first, never whatever the session
    // holds: until sign-in's link lands (or for good if it failed) that is
    // still the guest id, and a purchase there is the same orphaned one.
    const customerId = cookPilotUser.uid;

    setCookbookPurchaseBusy(true);
    clearToast();
    // Captured once, at the start of this specific purchase: whatever was
    // true the moment the buyer committed, not re-read mid-flow, and visible
    // to the catch block below too.
    const usingOffer = offer;
    const discountProps = usingOffer.discount ? { discount: usingOffer.discount } : {};
    // A code from a link (`?code=`), on the products it covers.
    const linkCode = prefillsDiscountCode(usingOffer.productId) ? rememberedDiscountCode() : null;
    try {
      if (isCookbookProjectUnlocked(projectId)) {
        setProjectUnlocked(true);
        onUnlocked(false);
        return;
      }
      // Pressed before (or after a failed) automatic unlock: a partner never reaches checkout.
      if (isPartner) {
        const unlocked = await partnerUnlock();
        if (!unlocked) {
          showErrorToast("We couldn't unlock this cookbook. Try again in a moment.");
          return;
        }
        markCookbookProjectUnlockedLocal(projectId);
        setProjectUnlocked(true);
        onUnlocked(false);
        return;
      }

      if (useGiftCredit) {
        // The gift pays for this book: the same server-written unlock a
        // purchase makes, no checkout. "no_credit" (spent elsewhere since)
        // falls through to buying it.
        const { applyCookbookCredit } = await import("@/lib/gift");
        const applied = await applyCookbookCredit(projectId);
        if (applied.ok) {
          setGiftCredits((count) => Math.max(0, count - 1));
          track("gift_credit_applied", {});
          markCookbookProjectUnlockedLocal(projectId);
          setProjectUnlocked(true);
          onCookbookGranted(false);
          onUnlocked(true);
          return;
        }
        setGiftCredits(0);
      }

      // Stripe.js downloads while the account is linked, not after: it doesn't
      // depend on who is buying (lib/checkoutLoad.test.ts).
      loadStripeEarly();
      await linkCustomer(customerId);
      track("purchase_started", {
        product: "cookbook",
        customerId,
        ...discountProps,
        ...(linkCode ? { discount_code: linkCode } : {}),
      });
      reportCookbookCheckoutStarted();
      const result = await purchaseRecipePrinterCookbook({
        userId: customerId,
        email: cookPilotUser.email,
        projectId,
        offer: usingOffer,
        discountCode: linkCode,
      });

      if (result.cancelled) {
        track("purchase_cancelled", {
          product: "cookbook",
          customerId,
          ...discountProps,
        });
        return;
      }

      track("purchase_completed", {
        product: "cookbook",
        customerId,
        ...discountProps,
        ...(result.discountCode ? { discount_code: result.discountCode } : {}),
      });
      // A code typed into checkout is only known now. If it's a partner's, they're credited
      // (lib/affiliate.ts; the server allows a purchase this recent). Background, never awaited.
      if (result.discountCode) void claimAffiliateIfPending(cookPilotUser.uid, result.discountCode);
      // Used, so the next cookbook doesn't open with it applied again.
      if (result.discountCode) forgetDiscountCode();
      if (result.paid) reportCookbookPurchase(result.paid);

      justBoughtUnlock.current = {
        key: `${customerId}:${projectId}`,
        landed: waitForServerCookbookUnlock(customerId, projectId, JUST_BOUGHT_UNLOCK_WAIT_MS).catch(
          () => false,
        ),
      };
      markCookbookUnlockPending(projectId);
      markCookbookProjectUnlockedLocal(projectId);
      setProjectUnlocked(true);
      // The durable record is the server's: RevenueCat fires the purchase event
      // at the webhook, which writes the unlock doc with the admin SDK. The
      // client used to write it here (with retries) because nothing else did —
      // that is exactly the hole this closed, since a write the client is
      // allowed to make is a write any signed-in user can make for free.
      //
      // The local marker set above carries access on this device in the
      // meantime, so the buyer never sees "not purchased" while the webhook
      // lands.

      onFreshPurchase();
      onCookbookGranted(usingOffer.discount !== null);
      onUnlocked(true);
    } catch (error) {
      // See the same catch in usePremiumTemplatePurchase: a charge that
      // clears upstream and then throws here left no event at all.
      track("purchase_failed", {
        product: "cookbook",
        reason: truncateReason(error),
        customerId,
        ...discountProps,
      });
      showErrorToast(friendlyPurchaseSetupError(error));
    } finally {
      setCookbookPurchaseBusy(false);
    }
  }

  return {
    // Static fallback rather than the live RevenueCat price: with the paywall
    // dialog gone there's no pre-purchase surface to load it into, and loading
    // it eagerly would configure the SDK (minting a customer record) for anyone
    // who merely opens a cookbook. Checkout states the authoritative price —
    // this is just which fallback to show beforehand, picked the same way
    // `packageForCookbook` picks which product to actually buy.
    cookbookPrice: offer.price,
    cookbookFullPrice: offer.fullPrice,
    cookbookLocked,
    cookbookAccessStatus,
    cookbookPurchaseBusy,
    /** A redeemed gift will pay for this book: the buy button says so. */
    hasGiftCredit: giftCredits > 0,
    /** Open while asking whether to spend a gift credit on this book. */
    giftCreditPrompt,
    answerGiftCreditPrompt,
    purchaseCookbookAndContinue,
    cookbookAccessReady,
    /** A partner whose count of free books has run out: they see prices again. */
    partnerAllowanceUsed,
  };
}
