/**
 * The free import allowance, in one place (docs/import-meter-plan.md, 8.1):
 * the numbers, the switch, and the line the account menu shows.
 */

/** Card imports a free visitor gets per window. The window is fixed: it
    starts with the first import and everything resets together when it ends.
    Keep in sync with CookPilot's `recipePrinterConfig/importMeter`. */
export const FREE_IMPORTS_PER_WINDOW = 10;
export const FREE_IMPORT_WINDOW_DAYS = 30;
/** An unbought cookbook's free preview size (decision D8). */
export const FREE_COOKBOOK_RECIPES = 10;
/**
 * Gates BOTH limits, the card allowance and the cookbook free size, and every
 * line of UI that mentions them. The client only refuses an import when this
 * is true AND the meter answers in `enforce` mode, so the copy can be live
 * before the server is switched on, and setting this to false is a complete
 * client-side rollback. Turned on 2026-10-10 with the go-live build.
 */
export const IMPORT_ALLOWANCE_LIVE = true;
// No "no account required" here: beside a link to Pro it reads as if Pro
// needs no account either (Amelia, 2026-10-10).
export const FREE_IMPORTS_LINE = `${FREE_IMPORTS_PER_WINDOW} free recipe imports every ${FREE_IMPORT_WINDOW_DAYS} days.`;

/**
 * Whether the count is drawn red: more than 8 of 10 used, like Claude's own
 * usage display. One rule for the avatar ring, the menu and the Settings bar,
 * so they can never disagree about how close someone is.
 */
export function importsNearlyOut(used: number, limit: number): boolean {
  return limit > 0 && used / limit > 0.8;
}

/** "Oct 21": the day the free imports reset, in the cook's own locale. */
export function formatImportReturnDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export interface ImportAllowanceLine {
  /** The count, or the allowance when nothing has been used. */
  lead: string;
  /** When it resets, once anything has been used. */
  detail?: string;
}

/**
 * What the account menu tells a free cook: how many imports they have left
 * in all, free and bought alike, from the first one used (or bought) on, and
 * when the free ones reset (Amelia, 2026-12-21: "focus on remaining imports,
 * regardless of where they came from"). `usage` is the server's count;
 * without one, and with nothing bought, the line states the allowance.
 */
export function importAllowanceLine(
  usage: { used: number; limit: number; nextFreeAt: number | null } | null,
  extraLeft: number = 0,
): ImportAllowanceLine {
  const extra = Math.max(0, extraLeft);
  if ((!usage || usage.used <= 0) && extra === 0) return { lead: FREE_IMPORTS_LINE };
  const left = freeLeft(usage) + extra;
  return {
    lead: left === 0 ? "No imports left." : `${left} ${left === 1 ? "import" : "imports"} left.`,
    ...(usage?.nextFreeAt != null ? { detail: `Free imports reset ${formatImportReturnDate(usage.nextFreeAt)}.` } : {}),
  };
}

function freeLeft(usage: { used: number; limit: number } | null): number {
  return usage ? Math.max(0, usage.limit - Math.min(usage.used, usage.limit)) : FREE_IMPORTS_PER_WINDOW;
}

/**
 * The avatar's usage ring with bought imports (Amelia, 2026-12-21). It shows
 * the free allowance, as always, while free imports are what's being used.
 * Once they're used up and bought ones are left, no ring at all: there's
 * nothing to warn about. Out of both, the full red ring. Red only when nothing
 * bought is left: a red ring beside bought imports warned about nothing. Null
 * when there's nothing to draw.
 */
export function usageRingFor(
  usage: { used: number; limit: number } | null,
  extraLeft: number = 0,
): { used: number; limit: number; warn: boolean } | null {
  if (!usage || usage.limit <= 0 || usage.used <= 0) return null;
  const hasExtra = extraLeft > 0;
  const used = Math.min(usage.used, usage.limit);
  if (used >= usage.limit && hasExtra) return null;
  return { used, limit: usage.limit, warn: !hasExtra && importsNearlyOut(used, usage.limit) };
}
