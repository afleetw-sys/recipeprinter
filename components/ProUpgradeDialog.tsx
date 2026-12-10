"use client";

import { useEffect, useState } from "react";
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
import { GENERIC_COPY, type ProDialogImage, type ProFreeWay } from "@/lib/proUpgradeCopy";
import { ProDialogArt } from "@/components/ProDialogArt";
import {
  DEFAULT_PRO_CYCLE,
  PRO_PRICE_FALLBACKS,
  type ProBillingCycle,
} from "@/lib/proProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { DEFAULT_STUDIO_CYCLE, STUDIO_MONTHLY_PROMISE } from "@/lib/studioProduct";
import {
  BLACK_FRIDAY_PRO_MONTHLY_MONTHS,
  BLACK_FRIDAY_PRO_MONTHLY_PRICE,
  isBlackFridayLive,
  proCycleToOpenOn,
} from "@/lib/blackFriday";

const PRO_CYCLE_LABEL: Record<ProBillingCycle, string> = {
  annual: "Annual",
  monthly: "Monthly",
};

// Display order of the plan tiles: the default plan first, the other under it
// (Amelia, 2026-11-16). The order stays put when the cook picks the other one.
const PRO_PLAN_CYCLES: ProBillingCycle[] =
  DEFAULT_PRO_CYCLE === "annual" ? ["annual", "monthly"] : ["monthly", "annual"];
// Studio opens on monthly (settled with the prices).
const STUDIO_PLAN_CYCLES: ProBillingCycle[] =
  DEFAULT_STUDIO_CYCLE === "annual" ? ["annual", "monthly"] : ["monthly", "annual"];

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
export function ProUpgradeDialog({
  onClose,
  onChoose,
  onSignInRequired,
  busy,
  cookPilotUser,
  // The same words as `proUpgradeCopy`'s generic title, so the dialog reads
  // alike whether or not the caller passes copy of its own.
  title = "Upgrade to RecipePrinter Pro",
  body,
  highlights = GENERIC_COPY.highlights,
  ctaLabel = "Get Pro and continue",
  images = GENERIC_COPY.images,
  listHeading = GENERIC_COPY.listHeading,
  variant = "upgrade",
  onMakeCookbook,
  freeWay,
  onFreeWay,
  signInFor,
  plan = "pro",
  onSwitchPlan,
}: {
  onClose: () => void;
  /** Starts checkout for `cycle` — called immediately for a signed-in cook,
      or right after sign-in succeeds for one who wasn't. Either way this is
      the only place checkout ever starts, so a plan is chosen at most once. */
  onChoose: (cycle: ProBillingCycle) => void;
  /** Fired the moment a signed-out cook picks a plan, before this dialog
      swaps to its sign-in step — lets the caller remember the choice
      somewhere that survives a phone's sign-in redirect (which reloads the
      page before `onChoose` could ever fire from here). */
  onSignInRequired?: (cycle: ProBillingCycle) => void;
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
  /** A plan already chosen elsewhere (the Add more paywall's toggle) by a
      cook who isn't signed in: open on the sign-in step for it, and start
      checkout for it once signed in. */
  signInFor?: ProBillingCycle;
  /** Which plan this sells (lib/access/plans.ts `planFor`): Studio for book
      design and downloads once Studio is live, Pro otherwise. */
  plan?: "pro" | "studio";
  /** A paying Pro member offered Studio: their plan is changed in the
      customer portal, opened from this click (lib/planPortal.ts), never a
      second checkout (decision D16). The plan cards then only show prices. */
  onSwitchPlan?: () => void;
}) {
  const gift = variant === "gift";
  const studio = plan === "studio";
  const planCycles = studio ? STUDIO_PLAN_CYCLES : PRO_PLAN_CYCLES;
  const [step, setStep] = useState<"plan" | "signin" | "decline">(() =>
    signInFor && !cookPilotUser ? "signin" : "plan",
  );
  // "Other" on the decline question: opens a box for the cook's own reason.
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState("");
  // Monthly during the sale (the deal "Claim offer" points at), else the default.
  const [selectedCycle, setSelectedCycle] = useState<ProBillingCycle>(
    () => signInFor ?? (studio ? DEFAULT_STUDIO_CYCLE : proCycleToOpenOn()),
  );
  // The sale was Pro's; Studio is never on it.
  const [saleLive] = useState(() => !studio && isBlackFridayLive());
  const saleTitle = saleLive && title === GENERIC_COPY.title;
  const [pendingCycle, setPendingCycle] = useState<ProBillingCycle | null>(signInFor ?? null);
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
    setSelectedCycle(cycle);
    track("pro_plan_selected", { cycle, plan });
  }

  function handleContinue(cycle: ProBillingCycle) {
    track("pro_continue_clicked", { cycle, plan });
    setPendingCycle(cycle);
    if (cookPilotUser) {
      onChoose(cycle);
      return;
    }
    track("auth_started_from_upgrade", { trigger: title });
    onSignInRequired?.(cycle);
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
          if (pendingCycle) onChoose(pendingCycle);
        }}
        intro={{
          title: "Sign in to get Pro",
          body: "Pro stays with your account on every device.",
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
        className="fixed inset-0 z-[var(--z-dialog)] flex items-end sm:items-center justify-center dialog-scrim p-0 sm:px-cp-4 sm:py-cp-6"
        panelClassName="panel panel--modal mobile-sheet-panel w-full sm:max-w-[440px] max-h-[92dvh] overflow-y-auto rounded-t-2xl rounded-b-none sm:rounded-2xl border-0 sm:border p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:p-cp-6 flex flex-col gap-cp-4 relative"
        portal
      >
        <button type="button" className="icon-close-btn absolute right-3 top-3 z-10" aria-label="Close" onClick={onClose}>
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

  return (
    <Dialog
      onClose={handleClose}
      closeDisabled={closeDisabled}
      labelledBy="pro-upgrade-title"
      className="fixed inset-0 z-[var(--z-dialog)] flex items-end sm:items-center justify-center dialog-scrim p-0 sm:px-cp-4 sm:py-cp-6"
      panelClassName={`panel panel--modal mobile-sheet-panel w-full ${gift ? "sm:max-w-md" : "sm:max-w-[820px]"} max-h-[92dvh] sm:max-h-[calc(100dvh-48px)] sm:h-auto rounded-t-2xl rounded-b-none sm:rounded-2xl border-0 sm:border p-0 flex flex-col sm:flex-row relative overflow-y-auto sm:overflow-hidden`}
      portal
    >
      {/* Centred by auto margins on the first and last of the text (after
          the close button), not justify-center: when the text is taller than
          a short or zoomed window, justify-center pushes the overflow out
          above as well as below, where scrolling can't reach, and the title
          was lost off the top. Auto margins collapse to nothing instead, so
          it starts at the top and scrolls. */}
      <div className="flex min-w-0 flex-1 flex-col gap-cp-4 p-cp-5 pb-[max(20px,env(safe-area-inset-bottom))] sm:overflow-y-auto sm:p-cp-6 sm:[&>:nth-child(2)]:mt-auto sm:[&>:last-child]:mb-auto">
      <button
        type="button"
        className="icon-close-btn absolute right-3 top-3 z-10"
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
          <h2 id="pro-upgrade-title" className="pr-10 text-cp-offer-title font-extrabold leading-tight tracking-tight [text-wrap:balance]">
            {saleTitle ? (
              <>
                Get <span className="text-[var(--cp-accent-warm)]">50% off</span> your first{" "}
                {BLACK_FRIDAY_PRO_MONTHLY_MONTHS} months of RecipePrinter Pro
              </>
            ) : (
              title
            )}
          </h2>
          {body && !saleTitle && (
            <p className="text-cp-body text-ink-soft">
              {body}
              {/* The way out without Pro, as small as Amelia asked for
                  (2026-12-07), but always there when a choice blocked
                  Print: getting stuck with no idea how to fix it was worse. */}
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

          {/* A long list kept quiet (Amelia, 2026-11-17): a soft lead-in
              rather than a bold heading, small type on an even pitch, and
              accent checks, so it reads as a column of reasons rather than
              a wall of headlines. */}
          <div className="flex flex-col gap-cp-2">
            <p className="text-cp-small text-ink-soft">{listHeading}</p>
            <ul className="flex flex-col gap-[6px]">
              {highlights.map((benefit) => (
                <li key={benefit} className="flex items-start gap-cp-2 text-cp-small text-ink">
                  <CheckIcon size={ICON_SIZE.sm} className="mt-[2px] shrink-0 text-brand" />
                  {benefit}
                </li>
              ))}
            </ul>
          </div>

          {/* Two plan cards side by side, Annual first and chosen
              (Amelia, 2026-11-17), each with its price as a monthly figure so
              they compare like for like. The button below commits the one
              selected. */}
          {gift ? null : (
          <>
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
          {/* Monthly Studio's promise, a reason to say yes rather than fine
              print ("Subscribing with confidence", pricing plan): kept by
              components/StudioDoneReminder.tsx after the book's download.
              Annual is a year chosen on purpose, so it isn't promised. */}
          {studio && selectedCycle === "monthly" && (
            <p className="mt-cp-3 flex items-start gap-cp-2 rounded-lg border border-line px-cp-3 py-cp-2 text-left text-cp-small text-ink">
              <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0" />
              <span>{STUDIO_MONTHLY_PROMISE}</span>
            </p>
          )}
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
            {studio && onSwitchPlan ? "Switch to Studio" : saleLive && selectedCycle === "monthly" ? "Claim offer" : ctaLabel}
          </button>
          <p className="text-center text-cp-label text-ink-soft">
            {/* What the sale price turns into, said once, in the fine print. */}
            {studio && onSwitchPlan
              ? "Studio starts today, and you're refunded for the Pro time you haven't used."
              : saleLive && selectedCycle === "monthly"
                ? `Then ${monthlyAmount} a month. New members only. Cancel any time from Settings.`
                : "Cancel any time from Settings."}
          </p>
          {onMakeCookbook && !studio && (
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
      {/* The picture (Amelia, 2026-11-16): the left half on a computer, for
          every step so the dialog never changes size. None on a phone
          (2026-11-17): at a phone's width it was a strip too small to show
          anything, and it made the sheet scroll. After the text in the page so
          the dialog's first focus lands there, not on an arrow; `order-first`
          still draws it first. */}
      {!gift && <ProDialogArt images={images} className="hidden sm:order-first sm:block sm:w-[44%] sm:shrink-0" />}
    </Dialog>
  );
}
