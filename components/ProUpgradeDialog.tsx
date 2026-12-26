"use client";

import { useEffect, useState, type ReactNode } from "react";
import type { User } from "firebase/auth";
import { Dialog } from "@/components/Dialog";
import { CookPilotLoginDialog } from "@/components/CookPilotAuth";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, ICON_SIZE, XIcon } from "@/components/icons";
import { track, type ProDeclineReason } from "@/lib/analytics";
import { comparesCardPlans, type PlanPresentation } from "@/lib/cardPlansTest";
import { UPGRADE_DESIGN } from "@/lib/paywallSeen";
import {
  loadProDeclineAskedOnAccount,
  markProDeclineAsked,
  markProPaywallSeen,
  proDeclineAskedOnDevice,
  proPaywallSeenBefore,
} from "@/lib/proDeclineAsked";
import { GENERIC_COPY, forBothPlans, IMAGE_IMPORT_LIMIT_TRIGGER, IMPORT_LIMIT_TRIGGER, type ProDialogImage, type ProFreeWay } from "@/lib/proUpgradeCopy";
import { PRO_DIALOG_BENEFITS, proLedBenefits, STUDIO_BENEFITS, type ProDialogBenefit } from "@/lib/planBenefits";
import { ProDialogArt } from "@/components/ProDialogArt";
import { ReasonQuestionDialog } from "@/components/ReasonQuestionDialog";
import {
  PRO_PRICE_FALLBACKS,
  type ProBillingCycle,
} from "@/lib/proProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { BOOK_OR_STUDIO_CARDS, STUDIO_ADDON_CARDS, studioAddonTitle, GENERAL_UPGRADE_COPY, PLAN_CANCEL_NOTE, PLAN_PICK_CANCEL_NOTE, billingNote, STUDIO_PICK_LINE, STUDIO_PICTURE } from "@/lib/studioUpgradeCopy";
import { openingCycles, plansOnOffer, type PaidPlan, type UpgradeOffer } from "@/lib/upgradeOffer";
import { PlanChoiceCards } from "@/components/PlanChoiceCards";
import { StudioAddonDialog } from "@/components/StudioAddonDialog";
import type { ImportPackOffer } from "@/lib/useImportPackPurchase";
import { PlanCard, PlanCardList } from "@/components/PlanCard";
import { BillingToggle, PLAN_NAME, PlanPicker, PlanSwap, PLAN_USE } from "@/components/PlanPicker";
import {
  BLACK_FRIDAY_PRO_MONTHLY_MONTHS,
  BLACK_FRIDAY_PRO_MONTHLY_PRICE,
  isBlackFridayLive,
} from "@/lib/blackFriday";

// Display order of the plan tiles: the default plan first, the other under it
// (Amelia, 2026-11-16). The order stays put when the cook picks the other one.
/** Each plan in a few words, on its row: Studio as Pro plus cookbooks, so
    the plans read as building on one another (Amelia, 2026-12-10). */

/** A free way's link text as a button: "Or switch to Full page" → "Switch to Full page". */
function freeWayAction(label: string): string {
  const bare = label.replace(/^Or\s+/i, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

/** A choice beside the main one: text with an underline, never a button's box. */
const QUIET_LINK = "inline border-0 bg-transparent p-0 text-cp-small text-ink-soft underline underline-offset-2 hover:text-ink touch:-my-3 touch:py-3";

/** The same in the accent, underlined only when pointed at. Kept whole, so on
    a phone it moves to its own line instead of breaking in two. */
const TEXT_ACTION = "text-action touch:-my-3 touch:py-3";

/** The one-tap answers to "Not upgrading today?", in display order. */
const DECLINE_REASONS: { reason: Exclude<ProDeclineReason, "other">; label: string }[] = [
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
  ctaLabel = "Get Pro and continue",
  images = GENERIC_COPY.images,
  proBenefits = PRO_DIALOG_BENEFITS,
  proLed: proLedList = proLedBenefits(),
  studioLed = STUDIO_BENEFITS,
  proLedPlans,
  proLedTitle,
  context,
  freeNote,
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
  bookOnce,
  onAddStudio,
  importPack,
  trigger,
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
  ctaLabel?: string;
  /** The product picture beside the pitch (`proUpgradeCopy`); with several, arrows step through them. */
  images?: ProDialogImage[];
  /** Instead of `title` where Pro leads. */
  proLedTitle?: string;
  /** What comes with Pro here and what's still free (`ProUpgradeCopy.context`). */
  context?: string;
  /** What's still free, after `context` where no free way is linked. */
  freeNote?: string;
  /** All of Pro in a Pro-led dialog, what opened it first. */
  proLed?: readonly string[];
  /** Studio's list, what opened the dialog first. */
  studioLed?: readonly string[];
  /** Which plans a Pro-led dialog puts forward (`ProUpgradeCopy.proLedPlans`). */
  proLedPlans?: "both" | "pro";
  /** Pro's benefits in a cookbook's dialog, each a name and one line. */
  proBenefits?: readonly ProDialogBenefit[];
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
  /** A book started before Studio (`ProUpgradeCopy.bookOnce`): two cards,
      this book once at `price` (bought through `onFreeWay(freeWay)`) and
      Studio monthly. */
  bookOnce?: { price: string };
  /** Out of free imports (docs/import-packs.md): extra imports, once, as one
      quiet line at the foot, under everything Pro's. Never a plan card. */
  importPack?: ImportPackOffer;
  /** A paying Pro Annual member (lib/studioAddon.ts): Studio is sold as an
      add-on beside their Pro, or as a switch to Studio Annual through
      `onSwitchPlan`, never as a second full plan. */
  onAddStudio?: () => void;
  /** What opened it (`paywall_viewed`'s trigger), for the events it sends. */
  trigger?: string;
}) {
  // The plan selected: what the plan cards price and the button buys.
  const [selectedPlan, setSelectedPlan] = useState<PaidPlan>(() =>
    signInPlan && offer.plans.includes(signInPlan) ? signInPlan : offer.start,
  );
  const studio = selectedPlan === "studio";
  // Signing in for the import pack, not a plan: the sign-in step's words, and
  // nothing to start once it succeeds (the pack's hook carries on).
  const [signInForPack, setSignInForPack] = useState(false);
  const [step, setStep] = useState<"plan" | "signin" | "decline">(() =>
    signInFor && !cookPilotUser ? "signin" : "plan",
  );
  // Something Pro unlocks, outside a cookbook: Pro first, by the year or the
  // month (Amelia, 2026-12-24). `proLedPlans` says whether Studio is an equal
  // beside it or a line under it that swaps the dialog over. Out of imports, or
  // of photos this hour, in a cookbook is the same dialog with Studio picked; a
  // cookbook's other dialogs keep their own.
  const limitInBook =
    (trigger === IMPORT_LIMIT_TRIGGER || trigger === IMAGE_IMPORT_LIMIT_TRIGGER) && offer.start === "studio" && offer.plans.length > 1;
  const proLed = (offer.start === "pro" || limitInBook) && !general && !onSwitchPlan;
  /** One billing period for both plans: picking a plan keeps it. */
  const onePeriod = !proLed || proLedPlans !== undefined;
  const [cycles, setCycles] = useState(() => {
    // By Pro's period even where Studio is the plan picked: one switch sets both.
    const opening = openingCycles(proLed ? { ...offer, start: "pro" } : offer, signInFor ?? initialCycle);
    return proLed && onePeriod ? { pro: opening.pro, studio: opening.pro } : opening;
  });
  const selectedCycle = cycles[selectedPlan];
  // The sale was Pro's; Studio is never on it.
  const [proSaleLive] = useState(() => offer.plans.includes("pro") && isBlackFridayLive());
  const saleLive = proSaleLive && !studio;
  // The words for the plan selected. The caller's are for one plan: the
  // feature's Pro words in a choice (whichever plan it opens on), else the
  // plan it opens on. Studio chosen over Pro words keeps the feature's
  // title and picture (a general door follows the plan).
  const copyPlan: PaidPlan = offer.layout === "choice" ? "pro" : offer.start;
  const fromStart = selectedPlan === copyPlan;
  const view = fromStart
    ? { images, ctaLabel }
    : selectedPlan === "pro"
      ? // Pro chosen from a Studio opening (a general door in a book).
        {
          images: general ? GENERIC_COPY.images : images,
          ctaLabel: GENERIC_COPY.ctaLabel,
        }
      : {
        images: general ? [STUDIO_PICTURE] : images,
        // The feature's own button, for Studio: "Get Pro and print" becomes
        // "Get Studio and print".
        ctaLabel: /\bPro\b/.test(ctaLabel) ? ctaLabel.replace(/\bPro\b/, "Studio") : "Get Studio",
      };
  // One heading whichever plan is picked (Amelia, 2026-12-10): a general
  // door's names both plans; a feature's says what it's for, for both.
  const bothPlans = offer.plans.length > 1;
  // Both plans as priced cards to pick from, one switch setting their period,
  // so no line about Studio at the foot.
  const planCards = proLed && proLedPlans === "both" && bothPlans;
  const shownTitle = general && bothPlans ? GENERAL_UPGRADE_COPY.title : proLed ? (proLedTitle ?? title) : bothPlans ? forBothPlans(title) : title;
  // Studio has all of Pro, so with Studio picked the line says so of Studio.
  const shownContext = studio ? context?.replace(/\bincluded with Pro\b(?! and Studio)/, "included with Studio") : context;
  const shownBody = general && bothPlans ? GENERAL_UPGRADE_COPY.body : bothPlans ? forBothPlans(body) : body;
  /** How the plans were shown, on the events that end a look at them. */
  const presentation: { presentation?: PlanPresentation } =
    trigger && comparesCardPlans(trigger, offer) ? { presentation: planCards ? "side_by_side" : "pro_first" } : {};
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
  const [openedAt] = useState(() => Date.now());
  // Read before this opening is recorded, so the first ever opening stays quiet.
  const [seenBefore] = useState(proPaywallSeenBefore);

  useEffect(() => {
    markProPaywallSeen();
  }, []);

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
    setCycles((last) => (onePeriod ? { pro: cycle, studio: cycle } : { ...last, [selectedPlan]: cycle }));
    track("pro_plan_selected", { cycle, plan: selectedPlan });
  }

  function handleContinue(cycle: ProBillingCycle, chosen: PaidPlan = selectedPlan) {
    track("pro_continue_clicked", { cycle, plan: chosen, led: offer.start, design: UPGRADE_DESIGN, ...presentation, ...(trigger ? { trigger } : {}) });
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
    // A no, before Continue: with `paywall_viewed` it says how long each
    // dialog was looked at. A free way taken has its own event.
    if (step === "plan" && !pendingCycle && !busy && trigger) {
      track("paywall_closed", { trigger, plan: selectedPlan, cycle: selectedCycle, seconds: Math.round((Date.now() - openedAt) / 1000), design: UPGRADE_DESIGN, ...presentation });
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
  // The plan cards add their own " / month", so the monthly price drops its "/mo".
  const proMonthly = price(PRO_PRICE_FALLBACKS.monthly).replace(/\s*\/\s*mo\.?$/i, "");
  const monthlyAmount = studio ? visitorPrices.studioMonthly : proMonthly;
  // During the sale Monthly is $2.49 for its first 3 months (lib/blackFriday.ts).
  const saleMonthlyAmount = price(BLACK_FRIDAY_PRO_MONTHLY_PRICE);
  /** A plan's price at its own period, as a monthly figure, and what it bills. */
  function planPrice(plan: PaidPlan, cycle: ProBillingCycle = cycles[plan]) {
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
            : proMonthly;
    const yearly = plan === "studio" ? visitorPrices.studioAnnualTotal : visitorPrices.annualTotal;
    return { amount, note: billingNote(cycle, yearly), onSale };
  }
  // Studio sold alone (a cookbook tool).
  const studioOnly = offer.plans.length === 1 && offer.plans[0] === "studio";
  // The fine print: one cancel line for the period picked, the same for
  // every plan (Amelia, 2026-12-11). A sale's later price or a switch from
  // Pro says more.
  const disclosureFor = (studio: boolean, selectedCycle: ProBillingCycle = cycles[selectedPlan]) => (
    <p className="text-center text-cp-label text-ink-soft">
      {/* What the sale price turns into, said once, in the fine print. */}
      {studio && onSwitchPlan
        ? "Studio starts today, and you're refunded for the Pro time you haven't used."
        : saleLive && selectedCycle === "monthly"
          ? `Then ${monthlyAmount} a month. New members only. Cancel any time from Settings.`
          : bothPlans
            ? PLAN_PICK_CANCEL_NOTE
            : PLAN_CANCEL_NOTE[selectedCycle]}
    </p>
  );
  // Each offered plan's own part, laid out in the same space so picking a
  // plan never changes the dialog's height (components/PlanPicker PlanSwap).
  const perPlan = (part: (plan: PaidPlan) => ReactNode) =>
    Object.fromEntries(offer.plans.map((plan) => [plan, part(plan)])) as Record<PaidPlan, ReactNode>;
  // On a phone, each plan's part inside its own option (Amelia,
  // 2026-12-18): Pro's checked lines, Studio's one line. Fixed, not following
  // the selection: the line under Studio already says it has all of Pro's,
  // and the options keep their height as the cook picks. A computer keeps
  // the list under the plans, following the selection.
  const pickDetails = {
    pro: (
      <ul className="plan-pick__detail-list">
        {proBenefits.map((benefit) => (
          <li key={benefit.title}>
            <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0 text-brand" />
            <span>
              <span className="block font-bold text-ink">{benefit.title}</span>
              <span className="block text-cp-caption text-ink-soft">{benefit.body}</span>
            </span>
          </li>
        ))}
      </ul>
    ),
    studio: <p>{STUDIO_PICK_LINE}</p>,
  };
  // Studio's lines are plain; Pro's each a name and one line.
  /** A benefit list. On a phone each named benefit is its name alone, to
      scan; its line shows from 640px (Amelia, 2026-12-19). */
  const art: ProDialogImage | undefined = view.images[0];
  const benefitList = (benefits: readonly (string | ProDialogBenefit)[]) => (
    <ul className={`flex flex-col gap-cp-2 ${proLed ? "" : "sm:gap-cp-3"}`}>
      {benefits.map((benefit) => (
        <li key={typeof benefit === "string" ? benefit : benefit.title} className="flex items-start gap-cp-2 text-cp-small text-ink">
          <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
          {typeof benefit === "string" ? (
            benefit
          ) : (
            <span>
              <span className="block font-bold">{benefit.title}</span>
              <span className="block text-cp-caption text-ink-soft max-sm:hidden">{benefit.body}</span>
            </span>
          )}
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
          if (signInForPack) {
            // Back to the dialog, signed in: the pack's hook starts checkout,
            // or closes it when the account already has imports.
            setSignInForPack(false);
            setStep("plan");
            return;
          }
          if (pendingCycle) onChoose(pendingCycle, pendingPlan);
        }}
        intro={
          signInForPack
            ? importPack?.onAccount
              ? { title: "Sign in to use your extra imports", body: "They're kept with your account." }
              : { title: "Sign in to get more imports", body: "Extra imports stay with your account on every device." }
            : {
                title: `Sign in to get ${PLAN_NAME[pendingPlan]}`,
                body: `${PLAN_NAME[pendingPlan]} stays with your account on every device.`,
              }
        }
        footer={
          <button
            type="button"
            className="btn-ghost btn-compact w-full"
            onClick={() => {
              setSignInForPack(false);
              setStep("plan");
            }}
          >
            Back to plans
          </button>
        }
      />
    );
  }

  // The import pack, at the very foot (docs/import-packs.md): under Pro's
  // button and its terms, quieter than both, one line and a caption. Pro stays
  // the way on; this is for someone who only needs a few more.
  function buyImportPack() {
    importPack?.onBuy();
    if (!cookPilotUser) {
      setSignInForPack(true);
      setStep("signin");
    }
  }
  // The same in a Pro-led dialog: a row of its own under the purchase, what
  // it is on the left and its price on the right (Amelia's layout, 2026-12-24).
  const packRow = importPack && (
    <div data-import-pack="">
      {importPack.pending ? (
        <p className="text-cp-small text-ink-soft" role="status">
          Your {importPack.imports} extra imports are on their way.
        </p>
      ) : (
        <button type="button" className="other-way touch:min-h-[44px]" disabled={busy || importPack.busy} onClick={buyImportPack}>
          <span>
            <span className="block text-cp-small font-semibold text-ink">
              {importPack.onAccount ? "Your extra imports" : `${importPack.imports} extra imports`}
            </span>
            <span className="block text-cp-caption">
              {importPack.onAccount ? "Kept with your account." : "One-time purchase. Never expire."}
            </span>
          </span>
          <span className="other-way__action">
            {importPack.onAccount ? "Sign in to use them" : importPack.price}
            <ChevronRightIcon size={ICON_SIZE.sm} />
          </span>
        </button>
      )}
    </div>
  );
  const packOption = importPack && (
    <div className="flex flex-col items-center gap-cp-1 border-t border-line pt-cp-3" data-import-pack="">
      {importPack.pending ? (
        <p className="text-center text-cp-small text-ink-soft" role="status">
          Your {importPack.imports} extra imports are on their way.
        </p>
      ) : (
        <>
          <button
            type="button"
            className="btn btn-ghost btn-ghost--accent btn-compact w-full"
            disabled={busy || importPack.busy}
            onClick={buyImportPack}
          >
            {importPack.onAccount
              ? "Sign in to use your extra imports"
              : `Or get ${importPack.imports} more imports for ${importPack.price}`}
          </button>
          {!importPack.onAccount && (
            <p className="text-center text-cp-label text-ink-soft">One-time purchase. They never expire.</p>
          )}
        </>
      )}
    </div>
  );

  // Asking why is its own small dialog once the pitch has closed (Amelia,
  // 2026-11-22): left beside the product picture, it read as the pitch
  // still holding on after a no.
  if (step === "decline") {
    return <ReasonQuestionDialog title="Not upgrading today?" reasons={DECLINE_REASONS} onAnswer={answerDecline} onClose={onClose} />;
  }

  // A paying Pro Annual member offered Studio (Amelia, 2026-12-18; one list,
  // 2026-12-19): Studio added by the month beside their Pro year, the year
  // switched to Studio Annual in the portal, or, when this book can still be
  // bought once, the book itself. Both offers apply to such a cook, so neither
  // hides the other. One button acts on the option picked.
  if (onAddStudio && offer.plans.includes("studio")) {
    return (
      <StudioAddonDialog
        title={bookOnce ? STUDIO_ADDON_CARDS.bookTitle : studioAddonTitle(title)}
        body={bookOnce ? STUDIO_ADDON_CARDS.bookBody : undefined}
        prices={{ addon: visitorPrices.studioAddonMonthly, year: visitorPrices.studioAnnualTotal }}
        book={bookOnce && freeWay && onFreeWay ? { ...bookOnce, buy: () => onFreeWay(freeWay) } : undefined}
        busy={busy}
        closeDisabled={closeDisabled}
        onClose={handleClose}
        onAddStudio={() => {
          track("pro_continue_clicked", { cycle: "monthly", plan: "studio_addon" });
          onAddStudio();
        }}
        onSwitchYear={
          onSwitchPlan
            ? () => {
                track("pro_continue_clicked", { cycle: "annual", plan: "studio", switchPlan: true });
                onSwitchPlan();
              }
            : undefined
        }
      />
    );
  }

  // A book started before Studio, at its download (Amelia, 2026-12-12): two
  // cards, the book once and Studio monthly, each with its own button, and
  // no picture.
  if (bookOnce) {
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
            <PlanCardList items={studioLed} />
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
  if (offer.layout === "table" && bothPlans) {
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
          // In a book the two stay equal; elsewhere the plan the door leads
          // with has the primary button (Amelia, 2026-12-24).
          lead={offer.inBook ? undefined : offer.start}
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
      panelClassName="sheet sheet--split sheet--lg"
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

      {step === "plan" && proLed ? (
        // A quick decision, not a pricing page (Amelia, 2026-12-24): the job
        // and why it stopped with the free way in the same line, Yearly or
        // Monthly, what Pro does, the button. Studio comes after all of it.
        <div className="flex flex-col gap-cp-4">
          {saleLive && <span className="pro-sale-badge self-start">Limited time offer</span>}
          <div className="flex flex-col gap-cp-1">
            <h2 id="pro-upgrade-title" className="text-cp-offer-title pr-10 font-extrabold leading-tight tracking-tight [text-wrap:pretty] sm:pr-0">
              {shownTitle}
            </h2>
            {shownContext && (
              <p className="text-cp-small text-ink-soft">
                {shownContext}{" "}
                {freeWay && onFreeWay ? (
                  <button type="button" data-free-way={freeWay.kind} className={proLedPlans ? TEXT_ACTION : QUIET_LINK} disabled={busy} onClick={() => onFreeWay(freeWay)}>
                    {freeWay.sentence ?? freeWayAction(freeWay.label)}
                  </button>
                ) : (
                  freeNote
                )}
              </p>
            )}
          </div>

          {/* Two cards: the plans, with one switch for the period over them, or
              Pro's two periods where Pro leads. */}
          <div className="flex flex-col gap-cp-3">
            {planCards && (
              <div className="flex items-center justify-between gap-cp-3">
                <span className="text-cp-small font-semibold text-ink">Choose a plan</span>
                <BillingToggle cycle={selectedCycle} onCycle={selectCycle} disabled={busy} />
              </div>
            )}
            <div role="radiogroup" aria-label={planCards ? "Plan" : `${PLAN_NAME[selectedPlan]} billing`} className="plan-tiles">
              {(planCards
                ? offer.plans.map((plan) => ({ plan, cycle: selectedCycle }))
                : (["annual", "monthly"] as const).map((cycle) => ({ plan: selectedPlan, cycle }))
              ).map(({ plan, cycle }) => {
                const tile = planPrice(plan, cycle);
                return (
                  <button
                    key={`${plan}-${cycle}`}
                    type="button"
                    role="radio"
                    aria-checked={plan === selectedPlan && cycle === selectedCycle}
                    className={planCards ? "plan-tile plan-tile--plan" : "plan-tile"}
                    disabled={busy}
                    onClick={() => (planCards ? switchPlan(plan) : selectCycle(cycle))}
                  >
                    <span className="plan-tile__name">
                      <span className="plan-tile__radio" aria-hidden="true" />
                      {planCards ? PLAN_NAME[plan] : cycle === "annual" ? "Yearly" : "Monthly"}
                    </span>
                    {planCards && <span className="plan-tile__use">{PLAN_USE[plan]}</span>}
                    <span className="plan-tile__price">
                      {tile.onSale && <s className="pro-plan-option__was">{proMonthly}</s>}
                      {tile.amount}
                      <span className="plan-tile__per">/mo</span>
                    </span>
                    {/* The yearly total is what the card is charged, so it
                        shows at every width. */}
                    <span className="plan-tile__billing">
                      {cycle === "annual" ? `${plan === "studio" ? visitorPrices.studioAnnualTotal : visitorPrices.annualTotal} billed yearly` : "Billed monthly"}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {benefitList(studio ? studioLed : proLedList)}

          {/* Pinned to the foot of the sheet on a phone, so the button is
              always in reach (`.sheet__footer`). */}
          <div className="sheet__footer">
            <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => handleContinue(selectedCycle)}>
              {saleLive && selectedCycle === "monthly" ? "Claim offer" : view.ctaLabel}
            </button>
            {disclosureFor(studio, selectedCycle)}
          </div>

          {/* What else there is, after the purchase: more imports without a
              plan, and Studio for someone making a cookbook. */}
          {(packRow || (bothPlans && !planCards)) && (
            <div className="flex flex-col gap-cp-3 border-t border-line pt-cp-4">
              {packRow}
              {bothPlans && !planCards && (
                <button
                  type="button"
                  className="other-way touch:min-h-[44px]"
                  disabled={busy}
                  data-switch-plan={studio ? "pro" : "studio"}
                  onClick={() => switchPlan(studio ? "pro" : "studio")}
                >
                  <span className="text-cp-small">{studio ? "Only printing recipes?" : "Making a cookbook?"}</span>
                  <span className="other-way__action">
                    {studio && <ChevronLeftIcon size={ICON_SIZE.sm} />}
                    {studio ? "Back to Pro" : "Explore Studio"}
                    {!studio && <ChevronRightIcon size={ICON_SIZE.sm} />}
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      ) : step === "plan" ? (
        <>
          {/* No crown beside the title (Amelia, 2026-11-16): the picture
              and the title carry it. */}
          {/* During the sale (lib/blackFriday.ts) the plain upgrade pitch
              becomes the offer, said once in the title (Amelia, 2026-11-24,
              after Canva's): the plan cards and fine print don't repeat it.
              A dialog opened by a locked feature keeps its own title, with
              the badge. */}
          {saleLive && <span className="pro-sale-badge">Limited time offer</span>}
          {/* Room for the close button only on a phone, where it's over the
              text; on a computer it's over the picture, and keeping room for
              it wrapped titles that fit (e2e/upgrade-dialog-title.spec.ts).
              Pretty, not balance: balance split a two-word overflow in half. */}
          <h2 id="pro-upgrade-title" className="text-cp-offer-title pr-10 font-extrabold leading-tight tracking-tight [text-wrap:pretty] sm:pr-0">
            {saleTitle ? (
              <>
                Get <span className="text-[var(--cp-accent-warm)]">50% off</span> your first{" "}
                {BLACK_FRIDAY_PRO_MONTHLY_MONTHS} months of Pro
              </>
            ) : (
              shownTitle
            )}
          </h2>
          {shownBody && !saleTitle && !bodyRestatesOffer && (
            <p className="text-cp-body text-ink-soft">
              {shownBody}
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
              theirs, then Studio's one list (Amelia, 2026-12-24). The button stays outside
              it, below. */}
          {studioOnly ? (
            // Sized like the plan cards it stands in for (globals.css, "Compact density").
            // On a phone the switch goes inside the card, under the word
            // "Studio" (Amelia, 2026-12-16): above the card it read as the
            // first thing to decide. One switch shows at a time.
            // Studio is the only plan, so no card around it (Amelia,
            // 2026-12-19): its price and the switch, then what it adds.
            (() => {
              const { amount, note, onSale } = planPrice("studio");
              return (
                <div className="flex flex-col gap-cp-5">
                  <div className="flex flex-wrap items-center justify-between gap-cp-4" aria-live="polite">
                    <div>
                      <p className="flex items-baseline gap-cp-1">
                        {onSale && <s className="pro-plan-option__was">{monthlyAmount}</s>}
                        <span className="text-[length:var(--cp-fs-price-compact)] font-extrabold leading-tight text-ink">{amount}</span>
                        <span className="text-cp-small text-ink-soft">/mo</span>
                      </p>
                      {selectedCycle === "annual" && <p className="text-cp-caption text-ink-soft">{note}</p>}
                    </div>
                    <BillingToggle cycle={selectedCycle} onCycle={selectCycle} />
                  </div>
                  {benefitList(studioLed)}
                </div>
              );
            })()
          ) : (
            <PlanPicker
              plans={offer.plans}
              inBook={offer.inBook}
              selected={selectedPlan}
              onSelect={switchPlan}
              cycle={selectedCycle}
              onCycle={selectCycle}
              details={bothPlans ? pickDetails : undefined}
              taglines={{ studio: STUDIO_PICK_LINE }}
              priceFor={(row) => {
                const { amount, note, onSale } = planPrice(row);
                return { amount, note, was: onSale ? monthlyAmount : null };
              }}
            />
          )}

          {/* The selected plan's list under the plans; on a phone, with
              both plans, it is inside each option instead (pickDetails). */}
          {!studioOnly && (
          <div className={`flex flex-col gap-cp-2${bothPlans ? " max-sm:hidden" : ""}`}>
            <PlanSwap
              selected={selectedPlan}
              parts={perPlan((row) => benefitList(row === "studio" ? studioLed : proBenefits))}
            />
          </div>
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
          {freeWay && onFreeWay && (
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
          {/* The reassurance close under the button (Amelia, 2026-12-19).
              Every plan and period's in the same space, so neither picking
              a plan nor the period moves the dialog. */}
          <PlanSwap
            selected={`${selectedPlan}-${selectedCycle}` as string}
            parts={Object.fromEntries(
              offer.plans.flatMap((row) =>
                (["annual", "monthly"] as const).map((cycle) => [`${row}-${cycle}`, <div key={`${row}-${cycle}`}>{disclosureFor(row === "studio", cycle)}</div>]),
              ),
            )}
          />
          {packOption}
          </div>
        </>
      ) : null}
      </div>
      {/* The picture (Amelia, 2026-11-16): on the right since 2026-12-10, after
          Canva's (it was the left half), on a computer, for
          every step so the dialog never changes size. On a phone a short band
          across the top of the sheet (Amelia, 2026-12-16: bring the pictures
          back, shorter; it had been left out since 2026-11-17). After the text
          in the page so the dialog's first focus lands there, not on an
          arrow; `order-first` draws it on top. A dialog offering Studio has
          none on a phone (Amelia, 2026-12-21): with its plans and lines it was
          too much for the screen. */}
      <ProDialogArt
        images={view.images}
        className={`order-first h-[112px] shrink-0 sm:order-none sm:block sm:h-auto sm:w-[44%]${proLed && art?.runsOff ? " pro-dialog-art--foot" : ""}${offer.plans.includes("studio") ? " hidden" : ""}`}
      />
    </Dialog>
  );
}
