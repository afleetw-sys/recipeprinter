"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { User } from "firebase/auth";
import { Dialog } from "@/components/Dialog";
import { CookPilotLoginDialog } from "@/components/CookPilotAuth";
import { CheckIcon, ICON_SIZE, XIcon } from "@/components/icons";
import { track, type ProDeclineReason } from "@/lib/analytics";
import {
  loadProDeclineAskedOnAccount,
  markProDeclineAsked,
  markProPaywallSeen,
  proDeclineAskedOnDevice,
  proPaywallSeenBefore,
} from "@/lib/proDeclineAsked";
import { GENERIC_COPY, forBothPlans, type ProDialogImage, type ProFreeWay, type RecipeStackPicture } from "@/lib/proUpgradeCopy";
import { PRO_BENEFITS_SHORT, STUDIO_ADDS, STUDIO_BENEFITS, STUDIO_PRO_PART } from "@/lib/planBenefits";
import { ProDialogArt } from "@/components/ProDialogArt";
import dynamic from "next/dynamic";
import { retryChunkLoad } from "@/lib/retryChunkLoad";
import {
  DEFAULT_PRO_CYCLE,
  PRO_PRICE_FALLBACKS,
  type ProBillingCycle,
} from "@/lib/proProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { DEFAULT_STUDIO_CYCLE, STUDIO_LIVE, STUDIO_MONTHLY_PROMISE } from "@/lib/studioProduct";
import { BOOK_OR_STUDIO_CARDS, GENERAL_UPGRADE_COPY, PLAN_CANCEL_NOTE, billingNote, STUDIO_ADDS_HEADING, STUDIO_PICTURE, STUDIO_MONTHLY_DIALOG_NOTE } from "@/lib/studioUpgradeCopy";
import { plansOnOffer, type PaidPlan, type UpgradeOffer } from "@/lib/upgradeOffer";
import { PlanChoiceCards } from "@/components/PlanChoiceCards";
import { PlanCard, PlanCardList } from "@/components/PlanCard";
import { BillingToggle, PLAN_NAME, PlanPicker, PlanSwap } from "@/components/PlanPicker";
import {
  BLACK_FRIDAY_PRO_MONTHLY_MONTHS,
  BLACK_FRIDAY_PRO_MONTHLY_PRICE,
  isBlackFridayLive,
  proCycleToOpenOn,
} from "@/lib/blackFriday";

const PRO_CYCLE_LABEL: Record<ProBillingCycle, string> = {
  annual: "Yearly",
  monthly: "Monthly",
};

// Display order of the plan tiles: the default plan first, the other under it
// (Amelia, 2026-11-16). The order stays put when the cook picks the other one.
/** Each plan in a few words, on its row: Studio as Pro plus cookbooks, so
    the plans read as building on one another (Amelia, 2026-12-10). */

/** A free way's link text as a button: "Or switch to Full page" → "Switch to Full page". */
function freeWayAction(label: string): string {
  const bare = label.replace(/^Or\s+/i, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

// The same order on both plans, the default period first (Amelia,
// 2026-12-10: Monthly is the default everywhere).
const PRO_PLAN_CYCLES: ProBillingCycle[] =
  DEFAULT_PRO_CYCLE === "annual" ? ["annual", "monthly"] : ["monthly", "annual"];
const STUDIO_PLAN_CYCLES: ProBillingCycle[] = PRO_PLAN_CYCLES;

/** The one-tap answers to "Not upgrading today?", in display order. */
const DECLINE_REASONS: { reason: ProDeclineReason; label: string }[] = [
  { reason: "too_expensive", label: "Too expensive" },
  { reason: "no_more_subscriptions", label: "I don't want another subscription" },
  { reason: "free_is_enough", label: "Free does what I need" },
  { reason: "not_used_enough", label: "I don't use it often enough" },
];

/**
 * The one Pro upsell screen in the app — one dialog, start to finish.
 *
 * Flow: choose a plan → sign in if needed → checkout. Picking a plan while
 * signed out replaces this dialog with the ordinary sign-in dialog
 * (`CookPilotLoginDialog`, worded for Pro), and succeeding there starts
 * checkout for the plan already chosen, with no second "confirm your plan"
 * step. A signed-in cook goes straight from plan choice to checkout.
 *
 * Closing from the plan step, before Continue was ever pressed, turns the
 * dialog into one question: why not upgrade today. A tap on an answer records it
 * and closes; closing again closes for real. It never follows the sign-in
 * step (that is sign-in friction, not a no to the price), it is never asked on
 * the first opening of this dialog on a browser, and it is asked once per
 * person ever (lib/proDeclineAsked.ts).
 */
/** The cook's own recipes as the picture: only Add more and a print of
    several recipes draw it, so it loads when one of them opens rather than
    with every page that can open this dialog (/print's bundle budget). */
const RecipeStackArt = dynamic(
  () => retryChunkLoad(() => import("@/components/RecipeStackArt")).then((mod) => mod.RecipeStackArt),
  { ssr: false },
);

export function ProUpgradeDialog({
  onClose,
  onChoose,
  onSignInRequired,
  busy,
  cookPilotUser,
  // The same words as `proUpgradeCopy`'s generic title, so the dialog reads
  // alike whether or not the caller passes copy of its own.
  title = GENERIC_COPY.title,
  body,
  highlights = GENERIC_COPY.highlights,
  ctaLabel = "Get Pro and continue",
  images = GENERIC_COPY.images,
  listHeading = GENERIC_COPY.listHeading,
  variant = "upgrade",
  onMakeCookbook,
  freeWay,
  onFreeWay,
  bodyRestatesOffer = false,
  signInFor,
  plan = "pro",
  offer = { plans: [plan], start: plan, layout: "single" },
  general = false,
  signInPlan,
  initialCycle,
  onSwitchPlan,
  atDownload = false,
  bookOnce,
  stack,
}: {
  onClose: () => void;
  /** Starts checkout for `cycle` — called immediately for a signed-in cook,
      or right after sign-in succeeds for one who wasn't. Either way this is
      the only place checkout ever starts, so a plan is chosen at most once. */
  onChoose: (cycle: ProBillingCycle, plan: PaidPlan) => void;
  /** Fired the moment a signed-out cook picks a plan, before this dialog
      swaps to its sign-in step — lets the caller remember the choice
      somewhere that survives a phone's sign-in redirect (which reloads the
      page before `onChoose` could ever fire from here). */
  onSignInRequired?: (cycle: ProBillingCycle, plan: PaidPlan) => void;
  busy: boolean;
  cookPilotUser: User | null;
  title?: string;
  /** Shown under the title when the trigger has something to explain. */
  body?: string;
  /** Every benefit to list, led by what opened this (`proUpgradeCopy`). */
  highlights?: string[];
  ctaLabel?: string;
  /** The product picture beside the pitch (`proUpgradeCopy`); with several, arrows step through them. */
  images?: ProDialogImage[];
  /** Over the benefit list (`proUpgradeCopy`). */
  listHeading?: string;
  /** "gift": what a gifted year of Pro includes, for someone choosing a gift
      on /gift (Amelia, 2026-12-01). Information only: the benefits and a close
      button. No pictures, no plan choice, no buy button, no "why not?" on
      close, and not counted as a paywall view. `onChoose` is never called. */
  variant?: "upgrade" | "gift";
  /** The cookbook, for someone who came here on the way to one. Cookbooks are
      their own purchase and need no Pro, but people building a book kept
      meeting this dialog first ("Room for more recipes", the header's
      Upgrade) and buying Pro, then paying for the book as well (Amelia,
      2026-12-03). One line under the fine print, not another section: the
      dialog says enough already. Closes this dialog, then runs. */
  onMakeCookbook?: () => void;
  /** The way to carry on without Pro (`proUpgradeCopy`): small text at the
      end of the body. Shown only with `onFreeWay`. */
  freeWay?: ProFreeWay;
  /** Takes that way and closes the dialog, with no "why not?" question. */
  onFreeWay?: (way: ProFreeWay) => void;
  /** The body only restates the offer: left out beside the plans. */
  bodyRestatesOffer?: boolean;
  /** A plan already chosen elsewhere (the Add more paywall's toggle) by a
      cook who isn't signed in: open on the sign-in step for it, and start
      checkout for it once signed in. */
  signInFor?: ProBillingCycle;
  /** The one plan this sells, when no `offer` is given. */
  plan?: PaidPlan;
  /** Which plans this sells and how they're laid out (lib/upgradeOffer.ts).
      The copy props are the words for `offer.start`; Studio chosen from a
      Pro opening keeps the title and picture and lists what Studio adds. */
  offer?: UpgradeOffer;
  /** No one feature opened it (the header's Upgrade, Settings): the title
      names both plans and the picture follows the plan selected. */
  general?: boolean;
  /** The plan `signInFor` was chosen on. */
  signInPlan?: PaidPlan;
  /** The period to open on, when the door already chose one (/pricing's
      switch). */
  initialCycle?: ProBillingCycle;
  /** A paying Pro member offered Studio: their plan is changed in the
      customer portal, opened from this click (lib/planPortal.ts), never a
      second checkout (decision D16). The plan cards then only show prices. */
  onSwitchPlan?: () => void;
  /** Opened at a cookbook's download (`ProUpgradeCopy.atDownload`). */
  atDownload?: boolean;
  /** A book started before Studio (`ProUpgradeCopy.bookOnce`): two cards,
      this book once at `price` (bought through `onFreeWay(freeWay)`) and
      Studio monthly. */
  bookOnce?: { price: string };
  /** The cook's own recipes as the picture (`ProUpgradeCopy.stack`), in
      place of `images`: on a computer where they'd be, and as a compact row
      under the title on a phone, which has no picture otherwise. */
  stack?: RecipeStackPicture;
}) {
  const gift = variant === "gift";
  // The plan selected: what the plan cards price and the button buys.
  const [selectedPlan, setSelectedPlan] = useState<PaidPlan>(() =>
    signInPlan && offer.plans.includes(signInPlan) ? signInPlan : offer.start,
  );
  const studio = selectedPlan === "studio";
  const planCycles = studio ? STUDIO_PLAN_CYCLES : PRO_PLAN_CYCLES;
  const [step, setStep] = useState<"plan" | "signin" | "decline">(() =>
    signInFor && !cookPilotUser ? "signin" : "plan",
  );
  // "Other" on the decline question: opens a box for the cook's own reason.
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState("");
  // One billing period for both plans, set by one switch above them
  // (Amelia, 2026-12-10). It opens on the default of the plan the dialog
  // opens on: yearly for Pro (monthly during a sale, the deal "Claim offer"
  // points at), monthly for Studio. Picking the other plan keeps it.
  const [cycles, setCycles] = useState<Record<PaidPlan, ProBillingCycle>>(() => {
    const opening = signInPlan && offer.plans.includes(signInPlan) ? signInPlan : offer.start;
    const cycle = signInFor ?? initialCycle ?? (opening === "studio" ? DEFAULT_STUDIO_CYCLE : proCycleToOpenOn());
    return { pro: cycle, studio: cycle };
  });
  const selectedCycle = cycles[selectedPlan];
  // The sale was Pro's; Studio is never on it.
  const [proSaleLive] = useState(() => offer.plans.includes("pro") && isBlackFridayLive());
  const saleLive = proSaleLive && !studio;
  // The words for the plan selected. The caller's are for one plan: the
  // feature's Pro words in a choice (whichever plan it opens on), else the
  // plan it opens on. Studio chosen over Pro words keeps the feature's
  // title and picture (a general door follows the plan) and lists what
  // Studio adds to Pro.
  const copyPlan: PaidPlan = offer.layout === "choice" ? "pro" : offer.start;
  const fromStart = selectedPlan === copyPlan;
  const view = fromStart
    ? { highlights, listHeading, images, ctaLabel }
    : selectedPlan === "pro"
      ? // Pro chosen from a Studio opening (a general door in a book).
        {
          highlights: GENERIC_COPY.highlights,
          listHeading: GENERIC_COPY.listHeading,
          images: general ? GENERIC_COPY.images : images,
          ctaLabel: GENERIC_COPY.ctaLabel,
        }
      : {
        highlights: STUDIO_ADDS,
        listHeading: STUDIO_ADDS_HEADING,
        images: general ? [STUDIO_PICTURE] : images,
        // The feature's own button, for Studio: "Get Pro and print" becomes
        // "Get Studio and print".
        ctaLabel: /\bPro\b/.test(ctaLabel) ? ctaLabel.replace(/\bPro\b/, "Studio") : "Get Studio",
      };
  // Their recipes stay the picture wherever the opening's picture would
  // (Studio chosen over Pro words keeps it); a general door's follows the plan.
  const viewStack = fromStart || !general ? stack : undefined;
  // One heading whichever plan is picked (Amelia, 2026-12-10): a general
  // door's names both plans; a feature's says what it's for, for both.
  const bothPlans = offer.plans.length > 1;
  const shownTitle = general && bothPlans ? GENERAL_UPGRADE_COPY.title : bothPlans ? forBothPlans(title) : title;
  const shownBody = general && bothPlans ? GENERAL_UPGRADE_COPY.body : bothPlans ? forBothPlans(body) : body;
  function switchPlan(next: PaidPlan) {
    if (next === selectedPlan) return;
    setSelectedPlan(next);
    track("upgrade_plan_switched", { plan: next, layout: offer.layout });
  }
  const saleTitle = saleLive && title === GENERIC_COPY.title;
  const [pendingCycle, setPendingCycle] = useState<ProBillingCycle | null>(signInFor ?? null);
  const [pendingPlan, setPendingPlan] = useState<PaidPlan>(selectedPlan);
  const uid = cookPilotUser?.uid ?? null;
  // Whether this account has been asked on any device. Null until read, and
  // the question waits for the answer: closing before it arrives just closes.
  const [askedOnAccount, setAskedOnAccount] = useState<{ uid: string | null; asked: boolean } | null>(null);
  // Read before this opening is recorded, so the first ever opening stays quiet.
  const [seenBefore] = useState(proPaywallSeenBefore);

  useEffect(() => {
    if (!gift) markProPaywallSeen();
  }, [gift]);

  useEffect(() => {
    if (!uid) {
      setAskedOnAccount({ uid: null, asked: false });
      return;
    }
    let alive = true;
    loadProDeclineAskedOnAccount(uid)
      .then((asked) => {
        if (!alive) return;
        setAskedOnAccount({ uid, asked });
        // Asked here while signed out, now signed in: carry it to the account
        // so their other devices know.
        if (!asked && proDeclineAskedOnDevice()) void markProDeclineAsked(uid);
      })
      .catch(() => {
        if (alive) setAskedOnAccount({ uid, asked: true });
      });
    return () => {
      alive = false;
    };
  }, [uid]);

  function selectCycle(cycle: ProBillingCycle) {
    if (cycle === selectedCycle) return;
    setCycles({ pro: cycle, studio: cycle });
    track("pro_plan_selected", { cycle, plan: selectedPlan });
  }

  function handleContinue(cycle: ProBillingCycle, chosen: PaidPlan = selectedPlan) {
    track("pro_continue_clicked", { cycle, plan: chosen, led: offer.start });
    setSelectedPlan(chosen);
    setPendingCycle(cycle);
    setPendingPlan(chosen);
    if (cookPilotUser) {
      onChoose(cycle, chosen);
      return;
    }
    track("auth_started_from_upgrade", { trigger: title });
    onSignInRequired?.(cycle, chosen);
    setStep("signin");
  }

  function handleClose() {
    if (gift) {
      onClose();
      return;
    }
    const mayAsk =
      seenBefore &&
      askedOnAccount !== null &&
      askedOnAccount.uid === uid &&
      !askedOnAccount.asked &&
      !proDeclineAskedOnDevice();
    if (step === "plan" && !pendingCycle && !busy && mayAsk) {
      void markProDeclineAsked(uid);
      track("pro_decline_asked", {});
      setStep("decline");
      return;
    }
    onClose();
  }

  function answerDecline(reason: ProDeclineReason, detail?: string) {
    track("pro_decline_answered", detail ? { reason, detail } : { reason });
    onClose();
  }

  const closeDisabled = busy;
  const visitorPrices = useVisitorPrices();
  const price = visitorPrices.label;
  const annualPerMonth = studio ? visitorPrices.studioAnnualPerMonth : visitorPrices.annualPerMonth;
  const annualTotal = studio ? visitorPrices.studioAnnualTotal : visitorPrices.annualTotal;
  // Annual reads as a monthly figure, so the two plans compare like for like,
  // and always says what it charges once a year right beside it.
  const billedYearly = `Billed yearly at ${annualTotal}`;
  // The plan cards add their own " / month", so the monthly price drops its "/mo".
  const monthlyAmount = studio
    ? visitorPrices.studioMonthly
    : price(PRO_PRICE_FALLBACKS.monthly).replace(/\s*\/\s*mo\.?$/i, "");
  // During the sale Monthly is $2.49 for its first 3 months (lib/blackFriday.ts).
  const saleMonthlyAmount = price(BLACK_FRIDAY_PRO_MONTHLY_PRICE);
  /** A plan's price at its own period, as a monthly figure, and what it bills. */
  function planPrice(plan: PaidPlan) {
    const cycle = cycles[plan];
    const onSale = plan === "pro" && proSaleLive && cycle === "monthly";
    const amount =
      plan === "studio"
        ? cycle === "annual"
          ? visitorPrices.studioAnnualPerMonth
          : visitorPrices.studioMonthly
        : cycle === "annual"
          ? visitorPrices.annualPerMonth
          : onSale
            ? saleMonthlyAmount
            : price(PRO_PRICE_FALLBACKS.monthly).replace(/\s*\/\s*mo\.?$/i, "");
    const yearly = plan === "studio" ? visitorPrices.studioAnnualTotal : visitorPrices.annualTotal;
    return { amount, note: billingNote(cycle, yearly), onSale };
  }
  // With Studio live, the plan is the choice and the period a small switch
  // beside it (Amelia, 2026-12-10, after Canva's): every plan offered is a
  // row with its price. Before then, the dialog is as it was.
  const planRows = !gift && STUDIO_LIVE;
  // Studio sold alone (a cookbook tool): its cookbook lines lead, Pro's part
  // follows as one compact line (Amelia, 2026-12-11).
  const studioOnly = planRows && offer.plans.length === 1 && offer.plans[0] === "studio";
  // The fine print: one cancel line for the period picked, the same for
  // every plan (Amelia, 2026-12-11). Only Studio sold alone at a cookbook
  // tool, monthly, promises the reminder after download, and not at the
  // download itself. A sale's later price or a switch from Pro says more.
  const disclosureFor = (studio: boolean, selectedCycle: ProBillingCycle = cycles[selectedPlan]) => (
    <p className="text-center text-cp-label text-ink-soft">
      {/* What the sale price turns into, said once, in the fine print. */}
      {studio && onSwitchPlan
        ? "Studio starts today, and you're refunded for the Pro time you haven't used."
        : saleLive && selectedCycle === "monthly"
          ? `Then ${monthlyAmount} a month. New members only. Cancel any time from Settings.`
          : studioOnly && selectedCycle === "monthly" && !atDownload
            ? STUDIO_MONTHLY_DIALOG_NOTE
            : planRows
              ? PLAN_CANCEL_NOTE[selectedCycle]
              : "Cancel any time from Settings."}
    </p>
  );
  const disclosure = disclosureFor(studio);
  // Each offered plan's own part, laid out in the same space so picking a
  // plan never changes the dialog's height (components/PlanPicker PlanSwap).
  const perPlan = (part: (plan: PaidPlan) => ReactNode) =>
    Object.fromEntries(offer.plans.map((plan) => [plan, part(plan)])) as Record<PaidPlan, ReactNode>;
  const benefitList = (benefits: readonly string[]) => (
    <ul className="flex flex-col gap-cp-2">
      {benefits.map((benefit) => (
        <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink">
          <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
          {benefit}
        </li>
      ))}
    </ul>
  );

  // Signing in is the ordinary sign-in dialog, the same one every other
  // door opens (Amelia, 2026-11-22), not a form inside this one beside the
  // picture. It says what it is for, and succeeding starts checkout for the
  // plan already chosen. Closing it closes the upgrade too; "Back to plans"
  // returns to the plan step.
  if (step === "signin") {
    return (
      <CookPilotLoginDialog
        onClose={handleClose}
        onAuthenticated={() => {
          if (pendingCycle) onChoose(pendingCycle, pendingPlan);
        }}
        intro={{
          title: `Sign in to get ${PLAN_NAME[pendingPlan]}`,
          body: `${PLAN_NAME[pendingPlan]} stays with your account on every device.`,
        }}
        footer={
          <button type="button" className="btn-ghost btn-compact w-full" onClick={() => setStep("plan")}>
            Back to plans
          </button>
        }
      />
    );
  }

  // Asking why is its own small dialog once the pitch has closed (Amelia,
  // 2026-11-22): left beside the product picture, it read as the pitch
  // still holding on after a no.
  if (step === "decline") {
    return (
      <Dialog
        onClose={onClose}
        labelledBy="pro-decline-title"
        className="sheet-scrim"
        panelClassName="sheet sheet--sm"
        portal
      >
        <button type="button" className="icon-close-btn icon-close-btn--soft absolute right-3 top-3 z-10" aria-label="Close" onClick={onClose}>
          <XIcon size={ICON_SIZE.md} />
        </button>
        <div className="pr-8">
          <h2 id="pro-decline-title" className="text-cp-dialog-title font-extrabold tracking-tight">
            Not upgrading today?
          </h2>
          <p className="mt-1 text-cp-body text-ink-soft">Your feedback helps make RecipePrinter better.</p>
        </div>
        <div className="flex flex-col gap-cp-2">
          {DECLINE_REASONS.map(({ reason, label }) => (
            <button
              key={reason}
              type="button"
              className="btn btn-secondary w-full"
              onClick={() => answerDecline(reason)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className="btn btn-secondary w-full"
            aria-expanded={otherOpen}
            aria-controls="pro-decline-other-form"
            onClick={() => setOtherOpen((open) => !open)}
            style={
              otherOpen
                ? {
                    borderColor: "var(--cp-selected-border)",
                    background: "var(--cp-selected-fill)",
                    color: "var(--cp-selected-text)",
                  }
                : undefined
            }
          >
            Other
          </button>
          {otherOpen && (
            <form
              id="pro-decline-other-form"
              className="flex flex-col gap-cp-2"
              onSubmit={(event) => {
                event.preventDefault();
                const detail = otherText.trim().slice(0, 500);
                if (detail) answerDecline("other", detail);
              }}
            >
              <textarea
                className="field"
                aria-label="Your reason"
                placeholder="Your reason"
                rows={2}
                maxLength={500}
                value={otherText}
                onChange={(event) => setOtherText(event.target.value)}
                autoFocus
              />
              <button type="submit" className="btn btn-primary w-full" disabled={!otherText.trim()}>
                Send
              </button>
            </form>
          )}
        </div>
      </Dialog>
    );
  }

  // A book started before Studio, at its download (Amelia, 2026-12-12): two
  // cards, the book once and Studio monthly, each with its own button, and
  // no picture.
  if (!gift && bookOnce) {
    const { once, studio: studioCard } = BOOK_OR_STUDIO_CARDS;
    return (
      <Dialog
        onClose={handleClose}
        closeDisabled={closeDisabled}
        labelledBy="pro-upgrade-title"
        className="sheet-scrim"
        panelClassName="sheet sheet--lg"
        portal
      >
        <button
          type="button"
          className="icon-close-btn icon-close-btn--soft absolute right-3 top-3 z-10"
          aria-label="Close"
          disabled={closeDisabled}
          onClick={handleClose}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>
        <div className="pr-10">
          <h2 id="pro-upgrade-title" className="text-cp-offer-title font-extrabold leading-tight tracking-tight [text-wrap:pretty]">
            {title}
          </h2>
          {body && <p className="mt-cp-2 text-cp-body text-ink-soft">{body}</p>}
        </div>
        {/* Side by side from 640px, like Pro and Studio's cards. */}
        <div className="plan-choice">
          <PlanCard
            id="book-once-name"
            name={once.name}
            price={bookOnce.price}
            per={null}
            action={
              <button
                type="button"
                data-free-way="buy_book"
                className="btn btn-secondary w-full"
                disabled={busy || !freeWay || !onFreeWay}
                onClick={() => freeWay && onFreeWay?.(freeWay)}
              >
                {once.cta}
              </button>
            }
          >
            {/* What it gets you, where Studio's list is, so the two tops match. */}
            <hr className="plan-choice__rule" />
            <p className="plan-choice__tagline">{once.body}</p>
          </PlanCard>
          <PlanCard
            id="studio-plan-name"
            name={PLAN_NAME.studio}
            price={visitorPrices.studioMonthly}
            billing={billingNote("monthly", visitorPrices.studioAnnualTotal)}
            action={
              <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => handleContinue("monthly", "studio")}>
                {ctaLabel}
              </button>
            }
          >
            <PlanCardList items={studioCard.benefits} />
          </PlanCard>
        </div>
        {/* Under both cards, as under Pro and Studio's (PlanChoiceCards), so
            the two buttons line up. */}
        <p className="text-center text-cp-label text-ink-soft">{studioCard.note}</p>
      </Dialog>
    );
  }

  // Both plans on offer: a pricing table, each plan its own card with its
  // own button (components/PlanChoiceCards.tsx; Amelia, 2026-12-10). The
  // title, the line under it and the free way stay the opening's own.
  if (!gift && offer.layout === "table" && bothPlans) {
    return (
      <Dialog
        onClose={handleClose}
        closeDisabled={closeDisabled}
        labelledBy="pro-upgrade-title"
        className="sheet-scrim"
        panelClassName="sheet sheet--lg gap-cp-5"
        portal
      >
        <button
          type="button"
          className="icon-close-btn icon-close-btn--soft absolute right-3 top-3 z-10"
          aria-label="Close"
          disabled={closeDisabled}
          onClick={handleClose}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>
        <div className="pr-10 sm:px-10 sm:text-center">
          <h2 id="pro-upgrade-title" className="text-cp-offer-title font-extrabold leading-tight tracking-tight [text-wrap:balance]">
            {shownTitle}
          </h2>
          {/* The general dialog has no line under its title: the cards say
              it (Amelia, 2026-12-10). A lock's line says why it opened. */}
          {shownBody && !general && (
            <p className="mt-cp-2 text-cp-body text-ink-soft">
              {shownBody}
              {freeWay && onFreeWay && (
                <>
                  {" "}
                  <button
                    type="button"
                    data-free-way={freeWay.kind}
                    className="inline border-0 bg-transparent p-0 text-cp-small text-ink-soft underline underline-offset-2 hover:text-ink"
                    onClick={() => onFreeWay(freeWay)}
                  >
                    {freeWay.label}
                  </button>
                </>
              )}
            </p>
          )}
        </div>
        <PlanChoiceCards
          plans={offer.plans}
          inBook={offer.inBook}
          // One period for both (Amelia, 2026-12-10), opening on the
          // default of the plan the door leads with.
          cycle={cycles[offer.start]}
          busy={busy}
          onCycle={(cycle) => {
            setCycles({ pro: cycle, studio: cycle });
            track("pro_plan_selected", { cycle, plan: plansOnOffer(offer) });
          }}
          onChoose={(chosen, cycle) => handleContinue(cycle, chosen)}
        />
        {/* Free beside Pro and Studio, and every feature, is on /pricing. A
            new tab, so whatever opened the dialog (a deck on /print) is still
            there to come back to. */}
        <a href="/pricing" target="_blank" rel="noopener" className="btn btn-ghost btn-compact -mt-cp-3 self-center">
          Compare plans
        </a>
      </Dialog>
    );
  }

  return (
    <Dialog
      onClose={handleClose}
      closeDisabled={closeDisabled}
      labelledBy="pro-upgrade-title"
      className="sheet-scrim"
      panelClassName={`sheet sheet--split ${gift ? "sheet--sm" : "sheet--lg"}`}
      portal
    >
      {/* The text starts at the top and its buttons sit at the foot (Amelia,
          2026-12-10), by an auto margin on the buttons, not justify-content:
          that pushed overflow out of reach above on a short or zoomed
          window, and an auto margin collapses to nothing instead. */}
      <div className="flex min-w-0 flex-1 flex-col gap-cp-5 p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:overflow-y-auto sm:p-cp-7">
      <button
        type="button"
        className="icon-close-btn icon-close-btn--soft absolute right-3 top-3 z-10"
        aria-label="Close"
        disabled={closeDisabled}
        onClick={handleClose}
      >
        <XIcon size={ICON_SIZE.md} />
      </button>

      {step === "plan" ? (
        <>
          {/* No crown beside the title (Amelia, 2026-11-16): the picture
              and the title carry it. */}
          {/* During the sale (lib/blackFriday.ts) the plain upgrade pitch
              becomes the offer, said once in the title (Amelia, 2026-11-24,
              after Canva's): the plan cards and fine print don't repeat it.
              A dialog opened by a locked feature keeps its own title, with
              the badge. */}
          {saleLive && !gift && <span className="pro-sale-badge">Limited time offer</span>}
          {/* Room for the close button only on a phone, where it's over the
              text; on a computer it's over the picture, and keeping room for
              it wrapped titles that fit (e2e/upgrade-dialog-title.spec.ts).
              Pretty, not balance: balance split a two-word overflow in half. */}
          <h2 id="pro-upgrade-title" className="pr-10 sm:pr-0 text-cp-offer-title font-extrabold leading-tight tracking-tight [text-wrap:pretty]">
            {saleTitle ? (
              <>
                Get <span className="text-[var(--cp-accent-warm)]">50% off</span> your first{" "}
                {BLACK_FRIDAY_PRO_MONTHLY_MONTHS} months of RecipePrinter Pro
              </>
            ) : (
              shownTitle
            )}
          </h2>
          {/* Their recipes, on a phone: the one picture a phone gets, kept
              to a compact row so the sheet doesn't scroll for it. */}
          {viewStack && !gift && <RecipeStackArt stack={viewStack} variant="row" className="sm:hidden" />}
          {shownBody && !saleTitle && !(planRows && bodyRestatesOffer) && (
            <p className="text-cp-body text-ink-soft">
              {shownBody}
              {/* The way out without Pro, as small as Amelia asked for
                  (2026-12-07), but always there when a choice blocked
                  Print: getting stuck with no idea how to fix it was worse. */}
              {freeWay && onFreeWay && !planRows && (
                <>
                  {" "}
                  <button
                    type="button"
                    data-free-way={freeWay.kind}
                    className="inline border-0 bg-transparent p-0 text-cp-small text-ink-soft underline underline-offset-2 hover:text-ink"
                    onClick={() => onFreeWay(freeWay)}
                  >
                    {freeWay.label}
                  </button>
                </>
              )}
            </p>
          )}

          {/* A long list kept quiet (Amelia, 2026-11-17): a soft lead-in
              rather than a bold heading, small type on an even pitch, and
              accent checks, so it reads as a column of reasons rather than
              a wall of headlines. */}
          {/* The plans (lib/upgradeOffer.ts): the first choice to make, so
              the biggest. Each row says what the plan is for and its price
              at its own period. */}
          {/* Studio alone (every Studio-only door: cover, chapters, layout,
              download and the rest): nothing to pick, so the switch, then one
              plan summary in the plan cards' own frame, its price as big as
              theirs, with rules between the price, what Studio adds and the
              Pro it includes (Amelia, 2026-12-11). The button stays outside
              it, below. */}
          {studioOnly ? (
            // Sized like the plan cards it stands in for (globals.css, "Compact density").
            <div className="flex flex-col gap-cp-3 [container:plan-choice_/_inline-size]">
              <BillingToggle cycle={selectedCycle} onCycle={selectCycle} />
              {(() => {
                const { amount, note, onSale } = planPrice("studio");
                return (
                  <PlanCard
                    id="studio-plan-name"
                    className="plan-choice__card--summary"
                    name={PLAN_NAME.studio}
                    price={amount}
                    was={onSale ? monthlyAmount : undefined}
                    billing={note}
                  >
                    <PlanCardList items={STUDIO_ADDS} />
                    <hr className="plan-choice__rule" />
                    <div className="text-cp-small">
                      <p className="font-bold text-ink">{STUDIO_PRO_PART.heading}</p>
                      <p className="text-ink-soft">{STUDIO_PRO_PART.summary}</p>
                    </div>
                  </PlanCard>
                );
              })()}
            </div>
          ) : planRows && (
            <PlanPicker
              plans={offer.plans}
              inBook={offer.inBook}
              selected={selectedPlan}
              onSelect={switchPlan}
              cycle={selectedCycle}
              onCycle={selectCycle}
              priceFor={(row) => {
                const { amount, note, onSale } = planPrice(row);
                return { amount, note, was: onSale ? monthlyAmount : null };
              }}
            />
          )}

          {!studioOnly && (
          <div className="flex flex-col gap-cp-2">
            {!planRows && <p className="text-cp-small text-ink-soft">{view.listHeading}</p>}
            {planRows ? (
              <PlanSwap
                selected={selectedPlan}
                parts={perPlan((row) => benefitList(row === "studio" ? STUDIO_BENEFITS : PRO_BENEFITS_SHORT))}
              />
            ) : (
              benefitList(view.highlights)
            )}
          </div>
          )}

          {/* Two plan cards side by side, Annual first and chosen
              (Amelia, 2026-11-17), each with its price as a monthly figure so
              they compare like for like. The button below commits the one
              selected. */}
          {gift ? null : (
          <>
          {!planRows && (
          <div role="radiogroup" aria-label="Billing plan" className="pro-plan-options mt-cp-3">
            {planCycles.map((cycle) => {
              const selected = cycle === selectedCycle;
              return (
                <button
                  key={cycle}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  className="pro-plan-option"
                  onClick={() => selectCycle(cycle)}
                >
                  <span className="pro-plan-option__radio" aria-hidden="true" />
                  <span className="pro-plan-option__name">
                    {PRO_CYCLE_LABEL[cycle]}
                    {cycle === "annual" && <span className="pro-plan-save-tag">Save more</span>}
                  </span>
                  <span className="pro-plan-option__price">
                    {cycle === "monthly" && saleLive && (
                      <>
                        <s className="pro-plan-option__was">
                          <span className="sr-only">Was </span>
                          {monthlyAmount}
                        </s>{" "}
                        <span className="sr-only">now </span>
                      </>
                    )}
                    <span className="pro-plan-option__now">
                      {cycle === "annual" ? annualPerMonth : saleLive ? saleMonthlyAmount : monthlyAmount}{" "}
                      <span className="pro-plan-option__per">/ month</span>
                    </span>
                  </span>
                  {/* Annual says what it charges once a year; Monthly's
                      "/ month" already says it all (Amelia, 2026-11-17). */}
                  {cycle === "annual" && <span className="pro-plan-option__note">{billedYearly}</span>}
                </button>
              );
            })}
          </div>
          )}
          {/* Monthly Studio's promise, a reason to say yes rather than fine
              print ("Subscribing with confidence", pricing plan): kept by
              components/StudioDoneReminder.tsx after the book's download.
              Annual is a year chosen on purpose, so it isn't promised. */}
          {studio && selectedCycle === "monthly" && !planRows && (
            <p className="mt-cp-3 flex items-start gap-cp-2 rounded-lg border border-line px-cp-3 py-cp-2 text-left text-cp-small text-ink">
              <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
              <span>{STUDIO_MONTHLY_PROMISE}</span>
            </p>
          )}
          {/* The two choices together (Amelia, 2026-12-10): the plan's button
              and, close under it, the free way as a quieter text button.
              Pinned to the dialog's foot on a computer, the plan above
              starting at the top, and to the screen's foot on a phone, where
              the plans and their lists run past it. */}
          <div className="sheet__footer sm:mt-auto">
          <button
            type="button"
            className="btn btn-primary w-full"
            disabled={busy}
            onClick={() => {
              if (studio && onSwitchPlan) {
                track("pro_continue_clicked", { cycle: selectedCycle, plan, switchPlan: true });
                onSwitchPlan();
                return;
              }
              handleContinue(selectedCycle);
            }}
          >
            {studio && onSwitchPlan ? "Switch to Studio" : saleLive && selectedCycle === "monthly" ? "Claim offer" : view.ctaLabel}
          </button>
          {planRows && freeWay && onFreeWay && (
            <button
              type="button"
              data-free-way={freeWay.kind}
              className="btn btn-ghost btn-compact w-full"
              disabled={busy}
              onClick={() => onFreeWay(freeWay)}
            >
              {freeWayAction(freeWay.label)}
            </button>
          )}
          </div>
          {/* The reassurance under both choices, set off by a rule. */}
          {planRows ? (
            <div className="flex-1">
              {/* Every plan and period's fine print in the same space, so
                  neither picking a plan nor the period moves the dialog. */}
              <PlanSwap
                atFoot
                selected={`${selectedPlan}-${selectedCycle}` as string}
                parts={Object.fromEntries(
                  offer.plans.flatMap((row) =>
                    (["annual", "monthly"] as const).map((cycle) => [`${row}-${cycle}`, <div key={`${row}-${cycle}`} className="plan-fine-print">{disclosureFor(row === "studio", cycle)}</div>]),
                  ),
                )}
              />
            </div>
          ) : (
            disclosure
          )}
          {/* Before Studio, the free cookbook is its own line here. */}
          {onMakeCookbook && !STUDIO_LIVE && (
            <p className="text-center text-cp-label text-ink-soft">
              Making a cookbook?{" "}
              <button
                type="button"
                className="bg-transparent border-0 p-0 font-semibold text-ink underline underline-offset-2"
                disabled={busy}
                onClick={() => {
                  onClose();
                  onMakeCookbook();
                }}
              >
                Start one without Pro
              </button>
            </p>
          )}
          </>
          )}
        </>
      ) : null}
      </div>
      {/* The picture (Amelia, 2026-11-16): on the right since 2026-12-10, after
          Canva's (it was the left half), on a computer, for
          every step so the dialog never changes size. None on a phone
          (2026-11-17): at a phone's width it was a strip too small to show
          anything, and it made the sheet scroll. After the text in the page so
          the dialog's first focus lands there, not on an arrow. */}
      {!gift &&
        (viewStack ? (
          <RecipeStackArt stack={viewStack} variant="panel" className="hidden sm:flex sm:w-[44%] sm:shrink-0" />
        ) : (
          <ProDialogArt images={view.images} className="hidden sm:block sm:w-[44%] sm:shrink-0" />
        ))}
    </Dialog>
  );
}
