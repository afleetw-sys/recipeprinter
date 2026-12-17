import type { ReactNode } from "react";
import { CheckIcon, ICON_SIZE } from "@/components/icons";

/**
 * One plan as a card (Amelia, 2026-12-12, from the Pro and Studio pricing
 * table): its name and what it's for, its price as the strongest thing in
 * it, its button straight under, then a rule and what it includes.
 *
 * On a phone the price sits beside the name so each card is shorter
 * (Amelia, 2026-12-11). Side by side in a `.plan-choice` row, the cards
 * share rows (globals.css), so names, prices, buttons and lists line up
 * across them even when one card's lines run longer.
 */
export function PlanCard({
  id,
  name,
  tag,
  tagline,
  underName,
  price,
  per = "month",
  was,
  billing,
  action,
  children,
  className = "",
}: {
  /** The heading's id, which labels the card. */
  id: string;
  name: string;
  /** A small badge beside the name ("Recommended"). */
  tag?: string;
  /** What the plan is for, under its name. */
  tagline?: string;
  /** A control under the name (the Studio dialog's Monthly/Yearly switch on a phone). */
  underName?: ReactNode;
  price: ReactNode;
  /** What the price is per; null for a one-time price. */
  per?: "month" | null;
  /** A struck-through earlier price. */
  was?: ReactNode;
  /** Under the price ("Billed monthly"). */
  billing?: ReactNode;
  /** The card's button. */
  action?: ReactNode;
  /** What it includes, under a rule (`PlanCardList`, or anything else). */
  children?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`plan-choice__card ${className}`.trim()} aria-labelledby={id}>
      <div className="plan-card__top">
        <div className="min-w-0">
          <h3 id={id} className="plan-choice__name">
            {name}
            {tag && <span className="pro-plan-save-tag ml-cp-2">{tag}</span>}
          </h3>
          {tagline && <p className="plan-choice__tagline">{tagline}</p>}
          {underName && <div className="mt-cp-2">{underName}</div>}
        </div>
        <div className="plan-card__pricing">
          <p className="plan-choice__price whitespace-nowrap">
            {was && (
              <>
                <s className="pro-plan-option__was">
                  <span className="sr-only">Was </span>
                  {was}
                </s>{" "}
                <span className="sr-only">now </span>
              </>
            )}
            {price}
            {per && (
              <>
                {" "}
                <span className="plan-choice__per">
                  <span className="sm:hidden">/mo</span>
                  <span className="max-sm:hidden">/ month</span>
                </span>
              </>
            )}
          </p>
          {billing && <p className="plan-choice__billing">{billing}</p>}
        </div>
      </div>
      {action ? <div className="plan-card__action">{action}</div> : <div />}
      <div>{children}</div>
    </section>
  );
}

/** A card's list: a rule, an optional heading ("Everything in Pro, plus"), then the lines with checks. */
export function PlanCardList({ heading, items }: { heading?: string; items: readonly string[] }) {
  return (
    <>
      <hr className="plan-choice__rule" />
      {heading && <h4 className="plan-choice__adds">{heading}:</h4>}
      <ul className="plan-choice__list">
        {items.map((line) => (
          <li key={line}>
            <CheckIcon size={ICON_SIZE.xs} className="mt-[3px] shrink-0" />
            {line}
          </li>
        ))}
      </ul>
    </>
  );
}
