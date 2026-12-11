"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { CheckIcon, ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";
import { SegmentedControl } from "@/components/Controls";
import { SalePrice } from "@/components/SalePrice";
import { PlanPicker, PlanSwap } from "@/components/PlanPicker";
import { ProDialogArt } from "@/components/ProDialogArt";
import { COOKBOOK_HIGHLIGHTS } from "@/components/print/MakeCookbookDialog";
import { cookbookPriceLabel, isSaleDiscount, type CookbookDiscount } from "@/lib/cookbookProduct";
import { track } from "@/lib/analytics";
import { proCycleToOpenOn } from "@/lib/blackFriday";
import { DEFAULT_PRO_CYCLE, PRO_MONTHLY_PRICE_FALLBACK, type ProBillingCycle } from "@/lib/proProduct";
import { PRO_BENEFITS, PRO_DIALOG_BENEFITS, type ProDialogImage } from "@/lib/proUpgradeCopy";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { STUDIO_LIVE, STUDIO_PRICE_FALLBACKS } from "@/lib/studioProduct";
import { PLAN_TAGLINE, STUDIO_ADDS, STUDIO_BENEFITS, STUDIO_CARD_REMINDER } from "@/lib/studioUpgradeCopy";
import type { PaidPlan } from "@/lib/upgradeOffer";

/** Over Studio's button: their own book comes together before they pay,
    without calling it a trial (Amelia, 2026-12-10). */
const STUDIO_PREVIEW_NOTE = "Add your recipes and preview your cookbook before subscribing.";

function BenefitList({ lines }: { lines: readonly string[] }) {
  return (
    <ul className="flex flex-col gap-cp-2">
      {lines.map((line) => (
        <li key={line} className="flex items-start gap-cp-2 text-cp-small text-ink">
          <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
          {line}
        </li>
      ))}
    </ul>
  );
}

/** Each plan's picture on the right, the one picked showing. */
const PLAN_ART: Record<PaidPlan, ProDialogImage> = {
  pro: { src: "/images/themes-grid-flat.jpg", alt: "Recipe cards in RecipePrinter's themes", width: 2400, height: 1520 },
  studio: { src: "/images/cookbook-onboarding-hero.jpg", alt: "A cookbook made with RecipePrinter", width: 1536, height: 1024 },
};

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
  const [plan, setPlan] = useState<PaidPlan>("pro");
  const { label: local, annualPerMonth, annualTotal, studioAnnualPerMonth, studioAnnualTotal } = useVisitorPrices();
  const monthly = local(PRO_MONTHLY_PRICE_FALLBACK).replace(/\s*\/\s*mo\.?$/i, "");
  useEffect(() => {
    if (!open) return;
    setBusy(false);
    setError(null);
    setPlan("pro");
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
              { id: "annual", label: "Yearly" },
              { id: "monthly", label: "Monthly" },
            ]
          : [
              { id: "monthly", label: "Monthly" },
              { id: "annual", label: "Yearly" },
            ]
      }
    />
    );
  }

  async function startCookbook() {
    setBusy(true);
    setError(null);
    try {
      await onCookbook();
    } catch {
      setError("We couldn't start your cookbook. Please try again.");
      setBusy(false);
    }
  }

  // With Studio live, the same plan picker as the upgrade dialog (Amelia,
  // 2026-12-10): one Yearly / Monthly switch over both plans, a row each,
  // the picked plan's list, one button, the reassurance under it, then the
  // free way. Studio's button still starts the book free: it's paid for
  // once it's made, as before.
  if (studioPlans) {
    const studio = plan === "studio";
    return (
      <Dialog
        onClose={locked ? () => {} : onClose}
        closeDisabled={locked}
        labelledBy="add-more-choice-title"
        className="fixed inset-0 z-[var(--z-dialog)] flex items-end sm:items-center justify-center dialog-scrim p-0 sm:px-cp-4 sm:py-cp-6"
        panelClassName="panel panel--modal mobile-sheet-panel w-full sm:max-w-[820px] max-h-[92dvh] sm:max-h-[calc(100dvh-48px)] sm:h-auto rounded-t-2xl rounded-b-none sm:rounded-2xl border-0 sm:border p-0 flex flex-col sm:flex-row relative overflow-y-auto sm:overflow-hidden"
        portal
      >
        <div className="flex min-w-0 flex-1 flex-col gap-cp-5 p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:overflow-y-auto sm:p-cp-7 sm:[&>:nth-child(2)]:mt-auto sm:[&>:last-child]:mb-auto">
          <button
            type="button"
            className="icon-close-btn absolute right-3 top-3 z-10"
            aria-label="Close"
            disabled={locked}
            onClick={onClose}
          >
            <XIcon size={ICON_SIZE.md} />
          </button>
          {/* Room for the close button on a phone only: on a computer it's over the picture. */}
          <div className="pr-10 sm:pr-0">
            <h2 id="add-more-choice-title" className="text-cp-offer-title font-extrabold leading-tight tracking-tight">
              Add more recipes
            </h2>
            <p className="mt-cp-1 text-cp-body text-ink-soft">What are you making?</p>
          </div>
          <PlanPicker
            plans={["pro", "studio"]}
            selected={plan}
            onSelect={(next) => {
              if (next === plan) return;
              setPlan(next);
              track("upgrade_plan_switched", { plan: next, layout: "choice" });
            }}
            cycle={cycle}
            onCycle={(next) => {
              setCycle(next);
              track("pro_plan_selected", { cycle: next, plan });
            }}
            disabled={locked}
            priceFor={(row) =>
              row === "studio"
                ? {
                    amount: cycle === "annual" ? studioAnnualPerMonth : local(STUDIO_PRICE_FALLBACKS.monthly),
                    note: cycle === "annual" ? `Billed yearly at ${studioAnnualTotal}` : "Billed monthly",
                  }
                : {
                    amount: cycle === "annual" ? annualPerMonth : monthly,
                    note: cycle === "annual" ? `Billed yearly at ${annualTotal}` : "Billed monthly",
                  }
            }
          />
          <PlanSwap
            selected={plan}
            parts={{
              pro: <BenefitList lines={PRO_DIALOG_BENEFITS} />,
              studio: <BenefitList lines={STUDIO_ADDS} />,
            }}
          />
          <div className="flex flex-col gap-cp-2">
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={locked}
            aria-busy={(studio ? busy : proBusy) || undefined}
            onClick={() => {
              if (studio) {
                void startCookbook();
                return;
              }
              track("pro_continue_clicked", { cycle });
              onPro(cycle);
            }}
          >
            {(studio ? busy : proBusy) && <SpinnerIcon size={ICON_SIZE.sm} />}
            {studio ? "Start a cookbook for free" : "Get Pro"}
          </button>
          {error && (
            <p className="field-error" role="alert">
              {error}
            </p>
          )}
          {onChangeRecipe && (
            <button
              type="button"
              data-free-way="swap"
              className="btn btn-ghost btn-compact w-full"
              disabled={locked}
              onClick={onChangeRecipe}
            >
              Change recipe for free
            </button>
          )}
          </div>
          <div className="plan-fine-print">
            <PlanSwap
              selected={plan === "studio" ? `studio-${cycle}` : "pro"}
              parts={{
                pro: <p className="text-center text-cp-label text-ink-soft">Cancel any time from Settings.</p>,
                "studio-annual": <p className="text-center text-cp-label text-ink-soft">{STUDIO_PREVIEW_NOTE}</p>,
                "studio-monthly": (
                  <p className="text-center text-cp-label text-ink-soft">
                    {STUDIO_PREVIEW_NOTE} {STUDIO_CARD_REMINDER}
                  </p>
                ),
              }}
            />
          </div>
        </div>
        <ProDialogArt key={plan} images={[PLAN_ART[plan]]} className="hidden sm:block sm:w-[44%] sm:shrink-0" />
      </Dialog>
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

      {/* One Annual / Monthly switch for both plans (Amelia, 2026-12-10). */}
      {studioPlans && <div className="flex justify-center">{cycleSwitch}</div>}

      <div className="add-more-plans">
        <section className="add-more-plan" aria-labelledby="add-more-plan-cards">
          <span className="add-more-plan__art">
            <Image src="/images/themes-grid-flat.jpg" alt="" fill sizes="(min-width: 640px) 340px, 100vw" className="object-cover" />
          </span>
          <div className="add-more-plan__body">
            {studioPlans ? (
              <div className="add-more-plan__head">
                <h3 id="add-more-plan-cards" className="add-more-plan__title">
                  Pro
                </h3>
                <p className="add-more-plan__tagline">{PLAN_TAGLINE.pro}</p>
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
              {PRO_BENEFITS.map((line) => (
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
                  <h3 id="add-more-plan-book" className="add-more-plan__title">
                    Studio
                  </h3>
                  <p className="add-more-plan__tagline">{PLAN_TAGLINE.studio}</p>
                </div>
                <p className="add-more-plan__amount">
                  {cycle === "annual" ? studioAnnualPerMonth : local(STUDIO_PRICE_FALLBACKS.monthly)}{" "}
                  <span className="add-more-plan__per">/ month</span>
                </p>
                <p className="add-more-plan__note">
                  {cycle === "annual" ? `Billed yearly at ${studioAnnualTotal}` : "Billed monthly"}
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
              {(studioPlans ? STUDIO_BENEFITS : COOKBOOK_HIGHLIGHTS).map((line) => (
                <li key={line}>
                  <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
                  {line}
                </li>
              ))}
            </ul>
            {studioPlans && (
              <p className="add-more-plan__preview mt-auto">
                {STUDIO_PREVIEW_NOTE}
                {cycle === "monthly" && <> {STUDIO_CARD_REMINDER}</>}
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
