"use client";

import type { ReactNode } from "react";
import { BillingToggle, PLAN_NAME } from "@/components/PlanPicker";
import { ArrowRightIcon, CrownIcon, ICON_SIZE, LinkIcon, PlusIcon } from "@/components/icons";
import { PRO_PITCH, type ProPitchPointKey } from "@/lib/proPitch";
import { THEME_PALETTES } from "@/lib/themeAccent";
import type { ProBillingCycle } from "@/lib/proProduct";
import type { PaidPlan } from "@/lib/upgradeOffer";

/**
 * The Pro pitch's head (lib/proPitch.ts): why the dialog opened, quietly,
 * over the one title every Pro-led dialog shares.
 */
export function ProPitchHeader({ reason, title = PRO_PITCH.title, titleId, badge }: {
  reason?: string;
  title?: ReactNode;
  titleId: string;
  /** Over the title, e.g. a sale's "Limited time offer". */
  badge?: ReactNode;
}) {
  return (
    <header className="pro-pitch__head">
      {badge}
      {reason && (
        <p className="pro-pitch__reason">
          <CrownIcon size={ICON_SIZE.sm} className="pro-pitch__crown" />
          <span>{reason}</span>
        </p>
      )}
      <h2 id={titleId} className="pro-pitch__title">
        {title}
      </h2>
    </header>
  );
}

/** A mouse pointer, drawn: the dialogs' mockups show one where you'd click. */
function Pointer() {
  return (
    <svg className="pro-pitch__pointer" viewBox="0 0 16 20" aria-hidden>
      <path d="M2 1.5v14.2l3.6-3.4 2.4 5.6 2.6-1.1-2.4-5.5h5z" />
    </svg>
  );
}

// Heirloom's own accent inks: the Customize theme choice, as the cook sees it.
const SWATCHES = (THEME_PALETTES.heirloom ?? []).slice(0, 5);

/**
 * Each benefit's picture: one plain piece of the product, nothing else
 * (Amelia, 2026-12-19: "very very simple"). Drawn, not a screenshot, so it
 * stays sharp at any size.
 */
function PitchArt({ point }: { point: ProPitchPointKey }) {
  switch (point) {
    case "together":
      return (
        <span className="pro-pitch__piece pro-pitch__piece--add">
          <PlusIcon size={ICON_SIZE.sm} />
          Add more recipes
          <Pointer />
        </span>
      );
    case "own":
      return (
        <span className="pro-pitch__piece pro-pitch__piece--swatches">
          {SWATCHES.map((swatch, i) => (
            <span
              key={swatch.id}
              className={i === 0 ? "pro-pitch__swatch is-picked" : "pro-pitch__swatch"}
              style={{ background: swatch.hex }}
            />
          ))}
        </span>
      );
    case "imports":
      return (
        <span className="pro-pitch__piece pro-pitch__piece--link">
          <LinkIcon size={ICON_SIZE.sm} />
          <span className="pro-pitch__link-text">instagram.com/reel/hot-honey</span>
          <span className="pro-pitch__link-go">
            <ArrowRightIcon size={ICON_SIZE.xs} />
          </span>
        </span>
      );
  }
}

/**
 * Pro's three benefits, equally weighted: each its own plain picture, its
 * name and one line (Amelia, 2026-12-19). Side by side on a computer; rows on
 * a phone, picture left.
 */
// Whole class names, so Tailwind's purge of @layer components finds them.
const BENEFIT_CLASS: Record<ProPitchPointKey, string> = {
  together: "pro-pitch__benefit pro-pitch__benefit--together",
  own: "pro-pitch__benefit pro-pitch__benefit--own",
  imports: "pro-pitch__benefit pro-pitch__benefit--imports",
};

export function ProPitchBenefits() {
  return (
    <ul className="pro-pitch__benefits">
      {PRO_PITCH.points.map((point) => (
        <li key={point.key} className={BENEFIT_CLASS[point.key]}>
          <div className="pro-pitch__art" aria-hidden>
            <PitchArt point={point.key} />
          </div>
          <div className="pro-pitch__benefit-text">
            <h3>{point.title}</h3>
            <p>{point.body}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

export interface PitchPrice {
  amount: string;
  note: string;
  /** The price before a sale, struck through. */
  was?: string | null;
}

/**
 * The decision, at the foot: one price, the period, one button. Studio is
 * a quiet line under the button rather than a second plan card, so the
 * dialog reads as one offer, not a pricing page; it swaps the price and
 * button to Studio, and the line then offers Pro back.
 */
export function ProPitchDecision({
  selected,
  onSelect,
  plans,
  cycle,
  onCycle,
  priceOf,
  cta,
  onCta,
  busy,
  freeWay,
  finePrint,
}: {
  selected: PaidPlan;
  onSelect: (plan: PaidPlan) => void;
  plans: readonly PaidPlan[];
  cycle: ProBillingCycle;
  onCycle: (cycle: ProBillingCycle) => void;
  priceOf: (plan: PaidPlan) => PitchPrice;
  cta: ReactNode;
  onCta: () => void;
  busy: boolean;
  /** The free way on, as its own quieter button (lib/proUpgradeCopy ProFreeWay). */
  freeWay?: ReactNode;
  finePrint: ReactNode;
}) {
  const shown = priceOf(selected);
  const other: PaidPlan | null = plans.find((plan) => plan !== selected) ?? null;
  return (
    <div className="sheet__footer pro-pitch__decision">
      {/* The purchase as one gray piece (Amelia, 2026-12-19): the plan, its
          price and period, the button and the cancel line, so the eye lands
          here after the benefits. */}
      <div className="pro-pitch__module">
        <div className="pro-pitch__price-row">
          <div aria-live="polite">
            <p className="pro-pitch__plan">{PLAN_NAME[selected]}</p>
            <p className="pro-pitch__price">
              {shown.was && <s className="pro-pitch__was">{shown.was}</s>}
              <span className="pro-pitch__amount">{shown.amount}</span>
              <span className="text-ink-soft">/ month</span>
            </p>
            {/* Monthly needs no line: "/ month" says it (Amelia, 2026-12-19).
                Yearly keeps its total, so the charge is never a surprise. */}
            {cycle === "annual" && <p className="pro-pitch__billing">{shown.note}</p>}
          </div>
          <BillingToggle small cycle={cycle} onCycle={onCycle} />
        </div>
        <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={onCta}>
          {cta}
        </button>
        {freeWay}
        {finePrint}
      </div>
      <div className="pro-pitch__fine">
        {other && (
          <button type="button" className="pro-pitch__other" disabled={busy} onClick={() => onSelect(other)}>
            {other === "studio"
              ? `Making a cookbook? Get Studio for ${priceOf("studio").amount} a month.`
              : `Just printing recipes? Get Pro for ${priceOf("pro").amount} a month.`}
          </button>
        )}
      </div>
    </div>
  );
}
