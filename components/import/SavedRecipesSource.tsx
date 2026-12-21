"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import type { PrintProject, QueueItem } from "@/types/recipe";
import { filterImportSummaries, type ImportSummary } from "@/lib/importSummary";
import {
  allSelectableSelected as allSelectableSelectedIn,
  selectableQueueIds,
  toggleSelection,
  toggleSingleSelection,
} from "@/lib/importSelection";
import { buildLibraryRows, copiesOfLibraryRows, normalizeSourceUrl, type LibraryRecipeDoc, type LibraryRow } from "@/lib/recipeLibrary";
import {
  RecipeSourceList,
  type LibraryCommitRef,
  type LibraryCommitResult,
} from "@/components/import/RecipeSourceList";
import { BookIcon } from "@/components/icons";
import { useLocalHistory } from "@/lib/localRecipeHistory";

/**
 * The RecipePrinter tile under Recipe apps: the recipes already in the cook's
 * other saved projects, to use again without importing them. Offered wherever
 * the cook is signed in (Amelia, 2026-11-22), beside CookPilot and Paprika.
 *
 * A recipe added from here is a separate copy (lib/savedRecipeCopies): an edit
 * here never changes the project it came from (Amelia, 2026-11-22).
 *
 * /print provides this context around its Add dialog, so the project being
 * added to is left out of the list and picks go straight into it. Elsewhere
 * there is no context and the picks go the way CookPilot's do.
 */
export interface SavedRecipesSourceConfig {
  /** Null signed out, when the list is this browser's own imports. */
  uid: string | null;
  /** The project being added to, left out of the list. */
  currentProjectId: string;
  /** Adds the copies. Free accounts may pick several here: they are
      previewed, and printing more than one is what asks for Pro. */
  onAdd: (items: QueueItem[]) => number | Promise<number>;
  /** The new cookbook's welcome (components/CookbookWelcomeRecipes.tsx): the
      recipes, and which are ticked, are the welcome's. A tick here is a pick
      straight into the welcome's list below, with no Add of its own (Amelia,
      2026-12-20). */
  picks?: SavedRecipePicks;
}

/** Saved recipes picked by someone else's state: see `SavedRecipesSourceConfig.picks`. */
export interface SavedRecipePicks {
  rows: SavedRecipeRow[];
  /** Already in the book: shown, never ticked. */
  addedIds: Set<string>;
  selectedIds: Set<string>;
  onToggle: (id: string) => void;
  /** Ticks every one of `ids`, or unticks them with `on` false. */
  onToggleAll: (ids: string[], on: boolean) => void;
  loading: boolean;
}

export const SavedRecipesContext = createContext<SavedRecipesSourceConfig | null>(null);

export function useSavedRecipesSource(): SavedRecipesSourceConfig | null {
  return useContext(SavedRecipesContext);
}

/** One recipe in the list: what the list shows, and the library row behind it. */
export interface SavedRecipeRow extends ImportSummary {
  row: LibraryRow;
}
type Row = SavedRecipeRow;

/** A few projects at a time: a cook with many books isn't one burst of reads. */
async function loadProjects(uid: string, ids: string[]): Promise<PrintProject[]> {
  const { loadPrintProject } = await import("@/lib/printProjects");
  const out: PrintProject[] = [];
  for (let index = 0; index < ids.length; index += 4) {
    const batch = await Promise.all(
      ids.slice(index, index + 4).map((id) => loadPrintProject(uid, id).catch(() => null)),
    );
    batch.forEach((project) => project && out.push(project));
  }
  return out;
}

/**
 * The rows "Your recipes" lists for this cook: the account's kept imports and
 * saved projects, or signed out this browser's own imports, one row per recipe
 * (lib/recipeLibrary), less the ones already in `currentProjectId`. Shared by
 * the picker below and the new cookbook's welcome (CookbookWelcomeDialog), so
 * both offer the same recipes.
 *
 * `loading` is the picker's: the saved projects haven't arrived. `settled` is
 * stricter, for a caller that decides something from whether the list is
 * empty: the kept imports have answered too, which can come after.
 */
export function useSavedRecipeRows({
  uid,
  currentProjectId,
  items,
  enabled = true,
}: {
  uid: string | null;
  currentProjectId?: string | null;
  items: QueueItem[];
  /** False reads nothing: for a surface that is mounted before it is shown. */
  enabled?: boolean;
}) {
  const [projects, setProjects] = useState<PrintProject[] | null>(null);
  // The recipes kept from their imports (lib/recipeLibrary), including ones
  // whose project was never saved or was deleted: everything Your recipes
  // lists, so a recipe they imported is always theirs to add again.
  const [kept, setKept] = useState<Array<LibraryRecipeDoc & { id: string }>>([]);
  // Signed out (or not yet moved into the account): this browser's imports.
  const localHistory = useLocalHistory();
  const [error, setError] = useState<string | null>(null);
  // Whether the kept imports have answered (or failed): until then a list
  // that looks empty may only be early.
  const [keptSettled, setKeptSettled] = useState(false);

  useEffect(() => {
    let live = true;
    if (!enabled) return;
    setKeptSettled(false);
    setError(null);
    if (!uid) {
      setKept([]);
      setProjects([]);
      setKeptSettled(true);
      return;
    }
    setProjects(null);
    void (async () => {
      try {
        const { loadPrintProjectSummaries } = await import("@/lib/printProjects");
        const { loadLibraryRecipes } = await import("@/lib/recipeLibrary");
        // Refused (rules without the recipes match) or failed, the saved
        // projects still list.
        void loadLibraryRecipes(uid)
          .then((docs) => live && setKept(docs))
          .catch(() => undefined)
          .finally(() => live && setKeptSettled(true));
        const summaries = await loadPrintProjectSummaries(uid);
        const ids = summaries.filter((summary) => summary.id !== currentProjectId).map((summary) => summary.id);
        const loaded = await loadProjects(uid, ids);
        if (live) setProjects(loaded);
      } catch {
        if (live) {
          setError("We couldn't load your projects. Please try again.");
          setKeptSettled(true);
        }
      }
    })();
    return () => {
      live = false;
    };
  }, [uid, currentProjectId, enabled]);

  // One row per recipe, however many projects or copies it is in, by the same
  // rule as Your recipes on /projects (lib/recipeLibrary).
  const inThisProject = useMemo(
    () =>
      new Set(
        currentProjectId
          ? items.flatMap((item) => {
              const url = normalizeSourceUrl(item.originalUrl ?? item.source);
              return url ? [url] : [];
            })
          : [],
      ),
    [items, currentProjectId],
  );
  const rows = useMemo<Row[]>(
    () =>
      buildLibraryRows(
        [...kept, ...localHistory.filter((entry) => !kept.some((own) => own.id === entry.id))],
        projects ?? [],
      )
        // Not the ones already in the project being added to: it's left out
        // of the projects, and its recipes are also kept as imports.
        .filter((row) => {
          const url = normalizeSourceUrl(row.item.originalUrl ?? row.item.source);
          return !url || !inThisProject.has(url);
        })
        .map((row) => ({
        id: row.key,
        queueId: row.key,
        title: row.title,
        imageURL: row.image,
        searchText: row.searchText,
        row,
      })),
    [projects, kept, localHistory, inThisProject],
  );

  // A recipe already linked into this project is in, and can't be added twice.
  const addedIds = useMemo(() => {
    const linked = new Set(items.flatMap((item) => (item.link ? [item.link.id] : [])));
    return new Set(rows.flatMap((entry) => (entry.row.linkIds.some((id) => linked.has(id)) ? [entry.queueId] : [])));
  }, [items, rows]);

  return { rows, addedIds, error, loading: projects === null && !error, settled: (projects !== null || Boolean(error)) && keptSettled };
}

export function SavedRecipesSource({
  uid,
  currentProjectId,
  onAdd,
  items,
  commitLabel,
  commitRef,
  locked = false,
  singleSelect = false,
  onLockedTap,
  picks,
}: {
  /** Null signed out: the list is this browser's own imports. */
  uid: string | null;
  /** The project being added to, left out of the list, when there is one. */
  currentProjectId?: string | null;
  /** Adds the copies. */
  onAdd: (items: QueueItem[]) => number | Promise<number>;
  items: QueueItem[];
  commitLabel: string;
  commitRef?: LibraryCommitRef;
  /** The same plan limits CookPilot's list has, where they apply. */
  locked?: boolean;
  singleSelect?: boolean;
  onLockedTap?: () => void;
  /** The welcome's picks (`SavedRecipesSourceConfig.picks`): its rows and
      ticks, and no Add. */
  picks?: SavedRecipePicks;
}) {
  const own = useSavedRecipeRows({ uid, currentProjectId, items, enabled: !picks });
  const rows = picks?.rows ?? own.rows;
  const addedIds = picks?.addedIds ?? own.addedIds;
  const loadError = picks ? null : own.error;
  const loading = picks ? picks.loading : own.loading;
  const [commitError, setError] = useState<string | null>(null);
  const error = commitError ?? loadError;
  const [queryText, setQueryText] = useState("");
  const [ownSelectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const selectedIds = picks?.selectedIds ?? ownSelectedIds;
  const [committing, setCommitting] = useState(false);

  const visibleRows = useMemo(() => filterImportSummaries(rows, queryText), [rows, queryText]);
  const allVisibleSelected = allSelectableSelectedIn(visibleRows, addedIds, selectedIds);

  async function handleCommit(): Promise<LibraryCommitResult> {
    if (committing) return false;
    const chosen = rows.filter((row) => selectedIds.has(row.queueId) && !addedIds.has(row.queueId));
    if (chosen.length === 0) return "nothing";
    setCommitting(true);
    setError(null);
    try {
      const copies = copiesOfLibraryRows(chosen.map((entry) => entry.row));
      onAdd(copies);
      setSelectedIds(new Set());
      return true;
    } catch {
      setError("We couldn't add those recipes. Please try again.");
      return false;
    } finally {
      setCommitting(false);
    }
  }

  useEffect(() => {
    if (!commitRef) return;
    commitRef.current = handleCommit;
    return () => {
      commitRef.current = null;
    };
  });

  return (
    <RecipeSourceList
      heading="Your recipes"
      countLabel={!loading ? `(${rows.length})` : undefined}
      summaries={visibleRows}
      showMeta={false}
      addedIds={addedIds}
      selectedIds={selectedIds}
      allSelectableSelected={allVisibleSelected}
      onToggle={(row) => {
        if (addedIds.has(row.queueId)) return;
        if (picks) {
          picks.onToggle(row.queueId);
          return;
        }
        if (locked) {
          onLockedTap?.();
          return;
        }
        setSelectedIds((current) =>
          singleSelect ? toggleSingleSelection(current, row.queueId) : toggleSelection(current, row.queueId),
        );
      }}
      onToggleAll={() => {
        if (picks) {
          picks.onToggleAll(selectableQueueIds(visibleRows, addedIds), !allVisibleSelected);
          return;
        }
        if (locked) return;
        if (allVisibleSelected) {
          const visible = new Set(visibleRows.map((row) => row.queueId));
          setSelectedIds((current) => new Set(Array.from(current).filter((id) => !visible.has(id))));
          return;
        }
        setSelectedIds((current) => new Set(Array.from(current).concat(selectableQueueIds(visibleRows, addedIds))));
      }}
      onCommit={() => void handleCommit()}
      commitLabel={commitLabel}
      hideCommit={Boolean(commitRef || picks)}
      onUpgrade={onLockedTap}
      locked={locked}
      singleSelect={singleSelect}
      committing={committing}
      queryText={queryText}
      onQueryChange={setQueryText}
      searchId="saved-recipe-search"
      searchLabel="Search your recipes"
      loading={loading}
      loadingLabel="Loading your recipes…"
      error={error}
      emptyState={
        <p className="text-cp-caption text-ink-soft">
          {uid
            ? "Recipes in your other saved cookbooks and recipe cards show up here."
            : "Recipes you import on this browser show up here."}
        </p>
      }
      fallbackIcon={BookIcon}
    />
  );
}
