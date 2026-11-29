"use client";

import { useMemo, useState } from "react";
import { IconButton } from "@/components/Controls";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { SearchField } from "@/components/SearchField";
import { SortFilterMenu } from "@/components/SortFilterMenu";
import { RecipeRow } from "@/components/import/RecipeSourceList";
import { BookIcon, ICON_SIZE, PrintIcon, SpinnerIcon, TrashIcon, XIcon } from "@/components/icons";
import {
  visibleLibraryRows,
  type LibraryFilter,
  type LibraryRow,
  type LibrarySort,
} from "@/lib/recipeLibrary";

const PAGE_SIZE = 60;

const SORT_OPTIONS: Array<{ value: LibrarySort; label: string }> = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "edited", label: "Recently edited" },
  { value: "az", label: "A to Z" },
];

function usedIn(row: LibraryRow): string | null {
  if (row.projects.length === 0) return null;
  const [first, ...rest] = row.projects;
  return rest.length === 0 ? `In ${first.title}` : `In ${first.title} and ${rest.length} more`;
}

/**
 * Your recipes: the recipe pickers' own rows and grid (`RecipeRow`,
 * `.import-recipe-list`), the organizer's search field and Sort and filter
 * menu. Tick recipes to start a cookbook or recipe cards from them (separate
 * copies, see lib/recipeLibrary), or delete ones that are in no project.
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
  onDelete: (rows: LibraryRow[]) => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<LibrarySort>("newest");
  const [filter, setFilter] = useState<LibraryFilter>("all");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [shown, setShown] = useState(PAGE_SIZE);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const filterOptions = useMemo(() => {
    const seen = new Map<string, { id: string; title: string; cookbook: boolean }>();
    rows.forEach((row) => row.projects.forEach((ref) => seen.set(ref.id, ref)));
    const projects = Array.from(seen.values()).sort(
      (a, b) => Number(b.cookbook) - Number(a.cookbook) || a.title.localeCompare(b.title),
    );
    return [
      { value: "all", label: "All recipes" },
      { value: "loose", label: "Not in a project" },
      ...projects.map((ref) => ({ value: ref.id, label: ref.title })),
    ];
  }, [rows]);

  const visible = useMemo(() => visibleLibraryRows(rows, { query, filter, sort }), [rows, query, filter, sort]);
  const chosen = useMemo(() => rows.filter((row) => selected.has(row.key)), [rows, selected]);
  const deletable = chosen.filter((row) => row.projects.length === 0 && row.libraryDocId);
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
    setDeleting(true);
    try {
      await onDelete(deletable);
      setSelected((current) => {
        const next = new Set(current);
        deletable.forEach((row) => next.delete(row.key));
        return next;
      });
      setConfirmingDelete(false);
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
      <EmptyState
        title="We couldn’t load your recipes"
        description={error}
        action={<button type="button" className="btn btn-secondary" onClick={onRetry}>Try again</button>}
      />
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<BookIcon size={28} />}
        title="No recipes yet"
        description="Every recipe you import shows up here, so you can use it again anytime."
      />
    );
  }

  return (
    <div className="flex flex-col gap-cp-4">
      <div className="flex items-center gap-cp-2">
        <SearchField
          className="flex-1"
          placeholder="Search by name, ingredient or site"
          label="Search your recipes"
          value={query}
          onChange={(next) => {
            setQuery(next);
            setShown(PAGE_SIZE);
          }}
        />
        <SortFilterMenu
          label="Sort and filter recipes"
          sections={[
            { heading: "Sort", options: SORT_OPTIONS, value: sort, onChange: setSort },
            {
              heading: "Show",
              options: filterOptions,
              value: filter,
              onChange: (next: LibraryFilter) => {
                setFilter(next);
                setShown(PAGE_SIZE);
              },
            },
          ]}
        />
      </div>

      {error && <p className="field-error" role="alert">{error}</p>}

      <div className="flex items-center justify-between gap-cp-3">
        <h2 className="field-label mb-0">
          {visible.length} recipe{visible.length === 1 ? "" : "s"}
        </h2>
        <div className="flex flex-shrink-0 items-center gap-cp-2">
          {chosen.length > 0 && (
            <span className="text-cp-caption font-bold text-ink" role="status">{chosen.length} selected</span>
          )}
          {visible.length > 0 && (
            <button type="button" className="btn-ghost btn-compact" onClick={toggleAllVisible}>
              {allVisibleChosen ? "Clear selection" : "Select all"}
            </button>
          )}
        </div>
      </div>

      {visible.length === 0 ? (
        <EmptyState title="No matches" description="Try a different name, ingredient or site." />
      ) : (
        <ul className="import-recipe-list">
          {visible.slice(0, shown).map((row) => (
            <li key={row.key}>
              <RecipeRow
                summary={{
                  id: row.key,
                  queueId: row.key,
                  title: row.title,
                  imageURL: row.image,
                  searchText: row.searchText,
                }}
                meta={[row.sourceHost, usedIn(row)].filter(Boolean).join(" · ") || "Added by you"}
                thumbnail
                showMeta
                added={false}
                selected={selected.has(row.key)}
                locked={false}
                singleSelect={false}
                fallbackIcon={BookIcon}
                onToggle={() => toggle(row.key)}
              />
            </li>
          ))}
        </ul>
      )}

      {visible.length > shown && (
        <div className="flex justify-center">
          <button type="button" className="btn btn-secondary btn-compact" onClick={() => setShown((count) => count + PAGE_SIZE)}>
            Show more
          </button>
        </div>
      )}

      {chosen.length > 0 && (
        <div className="sticky bottom-cp-4 z-30 flex flex-wrap items-center justify-between gap-cp-3 rounded-xl border border-line bg-card p-cp-3 shadow-cp-lg">
          <div className="flex items-center gap-cp-2 text-cp-small font-bold">
            <IconButton aria-label="Clear selection" onClick={() => setSelected(new Set())}>
              <XIcon size={ICON_SIZE.md} />
            </IconButton>
            {chosen.length} selected
          </div>
          <div className="flex flex-wrap gap-cp-2">
            {deletable.length > 0 && (
              <button type="button" className="btn-ghost btn-ghost--danger btn-compact" onClick={() => setConfirmingDelete(true)}>
                <TrashIcon size={ICON_SIZE.md} />
                Delete
              </button>
            )}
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
        open={confirmingDelete}
        title={deletable.length === 1 ? "Delete recipe?" : `Delete ${deletable.length} recipes?`}
        description={
          deletable.length === chosen.length
            ? `${deletable.length === 1 ? "It" : "They"}’ll be permanently removed from your recipes.`
            : "Only the ones in no project are deleted. Recipes in a project stay with it."
        }
        confirmLabel="Delete"
        confirmIcon={<TrashIcon size={ICON_SIZE.md} />}
        busy={deleting}
        onCancel={() => setConfirmingDelete(false)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
