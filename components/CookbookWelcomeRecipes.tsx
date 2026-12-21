"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ImportTab, QueueItem } from "@/types/recipe";
import { ImportPanel } from "@/components/ImportPanel";
import type { PrimaryImportSource } from "@/components/import/RecipeAppsPanel";
import { RecipeSourceList } from "@/components/import/RecipeSourceList";
import { SavedRecipesContext, useSavedRecipeRows, type SavedRecipesSourceConfig } from "@/components/import/SavedRecipesSource";
import { LibraryPicksContext, type LibraryPick, type LibraryPicks } from "@/components/import/libraryPicks";
import { BookIcon, CheckIcon, ChevronDownIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";
import { filterImportSummaries, type ImportSummary } from "@/lib/importSummary";
import { copiesOfLibraryRows } from "@/lib/recipeLibrary";
import { isRecipeEntry } from "@/lib/bookPages";
import { track } from "@/lib/analytics";
import {
  chosenIds,
  pickedIds,
  setAllIn,
  toggleIn,
  welcomeRecipeStep,
  type WelcomeRecipeStep,
} from "@/lib/welcomeRecipes";

/**
 * What the welcome's last step needs from the page: the book it is filling and
 * the same ways in the Add dialog has (app/print/features/add/AddRecipePane),
 * so an import here is an import there, limits, duplicate checks and all.
 */
export interface WelcomeRecipesConfig {
  /** Null signed out: saved recipes are this browser's own imports. */
  uid: string | null;
  /** Sign-in has settled, so a signed-in cook's saved recipes can be read. */
  authReady: boolean;
  /** The new book, left out of the saved recipes. */
  currentProjectId: string | null;
  /** The book's own items: what is in it, and what is still importing. */
  items: QueueItem[];
  /** Adds copies of saved recipes. Copies are never counted as imports, and an
      edit to one never reaches the recipe it came from. Answers how many went in. */
  onAddSaved: (copies: QueueItem[]) => Promise<number>;
  onAddUrl: (url: string) => void;
  onAddImageFiles: (files: File[], label: string) => void;
  onAddText: (text: string) => void;
  onAddReadyRecipes: (recipes: QueueItem[]) => number | Promise<number>;
  /** How many more recipes an unbought book's free preview can take, or null
      when nothing caps it (lib/cookbookFreeSize). */
  bookRoom?: number | null;
  /** Takes recipes imported on this step back out of the book: the ones the
      cook unticked before Create cookbook. They stay saved. */
  onRemove: (ids: string[]) => void;
  lastSource: ImportTab;
  onSourceUsed: (source: ImportTab) => void;
  /** The Apps tab's RecipePrinter tile, as the Add dialog has it. */
  savedSource: SavedRecipesSourceConfig | null;
  /** Opens on this app's export, with the other ways in under it (see
      ImportPanel's own `primarySource`): a book started from the Paprika
      cookbook page. */
  primarySource?: PrimaryImportSource;
}

/** How the step ended, for the page and `cookbook_onboarding_*`. */
export type WelcomeRecipesOutcome =
  | { via: "created"; recipeStep: WelcomeRecipeVersion; savedCount: number; picked: number; kept: number }
  | { via: "skip"; recipeStep: WelcomeRecipeVersion; savedCount: number; imported: number };

/** Which cook reached the step: one with saved recipes ("pick") or not yet. */
export type WelcomeRecipeVersion = Exclude<WelcomeRecipeStep, "loading">;

/** Reads the recipes picked from apps, a few at a time; throws if any one
    can't be read, so Create cookbook adds all of them or none. */
async function readPicks(picks: LibraryPick[]): Promise<QueueItem[]> {
  const out: QueueItem[] = [];
  for (let index = 0; index < picks.length; index += 4) {
    out.push(...(await Promise.all(picks.slice(index, index + 4).map((pick) => pick.read()))));
  }
  return out;
}

/** Past this many recipes the list gets a search box. */
const SEARCH_FROM = 8;

/**
 * The welcome's last step, "Let's add your recipes" (Amelia, 2026-12-16): the
 * import panel, and under it every recipe the book will start with, behind
 * "N recipes selected". Whatever they import here is listed ticked. Recipes
 * they imported before start unticked: a cook who wants them picks them in
 * the Apps tab's RecipePrinter tile, and the picked ones join the list
 * (Amelia, 2026-12-21).
 * Nothing is the book's until Create cookbook: the picked saved recipes go in
 * as copies then, the recipes picked in the Paprika and CookPilot lists are
 * read from their apps then (Amelia, 2026-12-21), and the unticked imports come back out (an import runs as
 * it's asked for, limits and duplicates and all, so it reaches the book at
 * once). Closing the welcome leaves every import in: an import is never thrown
 * away unasked.
 *
 * Its state lives here rather than inside the dialog's panel, so it survives
 * the welcome stepping aside for a dialog an import opens (a link that found
 * several recipes, the upgrade dialog) and coming back.
 *
 * `active` is the welcome being open; `shown` is this step on screen.
 */
export function useWelcomeRecipes({
  config,
  active,
  shown,
  shownVia,
  onDone,
}: {
  config?: WelcomeRecipesConfig;
  active: boolean;
  shown: boolean;
  /** How the cook reached the step, for `cookbook_tour_step`. */
  shownVia: "next" | "swipe" | "key";
  onDone: (outcome: WelcomeRecipesOutcome) => void;
}) {
  const items = useMemo(() => config?.items ?? [], [config?.items]);
  const { rows: allRows, addedIds, error, settled } = useSavedRecipeRows({
    uid: config?.uid ?? null,
    currentProjectId: config?.currentProjectId ?? null,
    items,
    // Read from the first step on, so the list is usually ready by the last,
    // and not before sign-in has said whose recipes to read.
    enabled: active && Boolean(config?.authReady),
  });
  // The saved recipes on offer are the ones there as the welcome first read
  // them. Every import is kept as a saved recipe too (lib/recipeLibrary), so
  // one made on this step would otherwise be offered again beside itself, and
  // go in twice.
  const [offered, setOffered] = useState<ReadonlySet<string> | null>(null);
  const ready = settled || Boolean(error);
  useEffect(() => {
    if (offered !== null || !ready || !config?.authReady) return;
    setOffered(new Set(allRows.map((row) => row.queueId)));
  }, [offered, ready, allRows, config?.authReady]);
  const rows = useMemo(() => (offered ? allRows.filter((row) => offered.has(row.queueId)) : []), [allRows, offered]);
  const decided = welcomeRecipeStep({
    authReady: Boolean(config?.authReady),
    settled: settled && offered !== null,
    failed: Boolean(error),
    savedCount: rows.length,
  });
  // Which cook this is, fixed the first time it's known on this step, for the
  // reports.
  const [version, setVersion] = useState<WelcomeRecipeVersion | null>(null);
  // Saved recipes the cook picked (none to start with), and imports they
  // unticked (an import starts ticked, a late one too).
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [importsUnticked, setImportsUnticked] = useState<Set<string>>(() => new Set());
  // Recipes picked in the Paprika and CookPilot lists, read from their apps
  // at Create cookbook, as the tile's picks are added then (libraryPicks).
  const [appPicks, setAppPicks] = useState<Map<string, LibraryPick>>(() => new Map());
  const [expanded, setExpanded] = useState(false);
  const [queryText, setQueryText] = useState("");
  const [committing, setCommitting] = useState(false);
  const [commitError, setCommitError] = useState<string | null>(null);
  const finished = useRef(false);
  // Set in the same tick as the press, so a second press before the busy
  // state draws is still refused.
  const adding = useRef(false);

  // Every opening is a new welcome.
  useEffect(() => {
    if (!active) return;
    setVersion(null);
    setOffered(null);
    setPicked(new Set());
    setImportsUnticked(new Set());
    setAppPicks(new Map());
    setExpanded(false);
    setQueryText("");
    setCommitError(null);
    finished.current = false;
  }, [active]);

  useEffect(() => {
    if (!shown || version !== null || decided === "loading") return;
    setVersion(decided);
    track("cookbook_tour_step", {
      step: 3,
      via: shownVia,
      recipeStep: decided,
      ...(decided === "pick" ? { savedCount: rows.length } : {}),
    });
  }, [shown, version, decided, rows.length, shownVia]);

  // What has come in on this step: the new book's own recipes, newest first.
  // A failed import keeps its card in the book, where it can be tried again,
  // and isn't one of the recipes to start with.
  const imports = items.filter(isRecipeEntry).filter((item) => item.status !== "error");
  const newestImports = [...imports].reverse();
  const importIds = newestImports.map((item) => item.id);
  const importIdSet = new Set(importIds);
  const importSummaries: ImportSummary[] = newestImports.map((item) => ({
    id: item.id,
    queueId: item.id,
    title: item.status === "parsing" ? `Importing ${item.title || item.source}…` : item.title,
    imageURL: item.status === "ready" ? item.recipe?.image : undefined,
    searchText: item.title,
  }));
  const NONE = useMemo(() => new Set<string>(), []);
  const savedIds = rows.map((row) => row.queueId);
  const savedChosen = pickedIds(savedIds, picked, addedIds);
  const importsKept = chosenIds(importIds, importsUnticked, NONE);
  const savedChosenSet = new Set(savedChosen);
  // One already in the book (imported another way meanwhile) isn't a pick.
  const appChosen = Array.from(appPicks.values()).filter((pick) => !addedIds.has(pick.summary.queueId));
  const appChosenIds = appChosen.map((pick) => pick.summary.queueId);
  const selected = new Set([...savedChosen, ...importsKept, ...appChosenIds]);
  const total = savedChosen.length + importsKept.length + appChosen.length;
  // Saved recipes are picked in the RecipePrinter tile, none to start with;
  // only the picked ones are listed here, so unticking one in the tile takes
  // it out of this list (Amelia, 2026-12-20).
  const everything = [
    ...importSummaries,
    ...appChosen.map((pick) => pick.summary),
    ...rows.filter((row) => savedChosenSet.has(row.queueId)),
  ];
  const visible = filterImportSummaries(everything, queryText);
  const visibleIds = visible.map((row) => row.queueId);
  const allVisibleChosen = visibleIds.filter((id) => !addedIds.has(id)).every((id) => selected.has(id));
  const latest = items.filter(isRecipeEntry).at(-1);
  const recipeStep: WelcomeRecipeVersion = version ?? (decided === "pick" ? "pick" : "import");

  function finish(outcome: WelcomeRecipesOutcome) {
    if (finished.current) return;
    finished.current = true;
    onDone(outcome);
  }

  /** Once only: a second press, or Back and here again, never adds twice. */
  async function createCookbook() {
    if (!config || adding.current || finished.current) return;
    const leaving = importIds.filter((id) => importsUnticked.has(id));
    const chosenRows = rows.filter((row) => savedChosen.includes(row.queueId));
    if (chosenRows.length === 0 && appChosen.length === 0) {
      if (leaving.length > 0) config.onRemove(leaving);
      finish(
        importsKept.length === 0
          ? { via: "skip", recipeStep, savedCount: rows.length, imported: importIds.length }
          : { via: "created", recipeStep, savedCount: rows.length, picked: 0, kept: importsKept.length },
      );
      return;
    }
    adding.current = true;
    setCommitting(true);
    setCommitError(null);
    try {
      // The app picks are read first: if one can't be, nothing has moved and
      // Create cookbook tries them all again.
      const fromApps = await readPicks(appChosen);
      const added = chosenRows.length > 0 ? await config.onAddSaved(copiesOfLibraryRows(chosenRows.map((entry) => entry.row))) : 0;
      const addedFromApps = fromApps.length > 0 ? await handlers!.onAddReadyRecipes(fromApps) : 0;
      // Only once the picked recipes are in: if that fails, nothing has moved.
      if (leaving.length > 0) config.onRemove(leaving);
      finish({ via: "created", recipeStep, savedCount: rows.length, picked: added + addedFromApps, kept: importsKept.length });
    } catch {
      setCommitError("We couldn't add those recipes. Please try again.");
    } finally {
      adding.current = false;
      setCommitting(false);
    }
  }

  function toggle(id: string) {
    if (appPicks.has(id)) dropAppPicks([id]);
    else if (importIdSet.has(id)) setImportsUnticked((current) => toggleIn(current, id));
    else if (!addedIds.has(id)) setPicked((current) => toggleIn(current, id));
  }

  function toggleAll() {
    // One answer for both kinds: all on unless every one already is.
    const untick = allVisibleChosen;
    // Listed only while picked, so these only ever come off.
    if (untick) dropAppPicks(visibleIds.filter((id) => appPicks.has(id)));
    setImportsUnticked((current) => setAllIn(current, visibleIds.filter((id) => importIdSet.has(id)), NONE, untick));
    setPicked((current) => setAllIn(current, visibleIds.filter((id) => !importIdSet.has(id)), addedIds, !untick));
  }

  function dropAppPicks(ids: string[]) {
    setAppPicks((current) => {
      const next = new Map(current);
      ids.forEach((id) => next.delete(id));
      return next;
    });
  }

  /** The RecipePrinter tile, picking into this step rather than adding
      (components/import/SavedRecipesSource.tsx `picks`). */
  const savedSource: SavedRecipesSourceConfig | null = config?.savedSource
    ? {
        ...config.savedSource,
        picks: {
          rows,
          addedIds,
          selectedIds: savedChosenSet,
          onToggle: (id) => {
            if (!addedIds.has(id)) setPicked((current) => toggleIn(current, id));
          },
          onToggleAll: (ids, on) => setPicked((current) => setAllIn(current, ids, addedIds, on)),
          loading: offered === null,
        },
      }
    : null;

  /** The Paprika and CookPilot lists, picking into this step (libraryPicks). */
  const libraryPicks: LibraryPicks = {
    selectedIds: new Set(appChosenIds),
    setPicked: (picks, on) =>
      setAppPicks((current) => {
        const next = new Map(current);
        picks.forEach((pick) => (on ? next.set(pick.summary.queueId, pick) : next.delete(pick.summary.queueId)));
        return next;
      }),
  };

  /* Which way in, for `recipe_import_submitted`, the same as the Add dialog. */
  const handlers = config && {
    onAddUrl: (url: string) => {
      track("recipe_import_submitted", { surface: "welcome", source: "url" });
      config.onSourceUsed("url");
      config.onAddUrl(url);
    },
    onAddImageFiles: (files: File[], label: string) => {
      track("recipe_import_submitted", { surface: "welcome", source: "image" });
      config.onSourceUsed("image");
      config.onAddImageFiles(files, label);
    },
    onAddText: (text: string) => {
      track("recipe_import_submitted", { surface: "welcome", source: "text" });
      config.onSourceUsed("text");
      config.onAddText(text);
    },
    onAddReadyRecipes: (recipes: QueueItem[]) => {
      if (recipes.length > 0) {
        track("recipe_import_submitted", { surface: "welcome", source: recipes[0]!.method });
        config.onSourceUsed("apps");
      }
      return config.onAddReadyRecipes(recipes);
    },
  };

  function renderWords() {
    return {
      title: "Let's add your recipes",
      body: "Add recipes to get started. You can always add or remove them later.",
    };
  }

  function renderLatest() {
    // Always there, empty until the first import, so the step doesn't grow
    // as it lands (and screen readers hear each one).
    if (!latest) return <p className="cookbook-tour__added" role="status" />;
    if (latest.status === "parsing") {
      return (
        <p className="cookbook-tour__added" role="status">
          <SpinnerIcon size={ICON_SIZE.sm} />
          Importing your recipe…
        </p>
      );
    }
    if (latest.status === "error") {
      return (
        <p className="cookbook-tour__added cookbook-tour__added--failed" role="status">
          We couldn&rsquo;t import that recipe.
        </p>
      );
    }
    return (
      <p className="cookbook-tour__added" role="status">
        <CheckIcon size={ICON_SIZE.sm} />
        {latest.title} added
      </p>
    );
  }

  function renderSelected() {
    if (everything.length === 0) {
      if (decided !== "loading") {
        // Where the recipes will be, the same size, so the first import
        // fills it rather than pushing the dialog taller.
        return (
          <div className="cookbook-tour__picked cookbook-tour__picked--empty">
            <span className="cookbook-tour__picked-icon" aria-hidden>
              <BookIcon size={ICON_SIZE.md} />
            </span>
            Recipes you add will show up here.
          </div>
        );
      }
      return (
        <div className="cookbook-tour__picked cookbook-tour__picked--loading" role="status">
          <SpinnerIcon size={ICON_SIZE.md} />
          Finding your recipes…
        </div>
      );
    }
    // Which kind is which only matters with both on offer: a cook with no
    // saved recipes has only what they've just imported.
    const parts =
      rows.length === 0
        ? []
        : [
            savedChosen.length > 0 ? `${savedChosen.length} imported before` : null,
            importsKept.length > 0 ? `${importsKept.length} newly imported` : null,
            appChosen.length > 0 ? `${appChosen.length} from apps` : null,
          ].filter(Boolean);
    return (
      <div className="cookbook-tour__picked">
        <button
          type="button"
          className="cookbook-tour__picked-head"
          aria-expanded={expanded}
          aria-controls="welcome-picked-list"
          onClick={() => setExpanded((open) => !open)}
        >
          <span className="cookbook-tour__picked-icon" aria-hidden>
            <BookIcon size={ICON_SIZE.md} />
          </span>
          <span className="cookbook-tour__picked-text">
            <strong>{total === 0 ? "No recipes selected" : total === 1 ? "1 recipe selected" : `${total} recipes selected`}</strong>
            {parts.length > 0 && <span>{parts.join(" · ")}</span>}
          </span>
          <span className="cookbook-tour__picked-toggle">
            {expanded ? "Hide recipes" : "View recipes"}
            <ChevronDownIcon size={ICON_SIZE.md} />
          </span>
        </button>
        {expanded && (
          <div id="welcome-picked-list" className="cookbook-tour__picked-list">
            <RecipeSourceList
              heading="Your recipes"
              countLabel={`(${everything.length})`}
              summaries={visible}
              showMeta={false}
              addedIds={addedIds}
              selectedIds={selected}
              allSelectableSelected={allVisibleChosen}
              onToggle={(row) => toggle(row.queueId)}
              onToggleAll={toggleAll}
              onCommit={() => void createCookbook()}
              commitLabel=""
              hideCommit
              committing={committing}
              queryText={queryText}
              onQueryChange={setQueryText}
              searchable={everything.length > SEARCH_FROM}
              searchId="welcome-recipe-search"
              searchLabel="Search your recipes"
              fallbackIcon={BookIcon}
            />
          </div>
        )}
      </div>
    );
  }

  function renderBody() {
    if (!config) return null;
    return (
      <div className="cookbook-tour__recipes">
        <SavedRecipesContext.Provider value={savedSource}>
          <LibraryPicksContext.Provider value={libraryPicks}>
            <ImportPanel
              items={config.items}
              initialMode={config.primarySource ? "apps" : config.lastSource}
              primarySource={config.primarySource}
              showAllModes
              // The step's own words introduce it; a cursor in the field would
              // pull a phone's keyboard over them.
              autoFocusUrl={false}
              // Until a recipe is chosen, adding one is the thing to do; then
              // Create cookbook is (Amelia, 2026-12-16: empty books don't sell).
              submitVariant={total > 0 ? "secondary" : "primary"}
              homeSpacing
              // A book takes several recipes from an app, up to its free size,
              // whatever the cook's plan says about cards.
              librarySingleSelect={false}
              bookRoom={config.bookRoom ?? null}
              {...handlers!}
            />
          </LibraryPicksContext.Provider>
        </SavedRecipesContext.Provider>
        {renderLatest()}
        {renderSelected()}
        {commitError && (
          <p className="field-error mt-cp-3" role="alert">
            {commitError}
          </p>
        )}
      </div>
    );
  }

  function renderActions() {
    if (!config) return null;
    // Nothing chosen: the way past is there, but quiet, so adding a recipe
    // stays the obvious next step.
    if (total === 0) {
      return (
        <button type="button" className="btn btn-secondary cookbook-tour__start" disabled={committing} onClick={() => void createCookbook()}>
          Add recipes later
        </button>
      );
    }
    return (
      <button type="button" className="btn btn-primary cookbook-tour__start" disabled={committing} onClick={() => void createCookbook()}>
        {committing && <SpinnerIcon size={ICON_SIZE.md} />}
        Create cookbook
      </button>
    );
  }

  /** `version`: which cook reached the step, once known, for reports. */
  return { version, renderWords, renderBody, renderActions };
}
