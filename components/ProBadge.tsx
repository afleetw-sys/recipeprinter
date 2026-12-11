import { CrownIcon, ICON_SIZE } from "@/components/icons";

interface ProBadgeProps {
  /** "overlay" absolutely positions in the top-right corner of a relatively
   *  positioned parent (a theme tile, a card-size option). "inline" flows in
   *  normal document flow (a dropdown option row, an account-menu line, a
   *  caption). */
  variant?: "overlay" | "inline";
  /** Shows the plan's name next to the crown. Off by default everywhere
   *  (Amelia, 2026-12-11): the crown says a paid plan is needed, not which,
   *  and the dialog it opens says the rest. */
  label?: boolean;
  /** What is Pro, shown on hover and read by screen readers ("This theme is
   *  Pro"). A crown alone says "Pro" but not what it's attached to. */
  tooltip?: string;
  className?: string;
  /** "studio" marks a Studio book tool (lib/studioProduct.ts). The same
      crown on purpose: one look for "this needs a plan". Only the screen
      reader's name differs. */
  plan?: "pro" | "studio";
}

/**
 * The one consistent "this needs a paid plan" indicator, Pro or Studio alike,
 * used everywhere a paid control needs marking — themes, card sizes, Add more
 * recipes, and any future gated control. Every one of those stays fully
 * visible and selectable for a Free user (this badge marks it, it never
 * hides or disables it); the badge exists so "requires Pro" always looks and
 * reads the same, rather than each surface inventing its own markup.
 *
 * A gold crown, on a dark backing plate for the "overlay" variant — sitting
 * on top of a theme thumbnail or card-size preview needs the contrast — and
 * bare (no backing at all) for "inline," which already sits in a plain text
 * row next to its own label.
 */
export function ProBadge({ variant = "overlay", label, tooltip, className = "", plan = "pro" }: ProBadgeProps) {
  const showLabel = label ?? false;
  const name = plan === "studio" ? "Studio" : "Pro";
  return (
    <span
      className={`pro-badge pro-badge--${variant} ${className}`.trim()}
      aria-label={tooltip ?? name}
      title={tooltip}
    >
      <CrownIcon size={ICON_SIZE.sm} />
      {showLabel && <span className="pro-badge__label">{name}</span>}
    </span>
  );
}
