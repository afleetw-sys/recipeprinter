"use client";

import { createContext, useContext, useState, useSyncExternalStore, type CSSProperties } from "react";
import { AccountIcon, ICON_SIZE } from "@/components/icons";
import { importsNearlyOut, usageRingFor } from "@/lib/freeImports";
import { rememberedExtraImports, rememberedImportUsage, subscribeImportUsage, usageNow } from "@/lib/importMeter";
import { useImportUsage } from "@/lib/useImportUsage";

/**
 * True where imports don't count toward the free allowance, so the ring stays
 * off the avatar: /print's header and deck provide it from `unlimited_imports`
 * (lib/access/plans.ts), true on a paid plan or inside a bought book. With
 * Studio live a book's imports count like a card's, so the ring shows in every
 * other book (Amelia, 2026-12-11; it had been hidden in all books since
 * 2026-11-24). A Pro or Studio member is also hidden by `useImportUsage`,
 * which knows them on pages without this.
 */
export const ImportsUncountedHere = createContext(false);

/**
 * The free-import count as a badge on the account avatar: a ring that fills as
 * imports are used (Amelia, 2026-10-13). It took the place of the ring that
 * had its own button beside the avatar; the facts it opened to (how many are
 * used, when they reset) are the first thing in the account menu now.
 *
 * Nothing before the first import, since an empty ring reads as a blank
 * circle, and nothing for a Pro member, who has no count.
 */
export function ImportUsageBadge() {
  const { hidden, usage } = useImportRing();
  const uncounted = useContext(ImportsUncountedHere);
  const fill = useNewImportFill(usage?.used ?? null);
  if (hidden || uncounted || !usage) return null;
  return (
    <span
      className="rp-usage-badge pointer-events-none absolute -right-1.5 -top-1.5 grid h-[18px] w-[18px] place-items-center rounded-full bg-[var(--rp-header-surface,var(--cp-page))]"
      aria-hidden
    >
      <UsageRing
        used={usage.used}
        limit={usage.limit}
        warn={usage.warn}
        fill={fill ? { key: fill.key, from: Math.min(fill.fromUsed, usage.limit) / usage.limit } : null}
      />
    </span>
  );
}

/**
 * The count as a ring that fills clockwise from the top: empty before the
 * first import, full at none left. Red when nearly out (`importsNearlyOut`).
 * Decorative: the account menu says the same thing in words, so it is hidden
 * from screen readers.
 */
/**
 * What the signed-out account button holds: a person, and once imports have
 * been used, the usage ring too. On a phone the ring takes the person's place
 * (Amelia, 2026-11-10): a person with a ring hung on its corner was two
 * things in a bar of one-glyph buttons, and signed out, how much of the free
 * allowance is left is the thing worth showing. The corner badge
 * (ImportUsageBadge) steps aside there; the CSS that swaps them is beside
 * `.rp-avatar-usage` in globals.css. Desktop keeps the person and the badge.
 */
export function SignedOutAccountGlyph() {
  const { hidden, usage } = useImportRing();
  const fill = useNewImportFill(usage?.used ?? null);
  const uncounted = useContext(ImportsUncountedHere);
  const showRing = !hidden && !uncounted && usage;
  return (
    <>
      <AccountIcon size={ICON_SIZE.md} className={showRing ? "rp-avatar-person" : undefined} />
      {showRing && (
        <span className="rp-avatar-usage" aria-hidden>
          <UsageRing
            used={usage.used}
            limit={usage.limit}
        warn={usage.warn}
            size={20}
            fill={fill ? { key: fill.key, from: Math.min(fill.fromUsed, usage.limit) / usage.limit } : null}
          />
        </span>
      )}
    </>
  );
}

const NO_EXTRA = { left: 0, onAccount: false };

/**
 * What the ring draws with bought imports counted in (`usageRingFor`): the
 * free allowance, none while bought imports cover it, red only when every
 * import is nearly gone. Null usage when there's nothing to draw.
 */
export function useImportRing(): { hidden: boolean; usage: { used: number; limit: number; warn: boolean } | null } {
  const { hidden, usage } = useImportUsage();
  const extra = useSyncExternalStore(subscribeImportUsage, rememberedExtraImports, () => NO_EXTRA);
  return { hidden, usage: usageRingFor(usage, extra.left) };
}

export function UsageRing({
  used,
  limit,
  size = 14,
  fill = null,
  warn,
}: {
  used: number;
  limit: number;
  size?: number;
  /** Red, when the caller knows better than the free count (bought imports
      left). Defaults to nearly out of the free allowance. */
  warn?: boolean;
  /** An import was just counted: fill from `from` to the new count. */
  fill?: { key: number; from: number } | null;
}) {
  const fraction = limit > 0 ? Math.min(used, limit) / limit : 0;
  const nearlyOut = warn ?? importsNearlyOut(used, limit);
  const stroke = size >= 18 ? 3 : 2.5;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const center = size / 2;
  return (
    <svg
      width={size}
      height={size}
      viewBox={`0 0 ${size} ${size}`}
      className="shrink-0"
      aria-hidden
    >
      <circle cx={center} cy={center} r={radius} fill="none" stroke="var(--cp-line)" strokeWidth={stroke} />
      {/* Nothing drawn at zero: a round cap would leave a dot. */}
      {fraction > 0 && (
        <circle
          // A new key per counted import restarts the fill animation.
          key={fill?.key ?? 0}
          className={fill ? "rp-usage-ring-fill" : undefined}
          style={fill ? ({ "--rp-ring-from": `${length * (1 - fill.from)}px` } as CSSProperties) : undefined}
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke={nearlyOut ? "var(--cp-error)" : "var(--cp-accent)"}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - fraction)}
          transform={`rotate(-90 ${center} ${center})`}
        />
      )}
    </svg>
  );
}

/**
 * Set when an import has just been counted, so the ring can fill from where it
 * was to the new count. Only an import made while the ring is on screen counts:
 * the count this browser already remembered when the page loaded is the
 * baseline, so a page load or the hydration swap from "no count" never animates.
 */
function useNewImportFill(used: number | null): { key: number; fromUsed: number } | null {
  // Read on the client only, and never rendered, so the server's 0 can't mismatch.
  const [baseline] = useState(() => {
    if (typeof window === "undefined") return 0;
    const remembered = rememberedImportUsage();
    return remembered ? usageNow(remembered, Date.now()).used : 0;
  });
  const [shown, setShown] = useState(baseline);
  const [fill, setFill] = useState<{ key: number; fromUsed: number } | null>(null);
  // No count yet (the first render, or a visitor who hasn't imported): nothing to compare.
  if (used !== null && used !== shown) {
    setShown(used);
    // Only an increase animates. A reset to 0 just redraws.
    setFill(used > shown ? { key: (fill?.key ?? 0) + 1, fromUsed: shown } : null);
  }
  return fill;
}
