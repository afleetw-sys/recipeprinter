"use client";

import { useMemo, useState } from "react";
import { Checkbox, IconButton } from "@/components/Controls";
import { Select } from "@/components/Select";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { BookIcon, ICON_SIZE, PrintIcon, SearchIcon, SpinnerIcon, TrashIcon, XIcon } from "@/components/icons";
import {
  visibleLibraryRows,
  type LibraryFilter,
  type LibraryRow,
  type LibrarySort,
} from "@/lib/recipeLibrary";

const PAGE_SIZE = 100;

function shortDate(timestamp: number): string {
  return Number.isFinite(timestamp) && timestamp > 0
    ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(timestamp)
    : "";
}

function usedIn(row: LibraryRow): string | null {
  if (row.projects.length === 0) return null;
  const [first, ...rest] = row.projects;
  return rest.length === 0 ? `In ${first.title}` : `In ${first.title} and ${rest.length} more`;
}

/**
 * Your recipes, as a compact list: built for hundreds, so a row is a line, not
 * a card. Search, sort and filter; tick recipes to start a cookbook or recipe
 * cards from them (separate copies, see lib/recipeLibrary).
 */
export function RecipeLibrary({
  rows,
  loading,
  error,
  onRetry,
  onStart,
  onDelete,
}: {
  rows: LibraryRow[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onStart: (chosen: LibraryRow[], cookbook: boolean) => void;
  onDelete: (row: LibraryRow) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<LibrarySort>("newest");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [shown, setShown] = useState(PAGE_SIZE);
  const [pendingDelete, setPendingDelete] = useState<LibraryRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const projectOptions = useMemo(() => {
    const seen = new Map<string, { id: string; title: string; cookbook: boolean }>();
    rows.forEach((row) => row.projects.forEach((ref) => seen.set(ref.id, ref)));
    const all = Array.from(seen.values()).sort((a, b) => a.title.localeCompare(b.title));
    return { cookbooks: all.filter((ref) => ref.cookbook), cards: all.filter((ref) => !ref.cookbook) };
  }, [rows]);

  const visible = useMemo(() => visibleLibraryRows(rows, { query, filter, sort }), [rows, query, filter, sort]);
  const chosen = useMemo(() => rows.filter((row) => selected.has(row.key)), [rows, selected]);
  const allVisibleChosen = visible.length > 0 && visible.every((row) => selected.has(row.key));

  function toggle(key: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelected((current) => {
      const next = new Set(current);
      if (allVisibleChosen) visible.forEach((row) => next.delete(row.key));
      else visible.forEach((row) => next.add(row.key));
      return next;
    });
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      await onDelete(pendingDelete);
      setSelected((current) => {
        const next = new Set(current);
        next.delete(pendingDelete.key);
        return next;
      });
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  if (loading) {
    return (
      <div className="recipe-loading-state min-h-48">
        <SpinnerIcon size={ICON_SIZE.lg} />
        <span>Loading your recipes…</span>
      </div>
    );
  }

  if (error && rows.length === 0) {
    return (
      <div className="rounded-xl border border-line bg-card p-cp-4 text-center sm:p-cp-6">
        <p className="text-error">{error}</p>
        <button type="button" className="btn btn-secondary mt-cp-4" onClick={onRetry}>Try again</button>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center rounded-xl border border-line bg-card px-cp-4 py-cp-5 text-center sm:px-cp-6 sm:py-cp-7">
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--cp-accent-warm)]">
          <BookIcon size={28} className="text-[var(--cp-on-accent-warm)]" />
        </div>
        <h2 className="mt-cp-4 text-cp-h2 font-extrabold tracking-[-0.02em]">No recipes yet</h2>
        <p className="mt-cp-2 max-w-sm text-cp-body text-ink-soft leading-relaxed">
          Every recipe you import shows up here, so you can use it again anytime.
        </p>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-cp-4 flex flex-col gap-cp-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <SearchIcon size={ICON_SIZE.lg} className="absolute left-4 top-1/2 -translate-y-1/2 text-ink-soft" />
          <input
            type="search"
            className="field !pl-11"
            placeholder="Search by name, ingredient or site"
            aria-label="Search your recipes"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setShown(PAGE_SIZE);
            }}
          />
        </div>
        <div className="grid grid-cols-2 gap-cp-3 sm:flex">
          <Select
            className="field"
            aria-label="Show"
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setShown(PAGE_SIZE);
            }}
          >
            <option value="all">All recipes</option>
            <option value="loose">Not in a project</option>
            {projectOptions.cookbooks.length > 0 && (
              <optgroup label="Cookbooks">
                {projectOptions.cookbooks.map((ref) => <option key={ref.id} value={ref.id}>{ref.title}</option>)}
              </optgroup>
            )}
            {projectOptions.cards.length > 0 && (
              <optgroup label="Recipe cards">
                {projectOptions.cards.map((ref) => <option key={ref.id} value={ref.id}>{ref.title}</option>)}
              </optgroup>
            )}
          </Select>
          <Select className="field" aria-label="Sort" value={sort} onChange={(event) => setSort(event.target.value as LibrarySort)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="edited">Recently edited</option>
            <option value="az">A to Z</option>
          </Select>
        </div>
      </div>

      {error && (
        <p className="mb-cp-4 rounded-lg border border-[var(--cp-error-border)] bg-[var(--cp-error-soft)] p-cp-3 text-cp-small text-error">{error}</p>
      )}

      <div className="mb-cp-2 flex items-center justify-between gap-cp-3 text-cp-caption text-ink-soft">
        <Checkbox
          label={allVisibleChosen ? "Clear selection" : "Select all"}
          checked={allVisibleChosen}
          onChange={toggleAllVisible}
          disabled={visible.length === 0}
        />
        <span>{visible.length} recipe{visible.length === 1 ? "" : "s"}</span>
      </div>

      {visible.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line-strong px-cp-5 py-cp-5 text-cp-small text-ink-soft">
          No recipes match. Try another word or show all recipes.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--cp-line)] overflow-hidden rounded-xl border border-line bg-card">
          {visible.slice(0, shown).map((row) => {
            const isChosen = selected.has(row.key);
            const where = usedIn(row);
            return (
              <li key={row.key} className={`relative flex items-center gap-cp-3 px-cp-3 py-cp-2 ${isChosen ? "bg-[var(--cp-selected-fill)]" : ""}`}>
                <input
                  type="checkbox"
                  className="h-4 w-4 flex-shrink-0"
                  checked={isChosen}
                  onChange={() => toggle(row.key)}
                  aria-label={`Select ${row.title}`}
                />
                <button
                  type="button"
                  className="flex min-w-0 flex-1 items-center gap-cp-3 text-left"
                  onClick={() => toggle(row.key)}
                  tabIndex={-1}
                >
                  {row.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={row.image}
                      alt=""
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="h-11 w-11 flex-shrink-0 rounded-md object-cover"
                    />
                  ) : (
                    <span className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-md bg-page text-ink-soft" aria-hidden>
                      <BookIcon size={ICON_SIZE.md} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-cp-body font-bold leading-snug">{row.title}</span>
                    <span className="block truncate text-cp-caption text-ink-soft">
                      {[row.sourceHost, where, shortDate(row.addedAt) && `Added ${shortDate(row.addedAt)}`]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                </button>
                {row.projects.length === 0 && row.libraryDocId && (
                  <IconButton tone="danger" aria-label={`Delete ${row.title}`} onClick={() => setPendingDelete(row)}>
                    <TrashIcon size={ICON_SIZE.md} />
                  </IconButton>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {visible.length > shown && (
        <div className="mt-cp-4 flex justify-center">
          <button type="button" className="btn btn-secondary" onClick={() => setShown((count) => count + PAGE_SIZE)}>
            Show more
          </button>
        </div>
      )}

      {chosen.length > 0 && (
        <div className="sticky bottom-cp-4 z-30 mt-cp-5 flex flex-wrap items-center justify-between gap-cp-3 rounded-xl border border-line bg-card p-cp-3 shadow-cp-lg">
          <div className="flex items-center gap-cp-2 text-cp-small font-bold">
            <IconButton aria-label="Clear selection" onClick={() => setSelected(new Set())}>
              <XIcon size={ICON_SIZE.md} />
            </IconButton>
            {chosen.length} selected
          </div>
          <div className="flex flex-wrap gap-cp-2">
            <button type="button" className="btn btn-secondary btn-compact" onClick={() => onStart(chosen, false)}>
              <PrintIcon size={ICON_SIZE.md} />
              Print as recipe cards
            </button>
            <button type="button" className="btn btn-primary btn-compact" onClick={() => onStart(chosen, true)}>
              <BookIcon size={ICON_SIZE.md} />
              Make a cookbook
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete recipe?"
        description={<>“{pendingDelete?.title ?? ""}” will be permanently removed from your recipes.</>}
        confirmLabel="Delete recipe"
        confirmIcon={<TrashIcon size={ICON_SIZE.md} />}
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
