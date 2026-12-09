"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { IconButton } from "@/components/Controls";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { SearchField } from "@/components/SearchField";
import { MenuChoiceButton } from "@/components/MenuChoiceButton";
import { DataTable, type DataTableColumn } from "@/components/DataTable";
import {
  BookIcon,
  FilterIcon,
  ICON_SIZE,
  MoreHorizontalIcon,
  PrintIcon,
  SortIcon,
  SpinnerIcon,
  TrashIcon,
} from "@/components/icons";
import {
  visibleLibraryRows,
  type LibraryFilter,
  type LibraryRow,
  type LibrarySort,
} from "@/lib/recipeLibrary";

/** Rows drawn at first, and added each time the list nears its end. */
const PAGE_SIZE = 50;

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

/** The page the recipe came from, when it is one a browser can open. */
function sourceLink(row: LibraryRow): string | null {
  const url = row.recipe.sourceUrl || row.item.originalUrl;
  return url && /^https?:\/\//i.test(url) ? url : null;
}

const COLUMNS: Array<DataTableColumn<LibraryRow>> = [
  {
    id: "name",
    header: "Name",
    pinned: true,
    cell: (row) => {
      const link = sourceLink(row);
      return (
        <div className="flex min-w-0 items-center gap-cp-2 sm:gap-cp-3">
          {row.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={row.image}
              alt=""
              referrerPolicy="no-referrer"
              loading="lazy"
              className="h-8 w-8 flex-shrink-0 rounded-lg object-cover sm:h-10 sm:w-10"
            />
          ) : (
            <span className="grid h-8 w-8 flex-shrink-0 place-items-center rounded-lg bg-page text-ink-soft sm:h-10 sm:w-10" aria-hidden>
              <BookIcon size={ICON_SIZE.md} />
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-cp-small font-bold leading-snug text-ink sm:text-cp-body">{row.title}</p>
            {link && (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="block truncate text-cp-caption text-ink-soft underline-offset-2 hover:text-ink hover:underline"
              >
                {row.sourceHost ?? link}
              </a>
            )}
          </div>
        </div>
      );
    },
  },
  {
    id: "project",
    header: "Project",
    width: "220px",
    phoneWidth: "150px",
    cell: (row) => {
      if (row.projects.length === 0) return <span className="text-ink-soft">Not in a project</span>;
      const [first, ...rest] = row.projects;
      return (
        <span className="block truncate" title={row.projects.map((ref) => ref.title).join(", ")}>
          {/* Opens the project. Plain text at rest; the colour and underline
              on hover or press say it's a link. */}
          <Link
            href={`/print?project=${encodeURIComponent(first.id)}`}
            className="rounded-sm text-ink underline-offset-2 hover:text-accent-ink hover:underline active:text-accent-ink active:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cp-accent)]"
          >
            {first.title}
          </Link>
          {rest.length > 0 && <span className="text-ink-soft"> and {rest.length} more</span>}
        </span>
      );
    },
  },
  {
    id: "added",
    header: "Date added",
    width: "140px",
    phoneWidth: "112px",
    className: "whitespace-nowrap text-ink-soft",
    cell: (row) => shortDate(row.addedAt),
  },
];

/**
 * Your recipes, as a table (components/DataTable): one row per recipe, which
 * stays readable at hundreds. Search, Sort and Filter above it; tick recipes to start a
 * cookbook or recipe cards from them (separate copies, see lib/recipeLibrary),
 * or delete them from the selection bar. One that is also in a project stays
 * in the project (`removeLibraryRows`).
 */
export function RecipeLibrary({
  rows,
  loading,
  loadingMore = false,
  error,
  onRetry,
  onStart,
  onDelete,
}: {
  rows: LibraryRow[];
  loading: boolean;
  /** The rest of the projects are still being read. */
  loadingMore?: boolean;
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
  /** The selection a Delete is asking about. */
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

  // Infinite scroll: more rows join as the end of the list nears.
  const endRef = useRef<HTMLDivElement | null>(null);
  const hasMore = visible.length > shown;
  useEffect(() => {
    const end = endRef.current;
    if (!end || !hasMore) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setShown((count) => count + PAGE_SIZE);
      },
      { rootMargin: "0px 0px 800px 0px" },
    );
    observer.observe(end);
    return () => observer.disconnect();
  }, [hasMore, shown]);

  function toggle(key: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }

  /** The header checkbox: clears a selection, or selects every match. */
  function toggleAllVisible() {
    setSelected((current) => (current.size > 0 ? new Set() : new Set(visible.map((row) => row.key))));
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
          sections={[{
            options: SORT_OPTIONS,
            value: sort,
            onChange: (next: LibrarySort) => {
              setSort(next);
              setShown(PAGE_SIZE);
            },
          }]}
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

      {visible.length === 0 ? (
        <EmptyState title="No matches" description="Try a different name, ingredient or site." />
      ) : (
        <DataTable
          label={`Your recipes, ${visible.length}`}
          rows={visible.slice(0, shown)}
          rowKey={(row) => row.key}
          columns={COLUMNS}
          selection={{
            selected,
            onToggle: toggle,
            onToggleAll: toggleAllVisible,
            rowLabel: (row) => `Select ${row.title}`,
          }}
          stickyHeader
          minWidth="480px"
          bleedOnPhone
          selectionActions={
            <>
              <button type="button" className="btn btn-primary btn-compact" onClick={() => onStart(chosen, true)}>
                <BookIcon size={ICON_SIZE.md} />
                <span className="data-table__label-long">Make a cookbook</span>
                <span className="data-table__label-short">Cookbook</span>
              </button>
              <button type="button" className="btn btn-secondary btn-compact" onClick={() => onStart(chosen, false)}>
                <PrintIcon size={ICON_SIZE.md} />
                <span className="data-table__label-long">Print as recipe cards</span>
                <span className="data-table__label-short">Recipe cards</span>
              </button>
              <SelectionOverflow onDelete={() => setPendingDelete(chosen)} />
            </>
          }
        />
      )}

      {hasMore && <div ref={endRef} aria-hidden className="h-px" />}
      {loadingMore && !hasMore && (
        <div className="recipe-loading-state">
          <SpinnerIcon size={ICON_SIZE.md} />
          <span>Loading more recipes…</span>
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

/** The selection's less common actions, behind a "⋯": Delete. */
function SelectionOverflow({ onDelete }: { onDelete: () => void }) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  return (
    <>
      <IconButton
        ref={anchorRef}
        aria-label="More actions"
        title="More actions"
        aria-haspopup="menu"
        aria-expanded={open}
        selected={open}
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        <MoreHorizontalIcon size={ICON_SIZE.md} />
      </IconButton>
      {open && (
        <AnchoredMenu anchorRef={anchorRef} onClose={() => setOpen(false)} label="More actions">
          <button
            type="button"
            role="menuitem"
            className="cp-menu__item cp-menu__item--danger"
            onClick={() => {
              setOpen(false);
              onDelete();
            }}
          >
            <TrashIcon size={ICON_SIZE.md} />
            Delete
          </button>
        </AnchoredMenu>
      )}
    </>
  );
}
