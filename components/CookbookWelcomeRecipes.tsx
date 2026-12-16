"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { ImportTab, QueueItem } from "@/types/recipe";
import { ImportPanel } from "@/components/ImportPanel";
import { RecipeSourceList } from "@/components/import/RecipeSourceList";
import { SavedRecipesContext, useSavedRecipeRows, type SavedRecipesSourceConfig } from "@/components/import/SavedRecipesSource";
import { BookIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";
import { filterImportSummaries, type ImportSummary } from "@/lib/importSummary";
import { copiesOfLibraryRows } from "@/lib/recipeLibrary";
import { isRecipeEntry } from "@/lib/bookPages";
import { track } from "@/lib/analytics";
import {
  chosenIds,
  toggleAllUnticked,
  toggleUnticked,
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
  /** Takes recipes imported on this step back out of the book: the ones the
      cook unticked, or all of them for an empty start. They stay saved. */
  onRemove: (ids: string[]) => void;
  lastSource: ImportTab;
  onSourceUsed: (source: ImportTab) => void;
  /** The Apps tab's RecipePrinter tile, as the Add dialog has it. */
  savedSource: SavedRecipesSourceConfig | null;
}

/** How the step ended, for the page and `cookbook_onboarding_*`. */
export type WelcomeRecipesOutcome =
  | { via: "picked"; recipeStep: "pick"; savedCount: number; picked: number }
  | { via: "imported"; recipeStep: "import"; kept: number }
  | { via: "skip"; recipeStep: "pick"; savedCount: number }
  | { via: "skip"; recipeStep: "import"; imported: number }
  | { via: "later"; recipeStep: "import" };

/** Past this many saved recipes the list gets a search box. */
const SEARCH_FROM = 8;

/**
 * The welcome's last step: "Start with your recipes" for a cook who has
 * imported before, "Let's add your recipes" for one who hasn't (Amelia,
 * 2026-12-16). Its state lives here rather than inside the dialog's panel, so
 * it survives the welcome stepping aside for a dialog an import opens (a link
 * that found several recipes, the upgrade dialog) and coming back.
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
  const { rows, addedIds, error, settled } = useSavedRecipeRows({
    uid: config?.uid ?? null,
    currentProjectId: config?.currentProjectId ?? null,
    items,
    // Read from the first step on, so the list is usually ready by the last,
    // and not before sign-in has said whose recipes to read.
    enabled: active && Boolean(config?.authReady),
  });
  const decided = welcomeRecipeStep({
    authReady: Boolean(config?.authReady),
    settled,
    failed: Boolean(error),
    savedCount: rows.length,
  });
  // Fixed the first time the step shows, for the rest of this welcome. An
  // import made here becomes a saved recipe (lib/recipeLibrary keeps every
  // import), so deciding again would turn "Let's add your recipes" into a list
  // of the recipe just added.
  const [version, setVersion] = useState<WelcomeRecipeStep | null>(null);
  const [unticked, setUnticked] = useState<Set<string>>(() => new Set());
  // Recipes imported here wait in the list, ticked, until Add, as saved
  // recipes do. An import has to run as it's asked for (limits, duplicates,
  // the parse itself), so it reaches the book at once; the unticked ones come
  // back out on Add, and all of them on Start empty. Closing the welcome
  // leaves them all in: an import is never thrown away unasked.
  const [importsUnticked, setImportsUnticked] = useState<Set<string>>(() => new Set());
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
    setUnticked(new Set());
    setImportsUnticked(new Set());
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

  const recipesInBook = items.filter(isRecipeEntry);
  // The book's recipes, newest first, in the same list the saved recipes use:
  // a picture, the name and a tick.
  const bookSummaries: ImportSummary[] = [...recipesInBook].reverse().map((item) => ({
    id: item.id,
    queueId: item.id,
    title:
      item.status === "parsing"
        ? `Importing ${item.title || item.source}…`
        : item.status === "error"
          ? `We couldn't import ${item.title || item.source}`
          : item.title,
    imageURL: item.status === "ready" ? item.recipe?.image : undefined,
    searchText: item.title,
  }));
  const bookIds = bookSummaries.map((summary) => summary.queueId);
  const keptImports = chosenIds(bookIds, importsUnticked, new Set());
  const NONE = useMemo(() => new Set<string>(), []);
  const ids = rows.map((row) => row.queueId);
  const chosen = chosenIds(ids, unticked, addedIds);
  const chosenSet = new Set(chosen);
  const visibleRows = filterImportSummaries(rows, queryText);
  const visibleIds = visibleRows.map((row) => row.queueId);
  const allVisibleChosen = visibleIds.filter((id) => !addedIds.has(id)).every((id) => chosenSet.has(id));

  function finish(outcome: WelcomeRecipesOutcome) {
    if (finished.current) return;
    finished.current = true;
    onDone(outcome);
  }

  /** Once only: a second press, or Back and here again, never adds twice. */
  async function addChosen() {
    if (!config || adding.current || finished.current) return;
    const picked = rows.filter((row) => chosenSet.has(row.queueId));
    if (picked.length === 0) {
      finish({ via: "skip", recipeStep: "pick", savedCount: rows.length });
      return;
    }
    adding.current = true;
    setCommitting(true);
    setCommitError(null);
    try {
      const added = await config.onAddSaved(copiesOfLibraryRows(picked.map((entry) => entry.row)));
      finish({ via: "picked", recipeStep: "pick", savedCount: rows.length, picked: added });
    } catch {
      setCommitError("We couldn't add those recipes. Please try again.");
    } finally {
      adding.current = false;
      setCommitting(false);
    }
  }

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

  const shownVersion = version ?? (decided === "loading" ? null : decided);

  function renderWords() {
    if (shownVersion === "pick") {
      return {
        title: "Start with your recipes",
        body: "Choose which recipes you'd like to include in your cookbook. You can always add or remove recipes later.",
      };
    }
    if (shownVersion === "import") {
      return {
        title: "Let's add your recipes",
        body: "Add your favorite recipes to get your cookbook started. You can always add more later.",
      };
    }
    // Not yet known which: a title true of both.
    return { title: "Your recipes", body: "" };
  }

  function renderBody() {
    if (!config) return null;
    if (shownVersion === null) {
      return (
        <div className="cookbook-tour__loading" role="status">
          <SpinnerIcon size={ICON_SIZE.lg} />
          Finding your recipes…
        </div>
      );
    }
    if (shownVersion === "pick") {
      return (
        <div className="cookbook-tour__recipes">
          <RecipeSourceList
            heading="Your recipes"
            countLabel={`(${rows.length})`}
            summaries={visibleRows}
            showMeta={false}
            addedIds={addedIds}
            selectedIds={chosenSet}
            allSelectableSelected={allVisibleChosen}
            onToggle={(row) => {
              if (addedIds.has(row.queueId)) return;
              setUnticked((current) => toggleUnticked(current, row.queueId));
            }}
            onToggleAll={() => setUnticked((current) => toggleAllUnticked(current, visibleIds, addedIds))}
            onCommit={() => void addChosen()}
            commitLabel=""
            hideCommit
            committing={committing}
            queryText={queryText}
            onQueryChange={setQueryText}
            searchable={rows.length > SEARCH_FROM}
            searchId="welcome-recipe-search"
            searchLabel="Search your recipes"
            fallbackIcon={BookIcon}
          />
          {commitError && (
            <p className="field-error mt-cp-3" role="alert">
              {commitError}
            </p>
          )}
        </div>
      );
    }
    return (
      <div className="cookbook-tour__recipes">
        <SavedRecipesContext.Provider value={config.savedSource}>
          <ImportPanel
            items={config.items}
            initialMode={config.lastSource}
            showAllModes
            // The step's own words introduce it; a cursor in the field would
            // pull a phone's keyboard over them.
            autoFocusUrl={false}
            {...handlers!}
          />
        </SavedRecipesContext.Provider>
        {bookSummaries.length > 0 && (
          <div className="cookbook-tour__in-book">
            <RecipeSourceList
              heading="Your recipes"
              countLabel={`(${bookSummaries.length})`}
              summaries={bookSummaries}
              showMeta={false}
              addedIds={NONE}
              selectedIds={new Set(keptImports)}
              allSelectableSelected={keptImports.length === bookIds.length}
              onToggle={(row) => setImportsUnticked((current) => toggleUnticked(current, row.queueId))}
              onToggleAll={() => setImportsUnticked((current) => toggleAllUnticked(current, bookIds, NONE))}
              onCommit={() => undefined}
              commitLabel=""
              hideCommit
              queryText=""
              onQueryChange={() => undefined}
              searchable={false}
              searchId="welcome-book-search"
              searchLabel="Search your cookbook"
              fallbackIcon={BookIcon}
            />
          </div>
        )}
      </div>
    );
  }

  function renderActions() {
    if (!config) return null;
    if (shownVersion === "pick") {
      return (
        <>
          {chosen.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost cookbook-tour__skip"
              disabled={committing}
              onClick={() => finish({ via: "skip", recipeStep: "pick", savedCount: rows.length })}
            >
              Start empty
            </button>
          )}
          <button type="button" className="btn btn-primary cookbook-tour__start" disabled={committing} onClick={() => void addChosen()}>
            {committing && <SpinnerIcon size={ICON_SIZE.md} />}
            {addLabel(chosen.length)}
          </button>
        </>
      );
    }
    if (shownVersion === "import") {
      if (recipesInBook.length === 0) {
        return (
          <button
            type="button"
            className="btn btn-secondary cookbook-tour__start"
            onClick={() => finish({ via: "later", recipeStep: "import" })}
          >
            Add recipes later
          </button>
        );
      }
      const startEmpty = () => {
        config.onRemove(bookIds);
        finish({ via: "skip", recipeStep: "import", imported: bookIds.length });
      };
      return (
        <>
          {keptImports.length > 0 && (
            <button type="button" className="btn btn-ghost cookbook-tour__skip" onClick={startEmpty}>
              Start empty
            </button>
          )}
          <button
            type="button"
            className="btn btn-primary cookbook-tour__start"
            onClick={() => {
              if (keptImports.length === 0) return startEmpty();
              const leaving = bookIds.filter((id) => importsUnticked.has(id));
              if (leaving.length > 0) config.onRemove(leaving);
              finish({ via: "imported", recipeStep: "import", kept: keptImports.length });
            }}
          >
            {addLabel(keptImports.length)}
          </button>
        </>
      );
    }
    return (
      <button type="button" className="btn btn-ghost cookbook-tour__start" onClick={() => finish({ via: "later", recipeStep: "import" })}>
        Add recipes later
      </button>
    );
  }

  /** `version`: the step's version once the cook has seen it, for reports. */
  return { version, renderWords, renderBody, renderActions };
}

/** The way in, the same in both versions: what goes into the book with it. */
function addLabel(count: number): string {
  if (count === 0) return "Start with an empty cookbook";
  return count === 1 ? "Add 1 recipe" : `Add ${count} recipes`;
}
