"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { CheckIcon, ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";
import { SegmentedControl } from "@/components/Controls";
import { SalePrice } from "@/components/SalePrice";
import { COOKBOOK_HIGHLIGHTS } from "@/components/print/MakeCookbookDialog";
import { cookbookPriceLabel, isSaleDiscount, type CookbookDiscount } from "@/lib/cookbookProduct";
import { track } from "@/lib/analytics";
import { proCycleToOpenOn } from "@/lib/blackFriday";
import { DEFAULT_PRO_CYCLE, PRO_MONTHLY_PRICE_FALLBACK, type ProBillingCycle } from "@/lib/proProduct";
import { ADD_MORE_PRO_BENEFITS } from "@/lib/proUpgradeCopy";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { DEFAULT_STUDIO_CYCLE, STUDIO_LIVE, STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";

/** Studio's card, said in the dialog's own short words: everything in Pro
    first, then what a book gets (Amelia, 2026-12-10). */
const STUDIO_ADD_MORE_BENEFITS = [
  "Everything in Pro",
  "Custom covers and chapters",
  "Flexible cookbook layouts",
  "Unlimited cookbook downloads",
] as const;

/** Over Studio's button: their own book comes together before they pay,
    without calling it a trial (Amelia, 2026-12-10). */
const STUDIO_PREVIEW_NOTE = "Add your recipes and preview your cookbook before subscribing.";

/** Monthly Studio's promise (lib/studioProduct.ts STUDIO_MONTHLY_PROMISE),
    short enough for a card. Same promise, kept by lib/studioDoneReminder.ts. */
const STUDIO_DIALOG_REMINDER = "When you download it, we'll remind you that you can switch to Pro or cancel.";

/**
 * What "Add more" on free recipe cards opens (Amelia, 2026-12-07): a paywall
 * with two plans side by side, each with its picture, its price and its own
 * button, under the cook's goal ("What are you making?") rather than the free
 * plan's limit.
 *
 * - Recipe cards is Pro, with its own Annual / Monthly switch (Amelia,
 *   2026-12-07), so the plan is chosen here once: Get Pro goes straight to
 *   checkout for it (or sign-in first), never to a second plan screen.
 * - A cookbook makes a book from these cards (`makeCookbookFromCards`, the
 *   same path as the cards' ⋯ "Make a cookbook"), carrying the recipes
 *   already on them, so nothing just made is lost. Building and previewing
 *   is free; the price is paid to print.
 */
export function AddMoreChoiceDialog({
  open,
  onClose,
  onPro,
  proBusy = false,
  onCookbook,
  onChangeRecipe,
  cookbookPrice,
  cookbookFullPrice,
  cookbookDiscount,
  partner = false,
}: {
  open: boolean;
  onClose: () => void;
  /** Checkout (or sign-in, then checkout) for the plan chosen here. */
  onPro: (cycle: ProBillingCycle) => void;
  /** Pro checkout is open: Get Pro shows it, nothing else can be pressed. */
  proBusy?: boolean;
  /** Starts a cookbook with these cards' recipes. Rejects if it couldn't. */
  onCookbook: () => Promise<void>;
  /** The free way on (`ProFreeWay` "swap"): Change recipe, so the cards
      hold a different recipe instead of a second one. */
  onChangeRecipe?: () => void;
  cookbookPrice: string;
  /** The regular price, when `cookbookPrice` is discounted. */
  cookbookFullPrice?: string;
  cookbookDiscount?: CookbookDiscount | null;
  /** A partner's books are free. */
  partner?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cycle, setCycle] = useState<ProBillingCycle>(proCycleToOpenOn);
  const [studioCycle, setStudioCycle] = useState<ProBillingCycle>(DEFAULT_STUDIO_CYCLE);
  const { label: local, annualPerMonth, annualTotal, studioAnnualPerMonth, studioAnnualTotal } = useVisitorPrices();
  const monthly = local(PRO_MONTHLY_PRICE_FALLBACK).replace(/\s*\/\s*mo\.?$/i, "");
  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    // This is the paywall now: Get Pro skips the Pro dialog, which counted it.
    track("paywall_viewed", { trigger: "add_more_recipes" });
  }, [open]);

  if (!open) return null;
  const locked = busy || proBusy;
  const discounted = Boolean(cookbookFullPrice && cookbookFullPrice !== cookbookPrice);
  const discount = discounted ? (cookbookDiscount ?? null) : null;
  // Once Studio is live the two plans are Pro and Studio, priced on one
  // Annual / Monthly switch above both (Amelia, 2026-12-10). A partner's
  // books are free, so they keep the cookbook card and Pro's own switch.
  const studioPlans = STUDIO_LIVE && !partner;
  const cycleSwitch = cycleSwitchFor(cycle, (next) => {
    setCycle(next);
    track("pro_plan_selected", { cycle: next });
  });
  // Studio's own period, monthly first: the plans' billing choices are
  // independent (Amelia, 2026-12-10).
  const studioSwitch = cycleSwitchFor(
    studioCycle,
    (next) => {
      setStudioCycle(next);
      track("pro_plan_selected", { cycle: next, plan: "studio" });
    },
    "Studio billing plan",
  );
  function cycleSwitchFor(value: ProBillingCycle, onChange: (next: ProBillingCycle) => void, label = "Billing plan") {
    return (
    <SegmentedControl
      label={label}
      className="segmented-control--compact"
      value={value}
      onChange={onChange}
      options={
        DEFAULT_PRO_CYCLE === "annual"
          ? [
              { id: "annual", label: "Annual" },
              { id: "monthly", label: "Monthly" },
            ]
          : [
              { id: "monthly", label: "Monthly" },
              { id: "annual", label: "Annual" },
            ]
      }
    />
    );
  }

  return (
    <Dialog
      onClose={locked ? () => {} : onClose}
      closeDisabled={locked}
      labelledBy="add-more-choice-title"
      className="fixed inset-0 z-[var(--z-dialog)] flex items-end sm:items-center justify-center dialog-scrim p-0 sm:px-cp-4 sm:py-cp-6"
      panelClassName="panel panel--modal mobile-sheet-panel w-full sm:max-w-[760px] max-h-[92dvh] overflow-y-auto rounded-t-2xl rounded-b-none sm:rounded-2xl border-0 sm:border p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-cp-6 flex flex-col gap-cp-5 relative"
      portal
    >
      <button
        type="button"
        className="icon-close-btn absolute right-3 top-3 z-10"
        aria-label="Close"
        disabled={locked}
        onClick={onClose}
      >
        <XIcon size={ICON_SIZE.md} />
      </button>

      {/* Their goal first, not the free plan's limit (Amelia, 2026-12-07). */}
      <div className="pr-10 sm:text-center sm:pr-0">
        <h2 id="add-more-choice-title" className="text-cp-offer-title font-extrabold leading-tight tracking-tight">
          Add more recipes
        </h2>
        <p className="mt-cp-1 text-cp-body text-ink-soft">What are you making?</p>
      </div>

      <div className="add-more-plans">
        <section className="add-more-plan" aria-labelledby="add-more-plan-cards">
          <span className="add-more-plan__art">
            <Image src="/images/themes-grid-flat.jpg" alt="" fill sizes="(min-width: 640px) 340px, 100vw" className="object-cover" />
          </span>
          <div className="add-more-plan__body">
            {studioPlans ? (
              <div className="add-more-plan__head">
                <div className="flex flex-wrap items-center justify-between gap-cp-2">
                  <h3 id="add-more-plan-cards" className="add-more-plan__title">
                    Pro
                  </h3>
                  {cycleSwitch}
                </div>
                <p className="add-more-plan__tagline">For everyday recipe printing</p>
              </div>
            ) : (
            <div className="flex flex-wrap items-center justify-between gap-cp-2">
              <h3 id="add-more-plan-cards" className="add-more-plan__name">
                Recipe cards <span className="add-more-plan__tag">Pro</span>
              </h3>
              {cycleSwitch}
            </div>
            )}
            <p className="add-more-plan__amount">
              {cycle === "annual" ? annualPerMonth : monthly} <span className="add-more-plan__per">/ month</span>
            </p>
            <p className="add-more-plan__note">
              {cycle === "annual" ? `Billed yearly at ${annualTotal}` : studioPlans ? "Billed monthly" : "Cancel any time from Settings."}
            </p>
            {studioPlans && <hr className="add-more-plan__rule" />}
            <ul className="add-more-plan__list">
              {ADD_MORE_PRO_BENEFITS.map((line) => (
                <li key={line}>
                  <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
                  {line}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="btn btn-primary w-full mt-auto"
              disabled={locked}
              aria-busy={proBusy || undefined}
              onClick={() => {
                track("pro_continue_clicked", { cycle });
                onPro(cycle);
              }}
            >
              {proBusy && <SpinnerIcon size={ICON_SIZE.sm} />}
              Get Pro
            </button>
          </div>
        </section>

        <section className="add-more-plan" aria-labelledby="add-more-plan-book">
          <span className="add-more-plan__art">
            <Image src="/images/cookbook-onboarding-hero.jpg" alt="" fill sizes="(min-width: 640px) 340px, 100vw" className="object-cover" />
          </span>
          <div className="add-more-plan__body">
            {studioPlans ? (
              <>
                {/* The same price hierarchy as Pro (Amelia, 2026-12-10): the
                    plan, what it's for, its price. Free to make and preview
                    is said over the button, where the choice is made. */}
                <div className="add-more-plan__head">
                  <div className="flex flex-wrap items-center justify-between gap-cp-2">
                    <h3 id="add-more-plan-book" className="add-more-plan__title">
                      Studio
                    </h3>
                    {studioSwitch}
                  </div>
                  <p className="add-more-plan__tagline">For creating your own cookbooks</p>
                </div>
                <p className="add-more-plan__amount">
                  {studioCycle === "annual" ? studioAnnualPerMonth : local(STUDIO_PRICE_FALLBACKS.monthly)}{" "}
                  <span className="add-more-plan__per">/ month</span>
                </p>
                <p className="add-more-plan__note">
                  {studioCycle === "annual" ? `Billed yearly at ${studioAnnualTotal}` : "Billed monthly"}
                </p>
                <hr className="add-more-plan__rule" />
              </>
            ) : (
            <h3 id="add-more-plan-book" className="add-more-plan__name">
              A cookbook
            </h3>
            )}
            {studioPlans ? null : partner ? (
              <>
                <p className="add-more-plan__amount">
                  Free <span className="add-more-plan__per">for you</span>
                </p>
                <p className="add-more-plan__note">Download and print it as often as you like.</p>
              </>
            ) : (
              <>
                {cookbookPrice && (
                <p className="add-more-plan__amount">
                  <SalePrice
                    price={local(cookbookPrice)}
                    was={discounted && isSaleDiscount(discount) && cookbookFullPrice ? local(cookbookFullPrice) : null}
                    wasClassName="add-more-plan__was"
                  />{" "}
                  <span className="add-more-plan__per">{cookbookPriceLabel(discount, { withPro: true })}</span>
                </p>
                )}
                <p className="add-more-plan__note">Free to build and preview. Pay when you&apos;re ready to print.</p>
              </>
            )}
            <ul className="add-more-plan__list">
              {(studioPlans ? STUDIO_ADD_MORE_BENEFITS : COOKBOOK_HIGHLIGHTS).map((line) => (
                <li key={line}>
                  <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
                  {line}
                </li>
              ))}
            </ul>
            {studioPlans && (
              <p className="add-more-plan__preview mt-auto">
                {STUDIO_PREVIEW_NOTE}
                {studioCycle === "monthly" && <> {STUDIO_DIALOG_REMINDER}</>}
              </p>
            )}
            <button
              type="button"
              className={`btn btn-primary w-full ${studioPlans ? "" : "mt-auto"}`}
              disabled={locked}
              aria-busy={busy || undefined}
              onClick={async () => {
                setBusy(true);
                setError(null);
                try {
                  await onCookbook();
                } catch {
                  setError("We couldn't start your cookbook. Please try again.");
                  setBusy(false);
                }
              }}
            >
              {busy && <SpinnerIcon size={ICON_SIZE.sm} />}
              {studioPlans ? "Start a cookbook for free" : "Start a cookbook"}
            </button>
            {error && (
              <p className="field-error" role="alert">
                {error}
              </p>
            )}
          </div>
        </section>
      </div>

      {/* The free way on, as an action (Amelia, 2026-12-10): someone who only
          wanted a different recipe shouldn't have to find Change recipe on
          the card after closing this. */}
      {onChangeRecipe && (
        <p className="text-center text-cp-body text-ink-soft">
          Want to print a different recipe?{" "}
          <button
            type="button"
            data-free-way="swap"
            className="inline border-0 bg-transparent p-0 text-cp-body font-bold text-ink underline underline-offset-2"
            disabled={locked}
            onClick={onChangeRecipe}
          >
            Change recipe for free
          </button>
        </p>
      )}
    </Dialog>
  );
}
