"use client";

import { STUDIO_LIVE } from "@/lib/studioProduct";
import { CrownIcon, ICON_SIZE, PlusIcon, TrashIcon } from "@/components/icons";
import type { ImportTab, QueueItem } from "@/types/recipe";

/** Same fallback `lib/queue.ts` writes to `error` itself when a failure
    predates that field, or came from something that never went through
    `ImportError` at all. Never shown for a failure the parser can actually
    name — see `item.error` below. */
const GENERIC_MESSAGE = "We couldn't import that recipe. Check the source and try again.";

/** The button, when the failure says where the recipe can come in from instead
    (`QueueItem.tryInstead`): it opens that tab of the Add dialog. */
const TRY_INSTEAD_LABEL: Partial<Record<ImportTab, string>> = {
  text: "Paste the recipe",
  image: "Import a screenshot",
};

/** A link that never started because the import meter couldn't be reached:
    nothing was wrong with the link, so the one action is the same link again,
    in the same place (`tryAnotherImportWay` in app/print/features/add). */
export function retriesSameLink(item: Pick<QueueItem, "errorCode" | "originalUrl">): item is { errorCode: "meter_unavailable"; originalUrl: string } {
  return item.errorCode === "meter_unavailable" && Boolean(item.originalUrl);
}

/**
 * A terminal import failure that keeps the page slot visible until the cook
 * either chooses another source or removes it. Re-running the same input is
 * offered only when the input was never tried (`retriesSameLink`): a parse
 * failure is normally deterministic, while the Add recipes dialog already
 * contains every useful recovery path.
 */
export function FailedImportCard({
  item,
  onTryAnotherWay,
  onRemove,
  onUpgrade,
}: {
  item: QueueItem;
  onTryAnotherWay: () => void;
  onRemove: () => void;
  /** Offered when a free account ran out of photo imports for the hour: Pro
      raises the allowance, so it is the one fix that works right now. The
      deck passes it only then; see `PrintDeck`. */
  onUpgrade?: () => void;
}) {
  return (
    <div className="recipe-page-failed__body" role="group" aria-label={`${item.source} didn't import`}>
      <p className="recipe-page-failed__heading">That recipe didn&apos;t import</p>
      {/* `item.error` is the specific, per-failure sentence `lib/parser.ts`
          already writes (rate-limited, blocked, too large, timed out, no
          recipe found, ...), each with its own actual next step. This used
          to show a single hardcoded "try a different source" here no matter
          which of those it was — right for a source that genuinely has
          nothing to read, actively wrong for "wait a bit" or "try a smaller
          photo" or "paste the text instead" cases, which are most of them. */}
      <p className="recipe-page-failed__message">{item.error || GENERIC_MESSAGE}</p>

      <div className="recipe-page-failed__actions">
        {onUpgrade && (
          <button type="button" className="btn btn-primary btn-compact" onClick={onUpgrade}>
            <CrownIcon size={ICON_SIZE.md} />
            {STUDIO_LIVE ? "Upgrade" : "Upgrade to Pro"}
          </button>
        )}
        <button
          type="button"
          className={`btn ${onUpgrade ? "btn-secondary" : "btn-primary"} btn-compact`}
          onClick={onTryAnotherWay}
        >
          {retriesSameLink(item) ? (
            "Try again"
          ) : (
            <>
              <PlusIcon size={ICON_SIZE.md} />
              {(item.tryInstead && TRY_INSTEAD_LABEL[item.tryInstead]) || "Try another way"}
            </>
          )}
        </button>
        <button
          type="button"
          className="btn-ghost btn-ghost--danger btn-compact"
          onClick={onRemove}
        >
          <TrashIcon size={ICON_SIZE.md} />
          Remove
        </button>
      </div>
    </div>
  );
}
