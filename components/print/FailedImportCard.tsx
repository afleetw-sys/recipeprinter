"use client";

import { STUDIO_LIVE } from "@/lib/studioProduct";
import type { CSSProperties } from "react";
import { CrownIcon, ICON_SIZE, PlusIcon, TrashIcon } from "@/components/icons";
import { PageToolbar, PageToolbarItem } from "@/components/print/PageToolbar";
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
 *
 * Delete is not here: it is on the card's toolbar, beside Change recipe, the
 * same bar every page has (see `FailedImportToolbar`).
 */
export function FailedImportCard({
  item,
  onTryAnotherWay,
  onUpgrade,
}: {
  item: QueueItem;
  onTryAnotherWay: () => void;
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
      </div>
    </div>
  );
}

/**
 * A failed import's own bar, the same one a page has, shown while the failure
 * is the card being looked at. It acts on this failure and nothing else.
 *
 * With none, the page above kept its bar while you looked at the failure, and
 * its Delete deleted that recipe (Amelia, 2026-12-15). So the deck hides every
 * page's bar while an import card is current. Change recipe is Try another
 * way: the failure gives up its place to whatever the cook brings in.
 */
export function FailedImportToolbar({
  previewW,
  source,
  onChangeRecipe,
  onDelete,
}: {
  previewW: number;
  source: string;
  onChangeRecipe: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      className="recipe-page-canvas__controls no-print"
      style={{ "--preview-w": `${previewW}px` } as CSSProperties}
    >
      <PageToolbar>
        <div className="recipe-page-toolbar__group">
          <button
            type="button"
            className="recipe-page-toolbar__btn"
            title="Print a different recipe"
            onClick={(event) => {
              event.stopPropagation();
              onChangeRecipe();
            }}
          >
            Change recipe
          </button>
        </div>
        <PageToolbarItem
          menuLabel="Delete"
          menuIcon={<TrashIcon size={ICON_SIZE.sm} />}
          priority={0}
          danger
        >
          <button
            type="button"
            className="recipe-page-toolbar__btn recipe-page-toolbar__btn--icon recipe-page-toolbar__btn--danger"
            aria-label={`Delete ${source}`}
            title="Delete"
            onClick={(event) => {
              event.stopPropagation();
              onDelete();
            }}
          >
            <TrashIcon size={ICON_SIZE.md} />
          </button>
        </PageToolbarItem>
      </PageToolbar>
    </div>
  );
}
