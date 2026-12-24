import type { ProChange } from "@/lib/access/proChanges";
import { proChangeLabels } from "@/lib/access/proChanges";
import { listOf } from "@/lib/proUpgradeCopy";

/**
 * At the top of the settings a free account just changed: what they changed
 * that's Pro, and the way to get it (Amelia, 2026-12-24). It takes the place
 * of a crown on every choice: nothing is marked until something is Pro, and
 * then this says what. Trying it is free, so it says when Pro is needed: to print.
 */
export function ProChangeBanner({ title, changes, onUpgrade }: { title: string; changes: readonly ProChange[]; onUpgrade: () => void }) {
  if (changes.length === 0) return null;
  return (
    <section className="pro-change-banner" aria-label={title}>
      <p className="pro-change-banner__title">{title}</p>
      <p className="pro-change-banner__why" role="status">
        You changed the {listOf(proChangeLabels(changes))}. Upgrade when you’re ready to print.
      </p>
      <button type="button" className="btn btn-primary btn-compact" onClick={onUpgrade}>
        Get Pro
      </button>
    </section>
  );
}
