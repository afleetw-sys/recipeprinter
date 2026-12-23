"use client";

import { useState, type ComponentType, type MutableRefObject, type ReactNode } from "react";
import type { ImportSummary } from "@/lib/importSummary";
import { formatRecipeTime } from "@/lib/time";
import { EmptyState } from "@/components/EmptyState";
import { ProBadge } from "@/components/ProBadge";
import {
  ArrowRightIcon,
  CheckIcon,
  ClockIcon,
  ICON_SIZE,
  PlusIcon,
  SearchIcon,
  SpinnerIcon,
  UsersIcon,
} from "@/components/icons";

/**
 * The browse-and-choose list every library source shares.
 *
 * It was CookPilot's, back when CookPilot was the only library we could read.
 * Paprika needs exactly the same thing — a searchable list of recipes you tick
 * and then add — and the fastest way to get two pickers that behave
 * differently is to write the second one. So this holds the list, and each
 * source keeps only what is genuinely its own: CookPilot's auth and
 * pagination, Paprika's file.
 *
 * Everything about *loading* stays with the source. This is handed a filtered
 * list and told what to say; it does not fetch, page, or filter.
 *
 * Ticking a row is local and instant (see lib/importSelection) — the print
 * list is written once, by the button at the bottom. A row already in the
 * print list says so and cannot be ticked: it is in, and the place it comes
 * back out is the print page.
 */

/**
 * Filled in by an open library source with its commit, so a surface that owns
 * its own finishing button (the add dialog's Done) can add the selection
 * itself. The source drops its own pinned button while one is given: a Done
 * that adds what is ticked and an Add beside it that does the same thing is
 * one step dressed as two.
 *
 * Resolves `true` when every ticked recipe came over, so the dialog may close.
 * `false` when some did not, because they are still ticked, and closing would
 * take them (and the message in the list) away. `"nothing"` when nothing was ticked: the surface
 * says so rather than closing as if something had been added (2026-11-29).
 */
export type LibraryCommitRef = MutableRefObject<{
  commit: () => Promise<LibraryCommitResult>;
  /** How many recipes are ticked and not added yet, so the surface can ask
      before closing on them. */
  ticked: number;
} | null>;
export type LibraryCommitResult = boolean | "nothing";

function RecipeRow({
  summary,
  added,
  selected,
  showMeta,
  thumbnail,
  locked,
  singleSelect,
  fallbackIcon: FallbackIcon,
  onToggle,
}: {
  summary: ImportSummary;
  /** The picture square at the start of the row. Off for a list where no
      recipe has a picture, which would otherwise be a column of the same
      placeholder icon. Without it the row is one line of title. */
  thumbnail: boolean;
  added: boolean;
  selected: boolean;
  /** Whether the cooking time and serving count go under the title. */
  showMeta: boolean;
  /** This account can't add another recipe at all (see `RecipeSourceList`'s
   *  own `locked` doc) — the row stays tappable (see `ProBadge`'s own rule:
   *  it marks a control, never disables it), it just doesn't tick; tapping it
   *  is a way to reach the upgrade dialog. */
  locked: boolean;
  /** Picking here can only ever hold one recipe (see `RecipeSourceList`'s own
   *  `singleSelect` doc on `RecipeSourceList`). An empty tickbox on every other row promises "tick
   *  as many as you like," which isn't true here — so an unselected row shows
   *  nothing at all, and the one that IS picked shows a plain check mark
   *  instead of a filled box, closer to a radio than a checklist. */
  singleSelect: boolean;
  fallbackIcon: ComponentType<{ size?: number }>;
  onToggle: () => void;
}) {
  const time = formatRecipeTime(summary.totalTimeMinutes);
  const servings = summary.servings;

  return (
    <button
      type="button"
      role={locked && !added ? "button" : singleSelect ? "radio" : "checkbox"}
      aria-checked={locked && !added ? undefined : added || selected}
      aria-disabled={added || undefined}
      disabled={added}
      onClick={onToggle}
      aria-label={
        added
          ? `${summary.title} is already in your print list`
          : locked
            ? `${summary.title} — printing more than one recipe needs Pro`
            : selected
              ? `Don't add ${summary.title}`
              : `Add ${summary.title}`
      }
      className={`import-recipe-row group flex w-full items-center gap-cp-3 rounded-xl border text-left transition-colors ${
        thumbnail ? "p-cp-2" : "px-cp-3 py-cp-2"
      } ${
        selected
          ? "border-[var(--cp-selected-border)] bg-[var(--cp-selected-fill)] text-[var(--cp-selected-text)]"
          : added
            ? "border-line bg-page"
            : "border-line bg-card hover:border-line-strong"
      }`}
    >
      {thumbnail && (
      <div className="relative h-14 w-14 flex-shrink-0 overflow-hidden rounded-lg bg-page grid place-items-center text-brand/50">
        {summary.imageURL ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            referrerPolicy="no-referrer"
            src={summary.imageURL}
            alt=""
            loading="lazy"
            decoding="async"
            className="h-full w-full object-cover"
          />
        ) : (
          <FallbackIcon size={22} />
        )}
      </div>
      )}

      {/* Every row is the same height, and it is the height of a row with a
          two-line title and one line of meta under it — see the sizing rules in
          globals.css. Not because uniformity is tidy, but because a grid whose
          cards each size to their own content has rows of three different
          heights and cards that don't reach the bottom of their own row, which
          reads as broken rather than as varied. The alternative, stretching
          every row to the tallest card in the whole library, makes sixty-four
          cards pay for one long title. */}
      <div
        className={`import-recipe-row__text${
          !thumbnail ? " import-recipe-row__text--compact" : showMeta ? "" : " import-recipe-row__text--no-meta"
        }`}
      >
        <p className="import-recipe-row__title">{summary.title}</p>
        {/* Not rendered when there is nothing to put in it. The block above
            reserves the height, so an empty line here reserves nothing and only
            weighs the title down: a recipe with no time and no serving count
            centred its title-plus-an-invisible-line, which put the title a third
            of the way down its card while every card beside it looked centred. */}
        {showMeta && thumbnail && (time || servings) && (
          <p className="import-recipe-row__meta">
            {time && (
              <span>
                <ClockIcon size={ICON_SIZE.sm} />
                {time}
              </span>
            )}
            {servings && (
              <span>
                <UsersIcon size={ICON_SIZE.sm} />
                Serves {servings}
              </span>
            )}
          </p>
        )}
      </div>

      {added ? (
        <span className="inline-flex flex-shrink-0 items-center justify-center gap-1 rounded-lg bg-[var(--cp-accent-soft)] px-2.5 py-1.5 text-cp-caption font-bold text-ink">
          <CheckIcon size={ICON_SIZE.sm} />
          Added
        </span>
      ) : locked ? (
        <ProBadge variant="inline" className="flex-shrink-0" tooltip="Print them all at once with Pro" />
      ) : singleSelect ? (
        // No box when unselected — an empty tickbox next to every other row
        // reads as "tick as many as you want," which isn't true here. The
        // row's own selected styling (the tinted background/border above)
        // already says which one is picked; this is just the confirming mark.
        selected && <CheckIcon size={ICON_SIZE.md} className="flex-shrink-0 text-[var(--cp-selected-text)]" />
      ) : (
        /* A tickbox, because that is what it now is. The row still reads as a
           whole control — the box is the mark, not the hit area. */
        <span
          aria-hidden
          className={`grid h-6 w-6 flex-shrink-0 place-items-center rounded-md border transition-colors ${
            selected
              ? "border-[var(--cp-selected-border)] bg-[var(--cp-selected-border)] text-card"
              : "border-line-strong bg-card group-hover:bg-page"
          }`}
        >
          {selected && <CheckIcon size={ICON_SIZE.sm} />}
        </span>
      )}
    </button>
  );
}

export function RecipeSourceList({
  heading,
  countLabel,
  summaries,
  addedIds,
  showMeta = true,
  selectedIds,
  allSelectableSelected,
  onToggle,
  onToggleAll,
  selectAllBusy = false,
  onCommit,
  commitLabel,
  commitLeavesPage = false,
  onCommitEmpty,
  hideCommit = false,
  onUpgrade,
  committing = false,
  queryText,
  onQueryChange,
  searchId,
  searchLabel,
  loading = false,
  loadingLabel,
  error,
  emptyState,
  showNoMatches = true,
  fallbackIcon,
  footer,
  locked = false,
  singleSelect = false,
  searchable = true,
  thumbnails = true,
  groups,
}: {
  heading: string;
  /** e.g. "(120+)" — the source knows whether it has seen its whole library. */
  countLabel?: string;
  /** Already filtered by `queryText`; this list renders what it is given. */
  summaries: ImportSummary[];
  /** Cooking time and servings under each title. Off for CookPilot, whose
      rows are a picture and a name and nothing else. */
  showMeta?: boolean;
  /** Queue ids already in the print list. Shown as such, not selectable. */
  addedIds: Set<string>;
  /** Queue ids ticked but not yet added. */
  selectedIds: Set<string>;
  /** Whether every still-addable visible row is ticked. */
  allSelectableSelected: boolean;
  onToggle: (summary: ImportSummary) => void;
  onToggleAll: () => void;
  /** CookPilot's "Select all" may have to fetch the rest of the library first. */
  selectAllBusy?: boolean;
  onCommit: () => void;
  /** The words the surrounding panel's submit uses. Every import type ends in
      the same button, so the picker borrows it rather than inventing a verb. */
  commitLabel: string;
  /** Whether pressing it navigates: an arrow if so, a plus if it adds to what
      is already on screen. Follows the panel's own submit — see ImportPanel. */
  commitLeavesPage?: boolean;
  /** Start with nothing: the button works with no recipe selected and calls
      this instead of `onCommit`. */
  onCommitEmpty?: () => void;
  /** The surface around the picker commits for it (see `LibraryCommitRef`),
      so the pinned button is not drawn. */
  hideCommit?: boolean;
  /** Opens the Pro upgrade dialog. Offered as one line under the heading while
      `singleSelect` (a Free account choosing its one recipe), so the limit is
      stated where it is met instead of discovered at the second tap. */
  onUpgrade?: () => void;
  committing?: boolean;
  queryText: string;
  onQueryChange: (value: string) => void;
  searchId: string;
  searchLabel: string;
  loading?: boolean;
  loadingLabel?: string;
  error?: string | null;
  /** Shown when the source has nothing at all — each one says something
      different about how to get recipes into it. */
  emptyState?: ReactNode;
  /** False while more of the library is still arriving — an empty search
      result isn't "no matches" yet if half the library hasn't loaded. */
  showNoMatches?: boolean;
  fallbackIcon: ComponentType<{ size?: number }>;
  /** Anything that belongs under the list: CookPilot's paging sentinel and its
      "Loading more" line. */
  footer?: ReactNode;
  /** This account already has the one recipe it can print without Pro (see
      `useQueue`'s `singleRecipeOnly`), so nothing here can be added at all —
      every row is a Pro badge instead of a tickbox (tapping still calls
      `onToggle`; the caller opens the upgrade dialog rather than selecting),
      "Select all" has nothing to offer, and the commit button has nothing to
      ever commit, so it stays off screen instead of sitting there disabled. */
  locked?: boolean;
  /** This account can only ever add one more recipe (see `singleSelect` on
      the library sources) — "Select all" would build a selection it can
      never commit in full, so it doesn't offer to, and each row drops its
      empty tickbox (see `RecipeRow`'s own doc) since it isn't one. */
  singleSelect?: boolean;
  /** The search box. Off for a list short enough to read at a glance. */
  searchable?: boolean;
  /** Each row's picture square; off, a row is one line of title (see
      `RecipeRow`'s `thumbnail`). */
  thumbnails?: boolean;
  /** `summaries` split into runs, each under its own small heading. Together
      they hold every summary; counts and Select all still go by `summaries`. */
  groups?: Array<{ heading: string; summaries: ImportSummary[] }>;
}) {
  const isSearching = queryText.trim().length > 0;
  const selectedCount = selectedIds.size;
  // The commit button stays pressable with nothing ticked; a press then says
  // to tick a recipe (docs/design-system.md, Disabled controls).
  const [nothingTried, setNothingTried] = useState(false);
  const showNothing = nothingTried && selectedCount === 0;
  // Counted over what is loaded, which after "Select all" is the whole
  // library, since that button pages the rest in before it selects.
  const alreadyAdded = summaries.filter((summary) => addedIds.has(summary.queueId)).length;
  // Nothing addable left to select, so the control has nothing to offer.
  const canSelectAll =
    !locked &&
    !singleSelect &&
    (allSelectableSelected || summaries.some((summary) => !addedIds.has(summary.queueId)));

  const row = (summary: ImportSummary) => (
    <li key={summary.queueId}>
      <RecipeRow
        showMeta={showMeta}
        thumbnail={thumbnails}
        summary={summary}
        added={addedIds.has(summary.queueId)}
        selected={selectedIds.has(summary.queueId)}
        locked={locked}
        singleSelect={singleSelect}
        fallbackIcon={fallbackIcon}
        onToggle={() => onToggle(summary)}
      />
    </li>
  );

  return (
    <div className="flex flex-col gap-cp-4">
      <div className="flex items-center justify-between gap-cp-3">
        <h3 className="field-label mb-0">
          {heading}
          {countLabel ? ` ${countLabel}` : ""}
        </h3>
        <div className="flex flex-shrink-0 items-center gap-cp-2">
          {/* The count used to be inside the commit button ("Add 5 recipes").
              It reads here instead so that button can say exactly what every
              other import type's button says. A selection made under a search
              survives clearing it, so this can exceed what is on screen, which
              is why it is a number and not "these". */}
          {/* "65 recipes" in the heading and "64 selected" here is arithmetic
              nobody can follow without being told the missing one is already
              in the print list. Select all deliberately skips those, so the
              count that explains the gap is shown beside it. */}
          {/* "1 selected" is only informative where a count can vary — with
              `singleSelect` it's always zero or one, which the row's own
              highlight (and the checkmark next to it) already says. */}
          {!singleSelect && selectedCount > 0 && (
            <span className="text-cp-caption font-bold text-ink" role="status">
              {selectedCount} selected
              {alreadyAdded > 0 && (
                <span className="font-medium text-ink-soft">
                  {" "}
                  · {alreadyAdded} already added
                </span>
              )}
            </span>
          )}
          {!loading && !error && summaries.length > 0 && canSelectAll && (
            <button
              type="button"
              className="btn-ghost btn-compact"
              onClick={onToggleAll}
              disabled={selectAllBusy || committing}
            >
              {selectAllBusy ? <SpinnerIcon size={ICON_SIZE.sm} /> : null}
              {allSelectableSelected ? "Clear selection" : "Select all"}
            </button>
          )}
        </div>
      </div>

      {singleSelect && !locked && onUpgrade && (
        <p className="text-cp-caption text-ink-soft">
          Choose a recipe, or{" "}
          <button
            type="button"
            className="font-bold text-brand-ink underline underline-offset-2"
            onClick={onUpgrade}
          >
            upgrade to Pro
          </button>{" "}
          to print several at once.
        </p>
      )}

      {locked && (
        <p className="flex items-center gap-cp-2 rounded-xl bg-page p-cp-3 text-cp-caption text-ink-soft">
          <ProBadge variant="inline" label={false} className="flex-shrink-0" />
          Free plan prints one recipe at a time. Tap any recipe to see Pro.
        </p>
      )}

      {searchable && (
      <div className="relative">
        <SearchIcon
          size={ICON_SIZE.lg}
          className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft"
        />
        <input
          id={searchId}
          className="field !pl-11"
          placeholder="Search your recipes..."
          aria-label={searchLabel}
          value={queryText}
          onChange={(event) => onQueryChange(event.target.value)}
        />
      </div>
      )}

      {loading && (
        <div className="h-40 grid place-items-center text-ink-soft rounded-2xl border border-dashed border-line-strong">
          <span className="inline-flex items-center gap-2">
            <SpinnerIcon size={ICON_SIZE.lg} />
            {loadingLabel ?? "Loading your recipes"}
          </span>
        </div>
      )}

      {!loading && error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}

      {!loading && !error && summaries.length === 0 && !isSearching && emptyState}

      {!loading && !error && summaries.length === 0 && isSearching && showNoMatches && (
        <EmptyState title="No matches" description="Try a different title, tag, or ingredient." />
      )}

      {!loading && !error && summaries.length > 0 && (
        /* A grid, not a column. A library is browsed by scanning it, and one
           recipe per row turned sixty-five of them into sixty-five screens of
           scrolling. Column count comes from the available width (see
           `.import-recipe-list`), so the same markup is three across on the
           front door and one across on a phone. */
        groups ? (
          groups
            .filter((group) => group.summaries.length > 0)
            .map((group) => (
              <section key={group.heading} className="flex flex-col gap-cp-2" aria-label={group.heading}>
                <h4 className="text-cp-caption font-bold text-ink-soft">{group.heading}</h4>
                <ul className="import-recipe-list">{group.summaries.map(row)}</ul>
              </section>
            ))
        ) : (
          <ul className="import-recipe-list">{summaries.map(row)}</ul>
        )
      )}

      {footer}

      {/* The one write, PINNED.
          It stays on screen with nothing ticked so the picker always shows how
          choosing here ends, rather than growing a button the first time you
          tick something. It sticks to the bottom of the scroller because a
          library is long: laid out after the list, a 65-recipe account had to
          be scrolled to the end to reach it, which also dragged every remaining
          page in through the infinite scroll. Adding one recipe should not cost
          you the whole library.

          It says what the panel's other submit buttons say — see `commitLabel`.
          The count it used to carry is up beside "Select all". */}
      {!hideCommit && !locked && !loading && (selectedCount > 0 || summaries.length > 0) && (
        <div className="import-source-commit">
          {showNothing && (
            <p className="field-error" role="alert" data-error="none-ticked">
              {singleSelect ? "Choose a recipe first." : "Tick the recipes you want first."}
            </p>
          )}
          <button
            type="button"
            className="btn btn-primary w-full"
            onClick={
              selectedCount > 0 ? onCommit : onCommitEmpty ? onCommitEmpty : () => setNothingTried(true)
            }
            disabled={committing}
          >
            {/* Trailing arrow when the button is a door, leading plus when it
                adds to the page you are on — the same order the panel's own
                submit uses (see ImportPanel). The spinner takes whichever slot
                the icon it replaces was in, so the label does not jump sideways
                mid-commit. */}
            {commitLeavesPage ? (
              <>
                {commitLabel}
                {committing ? (
                  <SpinnerIcon size={ICON_SIZE.md} />
                ) : (
                  <ArrowRightIcon size={ICON_SIZE.md} />
                )}
              </>
            ) : (
              <>
                {committing ? (
                  <SpinnerIcon size={ICON_SIZE.md} />
                ) : (
                  <PlusIcon size={ICON_SIZE.md} />
                )}
                {commitLabel}
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
}
