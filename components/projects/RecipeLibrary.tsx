"use client";

import { useMemo, useState } from "react";
import { IconButton } from "@/components/Controls";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { SearchField } from "@/components/SearchField";
import { MenuChoiceButton } from "@/components/MenuChoiceButton";
import {
  BookIcon,
  CheckIcon,
  FilterIcon,
  ICON_SIZE,
  PrintIcon,
  SortIcon,
  SpinnerIcon,
  TrashIcon,
  XIcon,
} from "@/components/icons";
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
 * Your recipes, as a list: one line per recipe, which stays readable at
 * hundreds. Search, Sort and Filter above it; tick recipes to start a
 * cookbook or recipe cards from them (separate copies, see lib/recipeLibrary).
 * Any recipe can be deleted from here; one that is also in a project stays in
 * the project (`removeLibraryRows`).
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
  /** The rows a Delete is asking about: one row's own button, or the selection. */
  const [pendingDelete, setPendingDelete] = useState<LibraryRow[] | null>(null);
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
        pendingDelete.forEach((row) => next.delete(row.key));
        return next;
      });
      setPendingDelete(null);
    } finally {
      setDeleting(false);
    }
  }

  const deleteInProjects = (pendingDelete ?? []).filter((row) => row.projects.length > 0);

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
        <MenuChoiceButton
          label="Sort recipes"
          icon={<SortIcon size={ICON_SIZE.md} />}
          sections={[{ options: SORT_OPTIONS, value: sort, onChange: setSort }]}
        />
        <MenuChoiceButton
          label="Filter recipes"
          icon={<FilterIcon size={ICON_SIZE.md} />}
          sections={[{
            options: filterOptions,
            value: filter,
            onChange: (next: LibraryFilter) => {
              setFilter(next);
              setShown(PAGE_SIZE);
            },
          }]}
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
        <ul className="divide-y divide-[var(--cp-line)] overflow-hidden rounded-xl border border-line bg-card">
          {visible.slice(0, shown).map((row) => {
            const isChosen = selected.has(row.key);
            const meta = [row.sourceHost, usedIn(row), shortDate(row.addedAt) && `Added ${shortDate(row.addedAt)}`]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={row.key}
                className={`flex items-center gap-cp-2 pr-cp-2 transition-colors ${
                  isChosen ? "bg-[var(--cp-selected-fill)]" : "hover:bg-page"
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={isChosen}
                  aria-label={`Select ${row.title}`}
                  className="flex min-w-0 flex-1 items-center gap-cp-3 py-cp-2 pl-cp-3 text-left"
                  onClick={() => toggle(row.key)}
                >
                  {/* The recipe pickers' tickbox (RecipeRow). */}
                  <span
                    aria-hidden
                    className={`grid h-6 w-6 flex-shrink-0 place-items-center rounded-md border transition-colors ${
                      isChosen
                        ? "border-[var(--cp-selected-border)] bg-[var(--cp-selected-border)] text-card"
                        : "border-line-strong bg-card"
                    }`}
                  >
                    {isChosen && <CheckIcon size={ICON_SIZE.sm} />}
                  </span>
                  {row.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={row.image}
                      alt=""
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      className="h-11 w-11 flex-shrink-0 rounded-lg object-cover"
                    />
                  ) : (
                    <span className="grid h-11 w-11 flex-shrink-0 place-items-center rounded-lg bg-page text-ink-soft" aria-hidden>
                      <BookIcon size={ICON_SIZE.md} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-cp-body font-bold leading-snug text-ink">{row.title}</span>
                    {meta && <span className="block truncate text-cp-caption text-ink-soft">{meta}</span>}
                  </span>
                </button>
                <IconButton tone="danger" aria-label={`Delete ${row.title}`} onClick={() => setPendingDelete([row])}>
                  <TrashIcon size={ICON_SIZE.md} />
                </IconButton>
              </li>
            );
          })}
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
            <button type="button" className="btn-ghost btn-ghost--danger btn-compact" onClick={() => setPendingDelete(chosen)}>
              <TrashIcon size={ICON_SIZE.md} />
              Delete
            </button>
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
        title={
          pendingDelete?.length === 1
            ? `Delete “${pendingDelete[0].title}”?`
            : `Delete ${pendingDelete?.length ?? 0} recipes?`
        }
        description={
          deleteInProjects.length === 0
            ? `${pendingDelete?.length === 1 ? "It" : "They"}’ll be permanently removed from your recipes.`
            : deleteInProjects.length === 1 && pendingDelete?.length === 1
              ? `It’s removed from your recipes. It stays in ${deleteInProjects[0].projects.map((ref) => ref.title).join(" and ")}, where you can edit or remove it.`
              : "They’re removed from your recipes. Any that are in a project stay there, where you can edit or remove them."
        }
        confirmLabel="Delete"
        confirmIcon={<TrashIcon size={ICON_SIZE.md} />}
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
