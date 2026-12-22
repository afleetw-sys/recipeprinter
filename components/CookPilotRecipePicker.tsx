"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { User } from "firebase/auth";
import { friendlyAuthError, friendlyRecipeLibraryError } from "@/lib/friendlyErrors";
import {
  appleProvider,
  CookPilotLoginDialog,
  googleProvider,
  prewarmCookPilotAuth,
  signInWithCookPilotProvider,
  useCookPilotAuth,
} from "@/components/CookPilotAuth";
import {
  cookPilotImportSummary,
  cookPilotQueueId,
  getCachedCookPilotSummaries,
  getCachedCookPilotTotal,
  hasMoreCookPilotSummaries,
  loadAllCookPilotRecipeSummaries,
  loadCookPilotQueueItems,
  loadCookPilotRecipeSummaries,
  loadCookPilotRecipeTotal,
  loadMoreCookPilotRecipeSummaries,
  type CookPilotRecipeSummary,
} from "@/lib/cookpilotRecipes";
import { filterImportSummaries, type ImportSummary } from "@/lib/importSummary";
import {
  allSelectableSelected as allSelectableSelectedIn,
  partialAddMessage,
  selectableQueueIds,
  toggleSelection,
  toggleSingleSelection,
} from "@/lib/importSelection";
import type { QueueItem } from "@/types/recipe";
import { EmptyState } from "@/components/EmptyState";
import { useLibraryPicks, type LibraryPick } from "@/components/import/libraryPicks";
import {
  RecipeSourceList,
  type LibraryCommitRef,
  type LibraryCommitResult,
} from "@/components/import/RecipeSourceList";
import {
  CookPilotLogoIcon,
  ExternalIcon,
  ICON_SIZE,
  SpinnerIcon,
} from "@/components/icons";

export async function prewarmCookPilotImport(): Promise<void> {
  await Promise.all([
    prewarmCookPilotAuth(),
    import("@/lib/firebase/functions").then(() => undefined),
  ]);
}

function SignedOutCookPilotImport({
  onEmailLogin,
  redirectError,
}: {
  onEmailLogin: () => void;
  redirectError: string | null;
}) {
  const [busyProvider, setBusyProvider] = useState<"google" | "apple" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = busyProvider !== null;

  async function handleGoogle() {
    setBusyProvider("google");
    setError(null);
    try {
      await signInWithCookPilotProvider(googleProvider);
    } catch (err) {
      setError(friendlyAuthError(err, "We couldn't sign in with Google. Please try again."));
      setBusyProvider(null);
    }
  }

  async function handleApple() {
    setBusyProvider("apple");
    setError(null);
    try {
      await signInWithCookPilotProvider(appleProvider);
    } catch (err) {
      setError(friendlyAuthError(err, "We couldn't sign in with Apple. Please try again."));
      setBusyProvider(null);
    }
  }

  return (
    <div className="rounded-2xl border border-dashed border-line-strong p-cp-6 text-center bg-card">
      <div className="mx-auto w-12 h-12 rounded-xl bg-page grid place-items-center text-ink">
        <CookPilotLogoIcon size={24} />
      </div>
      <h3 className="font-extrabold tracking-[-0.02em] text-cp-h2 mt-cp-4">
        Import from{" "}
        <a
          href="https://app.cookpilotapp.com"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-current underline decoration-line-strong underline-offset-4 hover:decoration-ink"
        >
          CookPilot
          <ExternalIcon size={ICON_SIZE.sm} />
        </a>
      </h3>
      <p className="text-cp-small text-ink-soft mt-1 max-w-sm mx-auto">
        Sign in to add your saved CookPilot recipes straight to this print list.
      </p>
      <div className="flex flex-wrap justify-center gap-cp-3 mt-cp-5">
        <button type="button" className="btn btn-primary" onClick={onEmailLogin} disabled={busy}>
          Continue with Email
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleGoogle} disabled={busy}>
          {busyProvider === "google" ? <SpinnerIcon size={ICON_SIZE.md} /> : null}
          Continue with Google
        </button>
        <button type="button" className="btn btn-secondary" onClick={handleApple} disabled={busy}>
          {busyProvider === "apple" ? <SpinnerIcon size={ICON_SIZE.md} /> : null}
          Continue with Apple
        </button>
      </div>
      {(error ?? redirectError) && (
        <p className="field-error mt-cp-4 text-left" role="alert">{error ?? redirectError}</p>
      )}
    </div>
  );
}

function SignedInCookPilotImport({
  user,
  items,
  onAddRecipes,
  commitLabel,
  commitLeavesPage,
  onCommitEmpty,
  commitRef,
  locked,
  singleSelect,
  onLockedTap,
}: {
  user: User;
  items: QueueItem[];
  onAddRecipes: (recipes: QueueItem[]) => number | Promise<number>;
  commitLabel: string;
  commitLeavesPage: boolean;
  onCommitEmpty?: () => void;
  commitRef?: LibraryCommitRef;
  /** See `RecipeSourceList`'s own `locked` doc — this account already has the
      one recipe a free, non-cookbook plan can print. */
  locked: boolean;
  /** Free, non-cookbook, empty project: the next add is the one free recipe,
      so ticking a second row swaps the first out. */
  singleSelect: boolean;
  /** Opens the Pro upgrade dialog — only ever called while `locked`. */
  onLockedTap?: () => void;
}) {
  const [summaries, setSummaries] = useState<CookPilotRecipeSummary[]>(
    () => getCachedCookPilotSummaries(user.uid) ?? [],
  );
  const [queryText, setQueryText] = useState("");
  /** Queue ids ticked but not yet added — see lib/importSelection. */
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [committing, setCommitting] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [loading, setLoading] = useState(() => getCachedCookPilotSummaries(user.uid) === null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(() => hasMoreCookPilotSummaries(user.uid));
  const [total, setTotal] = useState<number | null>(() => getCachedCookPilotTotal(user.uid));
  const [error, setError] = useState<string | null>(null);
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const isSearching = queryText.trim().length > 0;
  // True until the component actually unmounts (or switches users) — a
  // component-level ref rather than a `let alive = true` local to each
  // effect, because the infinite-scroll effect below depends on `loadingMore`
  // (so it can re-arm the observer once a page finishes loading), and that
  // same state is also what `loadNextPage` sets to *start* a fetch. With a
  // per-invocation local, setting it flips that dependency, which reruns the
  // effect and fires its cleanup — tearing down the very `alive` flag the
  // in-flight fetch this just kicked off is still relying on. Its `.then()`
  // and `.finally()` would see `alive === false` and silently skip applying
  // the results and resetting `loadingMore`, leaving the list stuck on the
  // spinner forever with nothing new loaded. A ref shared across the
  // component's lifetime isn't affected by any single effect's own cleanup.
  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, [user.uid]);

  const addedIds = useMemo(() => new Set(items.map((item) => item.id)), [items]);
  // The shared list speaks `ImportSummary`; the loaders below speak CookPilot's
  // own shape and need it back to fetch a recipe's detail, so the two are kept
  // side by side rather than one being converted away.
  const rows = useMemo(() => summaries.map(cookPilotImportSummary), [summaries]);
  /* Selection is keyed by queue id, so committing has to get back from a queue
     id to the summary whose detail document it needs. */
  const byQueueId = useMemo(
    () => new Map(rows.map((row, index) => [row.queueId, summaries[index]!] as const)),
    [rows, summaries],
  );
  const visibleRows = useMemo(() => filterImportSummaries(rows, queryText), [rows, queryText]);
  // The new cookbook's last step: a tick picks into the step (libraryPicks).
  const picks = useLibraryPicks();
  const pickFor = (row: ImportSummary, summary: CookPilotRecipeSummary): LibraryPick => ({
    summary: row,
    read: async () => {
      const { items: [item] } = await loadCookPilotQueueItems(user.uid, [summary]);
      if (!item) throw new Error("CookPilot recipe unreadable");
      return item;
    },
  });
  const pickOf = (row: ImportSummary): LibraryPick[] => {
    const summary = byQueueId.get(row.queueId);
    return summary ? [pickFor(row, summary)] : [];
  };
  const shownSelected = picks?.selectedIds ?? selectedIds;
  const allVisibleSelected = allSelectableSelectedIn(visibleRows, addedIds, shownSelected);

  // The library total, fetched beside the first page rather than derived from
  // it. Its own effect because it is independent of pagination — it does not
  // change as pages arrive, and it must not gate the list on a count.
  useEffect(() => {
    if (getCachedCookPilotTotal(user.uid) !== null) return;
    loadCookPilotRecipeTotal(user.uid).then((next) => {
      if (aliveRef.current) setTotal(next);
    });
  }, [user.uid]);

  useEffect(() => {
    // Already cached from an earlier visit: state is seeded, skip the fetch.
    if (getCachedCookPilotSummaries(user.uid)) return;
    setLoading(true);
    setError(null);
    setLoadMoreError(null);
    loadCookPilotRecipeSummaries(user.uid)
      .then((nextSummaries) => {
        if (aliveRef.current) {
          setSummaries(nextSummaries);
          setHasMore(hasMoreCookPilotSummaries(user.uid));
        }
      })
      .catch((err) => {
        if (aliveRef.current) {
          setError(friendlyRecipeLibraryError(err, "We couldn't load your recipes. Please try again."));
        }
      })
      .finally(() => {
        if (aliveRef.current) setLoading(false);
      });
  }, [user.uid]);

  // Search needs to match the whole library, not just whatever's been
  // scrolled into view so far — the first keystroke loads every remaining
  // page in the background (subsequent keystrokes no-op once it's all in).
  useEffect(() => {
    if (!isSearching || !hasMoreCookPilotSummaries(user.uid)) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    loadAllCookPilotRecipeSummaries(user.uid)
      .then((all) => {
        if (!aliveRef.current) return;
        setSummaries(all);
        setHasMore(false);
      })
      .catch((err) => {
        if (aliveRef.current) {
          setError(friendlyRecipeLibraryError(err, "We couldn't load more recipes. Please try again."));
        }
      })
      .finally(() => {
        if (aliveRef.current) setLoadingMore(false);
      });
  }, [isSearching, user.uid]);

  // Infinite scroll for normal browsing (not while search is loading the
  // full library above) — loads the next page once the sentinel at the
  // bottom of the list scrolls into view. Deliberately doesn't gate a fetch
  // already in flight on `aliveRef` the way the effect cleanup below gates
  // the observer — see `aliveRef`'s own comment above for why: this effect
  // depends on `loadingMore` (needed to re-arm the observer once each page
  // finishes), and `loadNextPage` is what sets `loadingMore` true, so tying
  // its own completion to this effect's cleanup would tear down the very
  // flag the fetch it just started depends on.
  useEffect(() => {
    if (isSearching || loading || loadingMore || loadMoreError || !hasMore) return;
    const node = sentinelRef.current;
    if (!node) return;

    function loadNextPage() {
      setLoadingMore(true);
      setLoadMoreError(null);
      loadMoreCookPilotRecipeSummaries(user.uid)
        .then((next) => {
          if (!aliveRef.current) return;
          setSummaries(next);
          setHasMore(hasMoreCookPilotSummaries(user.uid));
        })
        .catch((err) => {
          if (aliveRef.current) {
            setLoadMoreError(friendlyRecipeLibraryError(err, "We couldn't load more recipes. Please try again."));
          }
        })
        .finally(() => {
          if (aliveRef.current) setLoadingMore(false);
        });
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return;
        observer.disconnect();
        loadNextPage();
      },
      { rootMargin: "200px" },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [user.uid, isSearching, loading, loadingMore, loadMoreError, hasMore]);

  function retryLoadMore() {
    if (loadingMore) return;
    setLoadingMore(true);
    setLoadMoreError(null);
    loadMoreCookPilotRecipeSummaries(user.uid)
      .then((next) => {
        setSummaries(next);
        setHasMore(hasMoreCookPilotSummaries(user.uid));
      })
      .catch((err) => {
        setLoadMoreError(
          friendlyRecipeLibraryError(err, "We couldn't load more recipes. Please try again."),
        );
      })
      .finally(() => setLoadingMore(false));
  }

  /** Local and instant: nothing is read from CookPilot until the commit. */
  function handleToggle(row: ImportSummary) {
    if (addedIds.has(row.queueId)) return;
    if (picks) {
      picks.setPicked(pickOf(row), !picks.selectedIds.has(row.queueId));
      return;
    }
    if (locked) {
      onLockedTap?.();
      return;
    }
    if (error) setError(null);
    setSelectedIds((current) =>
      singleSelect ? toggleSingleSelection(current, row.queueId) : toggleSelection(current, row.queueId),
    );
  }

  async function handleToggleAll() {
    if (bulkBusy || committing || locked) return;
    if (picks && allVisibleSelected) {
      picks.setPicked(visibleRows.filter((row) => !addedIds.has(row.queueId)).flatMap(pickOf), false);
      return;
    }
    if (allVisibleSelected) {
      const visible = new Set(visibleRows.map((row) => row.queueId));
      // Only what is on screen: a selection made under an earlier search is
      // still the cook's, and clearing a filtered view should not reach past it.
      setSelectedIds((current) => new Set(Array.from(current).filter((id) => !visible.has(id))));
      return;
    }
    setError(null);
    setBulkBusy(true);
    try {
      // "Select all" means the whole library, not just whatever's been scrolled
      // into view so far — load any remaining pages first if needed.
      let allSummaries = summaries;
      if (hasMoreCookPilotSummaries(user.uid)) {
        allSummaries = await loadAllCookPilotRecipeSummaries(user.uid);
        setSummaries(allSummaries);
        setHasMore(false);
      }
      const matching = filterImportSummaries(allSummaries.map(cookPilotImportSummary), queryText);
      const targets = selectableQueueIds(matching, addedIds);
      if (picks) {
        // Every summary just loaded, so each pick can find its recipe.
        const loaded = new Map(allSummaries.map((summary) => [cookPilotQueueId(summary.id), summary] as const));
        picks.setPicked(
          matching
            .filter((row) => !addedIds.has(row.queueId))
            .map((row) => pickFor(row, loaded.get(row.queueId)!)),
          true,
        );
        return;
      }
      setSelectedIds((current) => new Set(Array.from(current).concat(targets)));
    } catch (err) {
      setError(
        friendlyRecipeLibraryError(err, "We couldn't load the rest of your recipes. Please try again."),
      );
    } finally {
      setBulkBusy(false);
    }
  }

  /**
   * The one write to the print list.
   *
   * Reads every chosen recipe's detail document, adds the ones that came back,
   * and leaves the ones that did not still ticked — so "try again" is the same
   * button, already counting only what is left. See `partialAddMessage`.
   */
  async function handleCommit(): Promise<LibraryCommitResult> {
    if (committing) return false;
    if (selectedIds.size === 0) return "nothing";
    const targets = Array.from(selectedIds)
      .map((queueId) => byQueueId.get(queueId))
      .filter((summary): summary is CookPilotRecipeSummary => Boolean(summary));
    if (targets.length === 0) return "nothing";
    setError(null);
    setCommitting(true);
    try {
      const { items: queueItems, failedIds } = await loadCookPilotQueueItems(user.uid, targets);
      await onAddRecipes(queueItems);
      const failed = new Set(failedIds.map(cookPilotQueueId));
      setSelectedIds((current) => new Set(Array.from(current).filter((id) => failed.has(id))));
      if (failedIds.length > 0) {
        setError(partialAddMessage(queueItems.length, failedIds.length));
      }
      return failedIds.length === 0;
    } catch (err) {
      // The whole read failed (offline, signed out mid-add), so nothing was
      // added and everything stays selected.
      setError(friendlyRecipeLibraryError(err, "We couldn't add those recipes. Please try again."));
      return false;
    } finally {
      setCommitting(false);
    }
  }

  // Re-registered every render so Done always commits the current selection.
  useEffect(() => {
    if (!commitRef) return;
    commitRef.current = handleCommit;
    return () => {
      commitRef.current = null;
    };
  });

  return (
    <RecipeSourceList
      // A picture and a name, nothing else. The cooking time and serving
      // count came across sparse and uneven, so most rows carried an empty
      // line and the ones that did not drew the eye for no reason.
      showMeta={false}
      heading="CookPilot recipes"
      /* The size of the LIBRARY, not of what has scrolled into view. `total`
         is the server's count and is right from the first render; the loaded
         count is the fallback for when that query could not be answered, and
         keeps its "+" so a partial tally never poses as a complete one. */
      countLabel={
        total !== null && total > 0
          ? `(${total})`
          : summaries.length > 0
            ? `(${summaries.length}${!isSearching && hasMore ? "+" : ""})`
            : undefined
      }
      summaries={visibleRows}
      addedIds={addedIds}
      selectedIds={shownSelected}
      allSelectableSelected={allVisibleSelected}
      onToggle={handleToggle}
      onToggleAll={handleToggleAll}
      selectAllBusy={bulkBusy}
      onCommit={handleCommit}
      commitLabel={commitLabel}
      commitLeavesPage={commitLeavesPage}
      onCommitEmpty={onCommitEmpty}
      hideCommit={Boolean(commitRef) || Boolean(picks)}
      onUpgrade={onLockedTap}
      committing={committing}
      locked={locked}
      singleSelect={singleSelect}
      queryText={queryText}
      onQueryChange={setQueryText}
      searchId="cookpilot-search"
      searchLabel="Search your CookPilot recipes"
      loading={loading}
      error={error}
      // A search that has emptied the list while the rest of the library is
      // still arriving isn't "no matches" yet.
      showNoMatches={!loadingMore}
      fallbackIcon={CookPilotLogoIcon}
      emptyState={
        <EmptyState
          title="No recipes yet"
          description={
            <>
              Import from{" "}
              <a
                href="https://cookpilotapp.com"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-bold text-ink underline decoration-line-strong underline-offset-2 hover:text-ink-soft"
              >
                CookPilot
                <ExternalIcon size={ICON_SIZE.sm} />
              </a>
            </>
          }
        />
      }
      footer={
        <>
          {/* Sits below the list rather than inside it now that the list is
              shared — the observer only cares that it scrolls into view. */}
          {!isSearching && hasMore && !loading && <div ref={sentinelRef} aria-hidden className="h-px" />}

          {!loading && loadingMore && (
            <div className="flex items-center justify-center gap-2 py-cp-2 text-ink-soft text-cp-caption">
              <SpinnerIcon size={ICON_SIZE.sm} />
              Loading more recipes…
            </div>
          )}

          {!loading && !loadingMore && loadMoreError && (
            <div>
              <p className="field-error" role="alert">{loadMoreError}</p>
              <button
                type="button"
                className="btn btn-secondary btn-compact mt-cp-3"
                onClick={retryLoadMore}
              >
                Try again
              </button>
            </div>
          )}
        </>
      }
    />
  );
}

export function CookPilotImportSource({
  items,
  onAddRecipes,
  commitLabel,
  commitLeavesPage = false,
  onCommitEmpty,
  commitRef,
  locked = false,
  singleSelect = false,
  onLockedTap,
}: {
  items: QueueItem[];
  onAddRecipes: (recipes: QueueItem[]) => number | Promise<number>;
  /** What the surrounding panel's submit says — see ImportPanel. */
  commitLabel: string;
  /** And whether pressing it navigates, which decides its icon. */
  commitLeavesPage?: boolean;
  onCommitEmpty?: () => void;
  /** See `LibraryCommitRef`: the add dialog's Done adds the selection. Left
      empty while signed out, so Done just closes. */
  commitRef?: LibraryCommitRef;
  /** See `RecipeSourceList`'s own `locked` doc. */
  locked?: boolean;
  /** See `SignedInCookPilotImport`'s own `singleSelect` doc. */
  singleSelect?: boolean;
  /** Opens the Pro upgrade dialog — only ever called while `locked`. */
  onLockedTap?: () => void;
}) {
  const { user, ready, redirectError } = useCookPilotAuth();
  const [showEmailLogin, setShowEmailLogin] = useState(false);

  return (
    <div className="flex flex-col gap-cp-4">
      {!ready && (
        <div className="h-40 grid place-items-center text-ink-soft rounded-2xl border border-dashed border-line-strong">
          <span className="inline-flex items-center gap-2">
            <SpinnerIcon size={ICON_SIZE.lg} />
            Checking CookPilot
          </span>
        </div>
      )}

      {ready && !user && (
        <SignedOutCookPilotImport
          onEmailLogin={() => setShowEmailLogin(true)}
          redirectError={redirectError}
        />
      )}

      {ready && user && (
        <SignedInCookPilotImport
          user={user}
          items={items}
          onAddRecipes={onAddRecipes}
          commitLabel={commitLabel}
          commitLeavesPage={commitLeavesPage}
          onCommitEmpty={onCommitEmpty}
          commitRef={commitRef}
          locked={locked}
          singleSelect={singleSelect}
          onLockedTap={onLockedTap}
        />
      )}

      {showEmailLogin && !user && (
        <CookPilotLoginDialog onClose={() => setShowEmailLogin(false)} />
      )}
    </div>
  );
}
