"use client";

import type { CSSProperties, ReactNode } from "react";
import { BillingToggle, PLAN_NAME } from "@/components/PlanPicker";
import { CrownIcon, ICON_SIZE } from "@/components/icons";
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

const PHOTO = {
  salmon: "/images/pro-pitch/salmon.webp",
  honey: "/images/pro-pitch/hot-honey.webp",
  pizza: "/images/pro-pitch/pizza.webp",
  bread: "/images/pro-pitch/pumpkin-bread.webp",
  bruschetta: "/images/pro-pitch/bruschetta.webp",
} as const;

/** A printed recipe in miniature: its photo, a title and a few lines. */
function Sheet({ photo, className, style }: { photo: string; className: string; style?: CSSProperties }) {
  return (
    <span className={className} style={style}>
      <span className="pp-sheet__photo" style={{ backgroundImage: `url(${photo})` }} />
      <span className="pp-sheet__title" />
      <span className="pp-sheet__line" />
      <span className="pp-sheet__line pp-sheet__line--short" />
    </span>
  );
}

const INK = THEME_PALETTES.heirloom?.[0]?.hex;
const BLUE = THEME_PALETTES.bistro?.[3]?.hex;
const GREEN = THEME_PALETTES.classic?.[1]?.hex;

/**
 * Each benefit's picture: what Pro gets you, small, in the dialogs' flat
 * mockup style (Amelia, 2026-12-19): printed recipes overlapping, recipes in
 * different designs, a collection that keeps growing. Drawn, so it stays
 * sharp; the photos are cut from the dialogs' own mockups.
 */
function PitchArt({ point }: { point: ProPitchPointKey }) {
  switch (point) {
    case "together":
      return (
        <span className="pp-art pp-art--together">
          <Sheet className="pp-sheet pp-sheet--back" photo={PHOTO.pizza} />
          <Sheet className="pp-sheet pp-sheet--mid" photo={PHOTO.honey} />
          <Sheet className="pp-sheet pp-sheet--front" photo={PHOTO.salmon} />
        </span>
      );
    case "own":
      return (
        <span className="pp-art pp-art--own">
          <Sheet className="pp-card pp-card--checks" photo={PHOTO.bruschetta} style={{ "--pp-ink": BLUE } as CSSProperties} />
          <Sheet className="pp-card pp-card--plain" photo={PHOTO.bread} style={{ "--pp-ink": GREEN } as CSSProperties} />
          <Sheet className="pp-card pp-card--framed" photo={PHOTO.salmon} style={{ "--pp-ink": INK } as CSSProperties} />
        </span>
      );
    case "imports":
      return (
        <span className="pp-art pp-art--imports">
          {[PHOTO.honey, PHOTO.pizza, PHOTO.bread, PHOTO.salmon, PHOTO.bruschetta].map((photo) => (
            <span key={photo} className="pp-tile">
              <span className="pp-tile__photo" style={{ backgroundImage: `url(${photo})` }} />
              <span className="pp-tile__title" />
            </span>
          ))}
          <span className="pp-tile pp-tile--next" />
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
