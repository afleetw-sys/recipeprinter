"use client";

import { collectRecipesLive } from "@/lib/collectRecipesLive";
import { deleteCollectionForProject } from "@/lib/collections";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Badge, IconButton, SegmentedControl } from "@/components/Controls";
import { SearchField } from "@/components/SearchField";
import { MenuChoiceButton } from "@/components/MenuChoiceButton";
import { RecipeLibrary } from "@/components/projects/RecipeLibrary";
import {
  buildLibraryRows,
  copiesOfLibraryRows,
  removeLibraryRows,
  loadLibrary,
  type LibraryRecipeDoc,
  type LibraryRow,
} from "@/lib/recipeLibrary";
import { stashPendingImport } from "@/lib/pendingImport";
import { PROJECTS_TITLE_SIZE } from "@/components/projects/projectsTitle";
import { RenameProjectDialog } from "@/components/RenameProjectDialog";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { useProjectMeta } from "@/lib/project";
import { useQueue } from "@/lib/queue";
import { startInPlaceOfWorkingProject } from "@/lib/releaseWorkingProject";
import { useRouter } from "next/navigation";
import { BookIcon, CheckIcon, ChevronRightIcon, ICON_SIZE, PencilIcon, PlusIcon, SortIcon, SpinnerIcon, TrashIcon } from "@/components/icons";
import {
  deletePrintProject,
  loadPrintProjectSummaries,
  renamePrintProject,
  summarizePrintProject,
} from "@/lib/printProjects";
import { followRenamedRevision } from "@/lib/workingBase";
import { forgetProjectId } from "@/lib/projectIdentity";
import { track } from "@/lib/analytics";
import { changeRecipeTipHistory, recordReplaceEntry } from "@/lib/replaceIntent";
import { isCookbookProjectUnlocked, loadCookbookProjectUnlocks } from "@/lib/cookbookUnlocks";
import {
  deleteLocalProject,
  loadLocalProjects,
  pruneLocalProjects,
  renameLocalProject,
} from "@/lib/localProjects";
import { cookbookPurchaseBadge, libraryProjects, projectDeletable, projectListTitle } from "@/lib/projectLibrary";
import { storeProjectCount } from "@/lib/projectCount";
import { photoGridLayout } from "@/lib/photoGrid";
import type { PrintProject, PrintProjectSummary } from "@/types/recipe";

type LibraryView = "recipes" | "projects";
type ProjectSort = "updated" | "oldest" | "az";
const VIEW_KEY = "recipeprinter:library-view:v1";

/** Why a new project didn't start: the open one couldn't be set aside yet. */
const OPEN_PROJECT_STILL_SAVING = "Your open project is still saving. Try again in a moment.";

/** The Recipes view is hidden until it has a cleaner design (Amelia,
    2026-12-13): no switch, and the page is always Projects. Recipes are still
    kept (lib/queue.ts, keepProjectRecipes), and a project search still finds
    them by recipe name. Set true to bring the switch back. */
const RECIPES_VIEW_SHOWN = false;

function storedView(): LibraryView {
  if (!RECIPES_VIEW_SHOWN) return "projects";
  try {
    // A link can ask for a view (Settings' "See your cookbooks in Projects"
    // sends ?view=projects); otherwise the last one chosen on this device.
    const asked = new URLSearchParams(window.location.search).get("view");
    if (asked === "projects" || asked === "recipes") return asked;
    return window.localStorage.getItem(VIEW_KEY) === "recipes" ? "recipes" : "projects";
  } catch {
    return "projects";
  }
}

function projectDate(project: PrintProjectSummary): string {
  const timestamp = Number(project.updatedAt || project.createdAt);
  return Number.isFinite(timestamp)
    ? new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(timestamp)
    : "Date unavailable";
}

// `recipeCount` and `coverThumbs` are denormalized onto the document at save
// time, so drawing this grid no longer reads a single recipe. Both used to be
// computed here by walking every section of every project — which is why the
// list downloaded whole cookbooks to render a card.
function ProjectCover({ project }: { project: PrintProjectSummary }) {
  const images = project.coverThumbs.slice(0, 4);
  if (images.length === 0) {
    return (
      <div className="project-cover project-cover--empty" aria-hidden>
        <BookIcon size={28} />
      </div>
    );
  }
  const { columns, firstSpans } = photoGridLayout(images.length);
  return (
    <div
      className="project-cover"
      style={{ gridTemplateColumns: `repeat(${columns}, 1fr)` }}
      aria-hidden
    >
      {images.map((url, index) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          referrerPolicy="no-referrer"
          key={`${url}-${index}`}
          src={url}
          alt=""
          className={firstSpans && index === 0 ? "project-cover__img--wide" : undefined}
        />
      ))}
    </div>
  );
}

/**
 * The pair of "start something" buttons the empty states share.
 *
 * Cookbook leads because it is the one that isn't reachable any other way: the
 * importer on the homepage has always been able to start recipe cards, and has
 * never been able to start a book.
 */
function StartNewProject({
  className = "",
  lead = false,
  onStart,
}: {
  className?: string;
  /** Whether these are the page's main action. False where Sign in already is
      — two primaries side by side name two first choices, which is none. */
  lead?: boolean;
  onStart: (cookbook: boolean) => void;
}) {
  return (
    <div className={`flex flex-wrap items-center justify-center gap-cp-3 ${className}`}>
      <button type="button" className={`btn ${lead ? "btn-primary" : "btn-secondary"}`} onClick={() => onStart(true)}>
        <PlusIcon size={ICON_SIZE.md} />
        New cookbook
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => onStart(false)}>
        <PlusIcon size={ICON_SIZE.md} />
        New recipe cards
      </button>
    </div>
  );
}

export default function ProjectsPage() {
  const { user, ready } = useCookPilotAuth();
  const router = useRouter();
  const { meta, hydrated: metaHydrated, startNewProject, setProjectTitle } = useProjectMeta();
  const { items, hydrated: queueHydrated, clear: clearQueue } = useQueue();

  /**
   * The missing entry point. Until now the only way into a cookbook was the
   * mode switch on the print page, and once you had one it returned you to that
   * same book — so a customer who wanted a SECOND cookbook had no way to make
   * one, and no way to buy one. Every book is its own project and its own
   * purchase, so "new" has to mean a new project id.
   *
   * Starts from nothing. The recipe queue is a separate store from the project
   * identity, so minting a new id alone left every recipe the device was last
   * holding sitting in the "new" project: a 70-recipe cookbook became 70 recipe
   * cards, and a second saved copy of the book once autosave ran. The open
   * project is filed to the on-device shelf first, so it stays in the library
   * under its own id and its own purchase (see `releaseWorkingProject`). If the
   * shelf cannot be written to and the account doesn't hold the book as it is,
   * nothing starts and the page says so: the queue is left alone rather than
   * lose the book, and a new id over it would save it a second time.
   *
   * Otherwise always opens the workspace, empty-handed or not.
   *
   * It used to send a cook with no recipes to the importer at `/` instead, with
   * `cookbookIntent` carrying the choice across that detour. The detour never
   * completed: `/` is the front door, and mounting it FILES and releases the
   * open project (see the effect in components/PrinterWorkspace.tsx) by calling
   * `startNewProject()` with no options — which mints another id and wipes the
   * intent it was supposed to be carrying. So "New cookbook" with an empty
   * queue dropped you on an unchanged homepage, said nothing about a cookbook,
   * and landed you in RECIPE CARDS once you'd imported something.
   *
   * Rather than teach the front door to hold this one piece of state — the one
   * thing it is designed not to do — there is nothing to carry: the book is
   * made where books are made. `/print` holds an empty project on purpose, so a
   * brand-new cookbook opens on its own cover with "Add recipes" in the rail,
   * which is a truer answer to "new cookbook" than an importer is.
   */
  function startNew(cookbook: boolean) {
    // Both stores must have read the device before they are filed or emptied;
    // until then `meta` is the blank default and would file the book as one.
    if (!queueHydrated || !metaHydrated) return;
    // Only once the open book is out of the queue: a new id over its recipes
    // saved it again as a second book (lib/releaseWorkingProject).
    if (!startInPlaceOfWorkingProject(items, meta, clearQueue, () => startNewProject({ cookbook }))) {
      setError(OPEN_PROJECT_STILL_SAVING);
      return;
    }
    router.push("/print");
  }
  const [accountProjects, setAccountProjects] = useState<PrintProjectSummary[]>([]);
  /**
   * Books filed on this device (lib/localProjects) — everything the workspace
   * released without an account behind it. Still written, still read; what
   * changed is that almost none of it is SHOWN. See `projects` below.
   */
  const [localProjects, setLocalProjects] = useState<PrintProjectSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PrintProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pendingRename, setPendingRename] = useState<PrintProjectSummary | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [showLogin, setShowLogin] = useState(false);
  const [purchasedIds, setPurchasedIds] = useState<Set<string>>(() => new Set());
  /** Unlocked by a partnership, not bought: no "Purchased", and deletable. */
  const [partnerIds, setPartnerIds] = useState<Set<string>>(() => new Set());
  // Studio holds every book, so a member's books never say "Not purchased"
  // (lib/projectLibrary `cookbookPurchaseBadge`). Loaded only when signed in,
  // and the same answer the cookbook price boxes use. Until it answers, no
  // unbought badge is drawn either, so a member never sees one flash.
  const [ownsStudio, setOwnsStudio] = useState<boolean | null>(null);
  useEffect(() => {
    if (!user) {
      setOwnsStudio(false);
      return;
    }
    let cancelled = false;
    setOwnsStudio(null);
    void import("@/lib/cookbookDiscountCheck")
      .then(({ checkOwnsStudio }) => checkOwnsStudio())
      .catch(() => false)
      .then((owns) => {
        if (!cancelled) setOwnsStudio(owns);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);
  const [view, setView] = useState<LibraryView>("projects");
  const [projectQuery, setProjectQuery] = useState("");
  const [projectSort, setProjectSort] = useState<ProjectSort>("updated");
  /** Your recipes: the kept imports and every saved project in full. Read only
      once Recipes is open or a project search needs recipe names, so the plain
      Projects grid still costs one light read per project. */
  const [library, setLibrary] = useState<{
    docs: Array<LibraryRecipeDoc & { id: string }>;
    projects: PrintProject[];
  } | null>(null);
  const [libraryLoading, setLibraryLoading] = useState(false);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  /** Deletes made on this page, for a load still under way to keep applying. */
  const libraryEditsRef = useRef<{ gone: Set<string>; hidden: Array<LibraryRecipeDoc & { id: string }> }>({
    gone: new Set(),
    hidden: [],
  });

  useEffect(() => {
    setView(storedView());
  }, []);

  function chooseView(next: LibraryView) {
    setView(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch {
      // Remembering the choice is a nicety.
    }
  }

  useEffect(() => {
    setLocalProjects(loadLocalProjects().map(summarizePrintProject));
  }, []);

  const localOnlyIds = useMemo(() => {
    const inAccount = new Set(accountProjects.map((project) => project.id));
    return new Set(
      localProjects.filter((project) => !inAccount.has(project.id)).map((project) => project.id),
    );
  }, [accountProjects, localProjects]);

  /**
   * One list, newest first — the same list the account dropdown used to show,
   * out of the same function. This page and that menu each used to compose
   * their own answer from the same helpers and quietly disagreed; see
   * `libraryProjects`, which now holds the rules and the reason.
   *
   * Nothing is deleted by listing. The local shelf is untouched on disk; a
   * draft you didn't save simply stops pretending it is filed.
   */
  const projects = useMemo(
    () => libraryProjects({ accountProjects, localProjects }),
    [accountProjects, localProjects],
  );

  // This page holds the whole list, so it is the account menu's count too
  // (lib/projectCount): kept on the device, it opens with the menu instead of
  // being read from the account each time. Only from a load that answered.
  const countUid = user?.uid;
  useEffect(() => {
    if (countUid && !loading && !error) storeProjectCount(countUid, projects.length);
  }, [countUid, loading, error, projects.length]);

  const cookbooks = projects.filter((project) => project.kind !== "printProject");
  const recipeCardProjects = projects.filter((project) => project.kind === "printProject");
  const showingRecipes = Boolean(user) && view === "recipes";

  const refresh = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const next = await loadPrintProjectSummaries(user.uid);
      // No local→server unlock backfill here any more: unlocks are written by
      // the RevenueCat webhook, and the client is denied write access to them.
      // Two collection reads for the whole account, not two point lookups per
      // project — see `loadCookbookProjectUnlocks`.
      const { ids: unlockedIds, partnerIds: partnerUnlockIds } = await loadCookbookProjectUnlocks(user.uid);
      const purchasedProjectIds = new Set(
        next.filter((project) => unlockedIds.has(project.id)).map((project) => project.id),
      );
      // Nothing is deleted on the way to the list. An automatic sweep of an
      // old autosave bug's forks used to run here; it also caught deliberate
      // books made from an older one, and was retired in December 2026
      // (docs/closeout-review-2026-12.md, B4).
      setPurchasedIds(purchasedProjectIds);
      setPartnerIds(partnerUnlockIds);
      setAccountProjects(next);
      // This account now holds these books, so this device's copies of them are
      // redundant. Only ever after a SUCCESSFUL read — a failed one is the
      // absence of an answer, not proof the account has anything, and the whole
      // point of the shelf is that it doesn't lose books to a bad connection.
      pruneLocalProjects(next);
      setLocalProjects(loadLocalProjects().map(summarizePrintProject));
    } catch {
      setError("We couldn’t load your projects. Try again.");
    } finally {
      setLoading(false);
    }
    // Keyed on the uid, not the User object: Firebase hands `onAuthStateChanged`
    // a fresh object on every token refresh (roughly hourly), and depending on
    // the object identity re-ran this whole load — every project document and
    // both unlock collections — for an account that hadn't changed. The print
    // page already keys its own account effects this way.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid]);

  useEffect(() => {
    if (!ready) return;
    if (!user) {
      // No auto-opened sign-in modal. This page has something to show a signed
      // out visitor now — the books on this device's shelf — and throwing a
      // dialog over them buries the thing they came for. Signing in is one
      // click away from the empty state and from each on-device book.
      setLoading(false);
      return;
    }
    void refresh();
    // Same reasoning as `refresh` above — a token refresh must not re-trigger
    // the load. Signing in or out still changes the uid, so this still fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.uid, refresh]);

  const wantsLibrary = Boolean(user) && !loading && (view === "recipes" || projectQuery.trim().length > 0);
  const accountProjectIds = accountProjects.map((project) => project.id).join(",");
  const loadYourRecipes = useCallback(async () => {
    if (!user) return;
    setLibraryLoading(true);
    setLibraryError(null);
    try {
      // Shows what has arrived as it arrives. A delete made while the rest
      // load is applied to each later part too, so it doesn't come back.
      libraryEditsRef.current = { gone: new Set(), hidden: [] };
      await loadLibrary(user.uid, accountProjectIds ? accountProjectIds.split(",") : [], (part) => {
        const { gone, hidden } = libraryEditsRef.current;
        const replaced = new Set(hidden.map((entry) => entry.id));
        setLibrary({
          docs: [...part.docs.filter((entry) => !gone.has(entry.id) && !replaced.has(entry.id)), ...hidden],
          projects: part.projects,
        });
      });
    } catch {
      setLibraryError("We couldn’t load your recipes. Try again.");
    } finally {
      setLibraryLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.uid, accountProjectIds]);

  useEffect(() => {
    if (wantsLibrary && !library && !libraryLoading && !libraryError) void loadYourRecipes();
  }, [wantsLibrary, library, libraryLoading, libraryError, loadYourRecipes]);

  // Only projects still listed: one deleted here leaves the library's copy.
  const libraryRows = useMemo<LibraryRow[]>(() => {
    if (!library) return [];
    const listed = new Set(accountProjectIds.split(","));
    return buildLibraryRows(library.docs, library.projects.filter((project) => listed.has(project.id)));
  }, [library, accountProjectIds]);

  /** Project ids whose recipes match the search, once the library is read. */
  const projectsMatchingRecipes = useMemo(() => {
    const terms = projectQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const ids = new Set<string>();
    if (terms.length === 0 || !library) return ids;
    for (const row of libraryRows) {
      if (terms.every((term) => row.searchText.includes(term))) row.projects.forEach((ref) => ids.add(ref.id));
    }
    return ids;
  }, [projectQuery, library, libraryRows]);

  function arrangeProjects(list: PrintProjectSummary[]): PrintProjectSummary[] {
    const terms = projectQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    const matching = terms.length === 0
      ? list
      : list.filter((project) => {
          const title = projectListTitle(project).toLowerCase();
          return terms.every((term) => title.includes(term)) || projectsMatchingRecipes.has(project.id);
        });
    const time = (project: PrintProjectSummary) => Number(project.updatedAt || project.createdAt) || 0;
    return [...matching].sort((a, b) => {
      if (projectSort === "az") {
        return projectListTitle(a).localeCompare(projectListTitle(b), undefined, { sensitivity: "base", numeric: true });
      }
      return projectSort === "oldest" ? time(a) - time(b) : time(b) - time(a);
    });
  }

  /** Opens a new cookbook or set of cards holding copies of the chosen recipes. */
  async function startFromRecipes(chosen: LibraryRow[], cookbook: boolean) {
    if (!queueHydrated || !metaHydrated || chosen.length === 0) return;
    if (!startInPlaceOfWorkingProject(items, meta, clearQueue, () => startNewProject({ cookbook }))) {
      // The open project has edits its save hasn't caught up with, and the
      // device can't hold a copy. Say so rather than leave the button dead.
      setLibraryError(OPEN_PROJECT_STILL_SAVING);
      return;
    }
    if (!(await stashPendingImport({ kind: "ready", recipes: copiesOfLibraryRows(chosen) }))) {
      setLibraryError("We couldn’t open those recipes. Try again.");
      return;
    }
    router.push("/print");
  }

  /**
   * A project or recipes deleted here, toward noticing a recipe replaced by
   * hand: imported from home, then the old one deleted (lib/replaceIntent).
   * A match earns the Change recipe tip, shown when /print next opens.
   */
  function noteDiscarded(projectIds: string[], recipeIds: string[]) {
    const match = recordReplaceEntry(
      { kind: "discarded", at: Date.now(), owner: user?.uid ?? null, projectIds, recipeIds },
      { keepTip: true },
    );
    if (match) track("recipe_replaced_by_hand", { route: match.route, ...changeRecipeTipHistory() });
  }

  async function deleteFromLibrary(rows: LibraryRow[]) {
    if (!user) return;
    noteDiscarded(
      rows.flatMap((row) => row.projects.map((project) => project.id)),
      rows.map((row) => row.item.id),
    );
    try {
      const { deletedIds, hidden } = await removeLibraryRows(user.uid, rows);
      const gone = new Set(deletedIds);
      deletedIds.forEach((id) => libraryEditsRef.current.gone.add(id));
      libraryEditsRef.current.hidden.push(...hidden);
      setLibrary((current) =>
        current ? { ...current, docs: [...current.docs.filter((entry) => !gone.has(entry.id)), ...hidden] } : current,
      );
    } catch {
      setLibraryError("Those recipes couldn’t be deleted. Try again.");
    }
  }

  /** Bought, by the account's unlocks or, for a book only on this device, its local one. */
  function projectPurchased(project: PrintProjectSummary): boolean {
    if (partnerIds.has(project.id)) return false;
    return localOnlyIds.has(project.id) ? isCookbookProjectUnlocked(project.id) : purchasedIds.has(project.id);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    // A paid cookbook is never deleted, however the request got here.
    if (!projectDeletable(pendingDelete, projectPurchased(pendingDelete))) {
      setPendingDelete(null);
      return;
    }
    // Forget that these recipes ever became this project. Without it, printing
    // them again would file straight back into a document that has just been
    // deleted, and the deletion would look like it had not worked.
    forgetProjectId(pendingDelete.id);
    noteDiscarded([pendingDelete.id], []);
    // A book that only exists on this device has no account document to delete
    // — drop it from the shelf and we're done. No sign-in required to remove
    // something that was never in an account.
    if (localOnlyIds.has(pendingDelete.id)) {
      deleteLocalProject(pendingDelete.id);
      setLocalProjects(loadLocalProjects().map(summarizePrintProject));
      setPendingDelete(null);
      return;
    }
    if (!user) return;
    setDeleting(true);
    try {
      await deletePrintProject(user.uid, pendingDelete.id);
      // Its collection, link, submissions and their photos go with it. Best
      // effort: CookPilot also removes a collection whose book is gone the
      // next time its link is used.
      if (collectRecipesLive()) void deleteCollectionForProject(pendingDelete.id);
      setAccountProjects((current) => current.filter((project) => project.id !== pendingDelete.id));
      setPendingDelete(null);
    } catch {
      setError("That project couldn’t be deleted. Try again.");
    } finally {
      setDeleting(false);
    }
  }

  /**
   * Renames a project where it is listed, without opening it.
   *
   * Every copy of the book takes the new name together: the account document,
   * this device's shelf copy, and the working copy when this is the book still
   * open on this device. Leaving any of them on the old name would have it
   * come back: a reopen recovers a device copy that differs from the account,
   * and an open book saves its own name on its next autosave.
   */
  async function confirmRename(name: string) {
    const project = pendingRename;
    if (!project) return;
    const isWorkingCopy = meta.projectId === project.id;
    if (localOnlyIds.has(project.id)) {
      renameLocalProject(project.id, name);
      if (isWorkingCopy) setProjectTitle(name);
      setLocalProjects(loadLocalProjects().map(summarizePrintProject));
      setPendingRename(null);
      return;
    }
    if (!user) return;
    setRenaming(true);
    setRenameError(null);
    try {
      const renamed = await renamePrintProject(user.uid, project.id, name);
      renameLocalProject(project.id, name, renamed);
      if (isWorkingCopy) {
        setProjectTitle(name);
        followRenamedRevision(project.id, renamed.fromRevision, renamed.revision);
      }
      setAccountProjects((current) =>
        current.map((entry) =>
          entry.id === project.id
            ? { ...entry, title: name, revision: renamed.revision, updatedAt: renamed.updatedAt }
            : entry,
        ),
      );
      setLocalProjects(loadLocalProjects().map(summarizePrintProject));
      track("project_renamed", { from: "projects", kind: project.kind ?? "printProject" });
      setPendingRename(null);
    } catch {
      setRenameError("We couldn’t rename that project. Try again.");
    } finally {
      setRenaming(false);
    }
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome="page" />
      {/* py-cp-7, not py-cp-8: the CookPilot spacing scale tops out at cp-7
          (32px), so `py-cp-8` was a class Tailwind never emitted — the page had
          no vertical padding at all, which is why the title sat against the
          sticky header and the last row of cards ran into the bottom edge. */}
      <main className="mx-auto w-full max-w-5xl px-cp-4 py-cp-5 sm:px-cp-6 sm:py-cp-7">
        {/* Page header on the same scale as every other standalone page: an h1 at --cp-fs-hero-sm over
            a --cp-fs-body-lg lede. This used to reach for `text-cp-page-title`
            and `text-cp-section-title`, neither of which exists in the Tailwind
            scale — so Tailwind emitted nothing, preflight's `font-size: inherit`
            took over, and the page title rendered at the same plain body size as
            the card titles below it. */}
        {/* One wrapping row: the switch sits at the far right of the title's
            row whenever both fit, on a phone too, and drops onto its own line
            under the title only when they don't (a narrow phone, or larger
            text). It used to stack on every phone, even with room to spare. */}
        <header className="mb-cp-5 flex flex-wrap items-center justify-between gap-x-cp-4 gap-y-cp-3 sm:mb-cp-6">
          <div className="flex min-w-0 items-center gap-cp-3">
            <h1 className={`${PROJECTS_TITLE_SIZE} font-extrabold tracking-[-0.04em] leading-[1.08]`}>
              {showingRecipes ? "Recipes" : "Projects"}
            </h1>
            {/* How many there are, beside the title, once they've loaded. */}
            {showingRecipes && library && libraryRows.length > 0 && (
              <Badge>
                <span className="tabular-nums">{libraryRows.length}</span>
              </Badge>
            )}
          </div>
          {/* Recipes is the account's own list, so it's there once signed in
              (while RECIPES_VIEW_SHOWN). */}
          {user && RECIPES_VIEW_SHOWN && (
            <SegmentedControl<LibraryView>
              // Switching swaps the whole page, so the highlight just moves.
              animate={false}
              label="Show"
              value={view}
              onChange={chooseView}
              options={[
                { id: "recipes", label: "Recipes" },
                { id: "projects", label: "Projects" },
              ]}
            />
          )}
        </header>

        {showingRecipes ? (
          <RecipeLibrary
            rows={libraryRows}
            loading={loading || (!library && !libraryError)}
            loadingMore={libraryLoading}
            error={libraryError}
            onRetry={() => {
              setLibraryError(null);
              void loadYourRecipes();
            }}
            onStart={(chosen, cookbook) => void startFromRecipes(chosen, cookbook)}
            onDelete={deleteFromLibrary}
          />
        ) : loading ? (
          <div className="recipe-loading-state min-h-48"><SpinnerIcon size={ICON_SIZE.lg} /><span>Loading projects…</span></div>
        ) : error && projects.length === 0 ? (
          <div className="rounded-xl border border-line bg-card p-cp-4 text-center sm:p-cp-6">
            <p className="text-error">{error}</p>
            <button type="button" className="btn btn-secondary mt-cp-4" onClick={() => void refresh()}>Try again</button>
          </div>
        ) : projects.length === 0 && !user ? (
          /* Signed out with nothing on this device's shelf either. Telling
             someone who may have a shelf full of books that they have none
             would be a lie — the honest answer is that their library lives in
             an account we can't see yet. */
          <div className="flex flex-col items-center rounded-xl border border-line bg-card px-cp-4 py-cp-5 text-center sm:px-cp-6 sm:py-cp-7">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--cp-accent-warm)]">
              <BookIcon size={28} className="text-[var(--cp-on-accent-warm)]" />
            </div>
            <h2 className="mt-cp-4 text-cp-h2 font-extrabold tracking-[-0.02em]">Sign in to see your projects</h2>
            <p className="mt-cp-2 max-w-sm text-cp-body text-ink-soft leading-relaxed">
              Your cookbooks and recipe cards are saved to your account. Sign in and they’ll be right here.
            </p>
            <button type="button" className="btn btn-primary mt-cp-5" onClick={() => setShowLogin(true)}>
              Sign in
            </button>
            {/* An empty library replaces the two sections, and the "New …"
                buttons live in their headings — so on the one screen where
                someone has nothing to open, there was nothing to start either.
                Signed out that was the whole story: no account, no shelf, no
                way in but the importer on the homepage, which only ever makes
                recipe cards. A cookbook can be bought signed out, so it can be
                started signed out. */}
            <StartNewProject className="mt-cp-5" onStart={startNew} />
          </div>
        ) : projects.length === 0 ? (
          <div className="flex flex-col items-center rounded-xl border border-line bg-card px-cp-4 py-cp-5 text-center sm:px-cp-6 sm:py-cp-7">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--cp-accent-warm)]">
              <BookIcon size={28} className="text-[var(--cp-on-accent-warm)]" />
            </div>
            <h2 className="mt-cp-4 text-cp-h2 font-extrabold tracking-[-0.02em]">No saved projects yet</h2>
            <p className="mt-cp-2 max-w-sm text-cp-body text-ink-soft leading-relaxed">Build a cookbook or a set of recipe cards and it’ll show up here, ready to reopen anytime.</p>
            {/* Says "build a cookbook", and the only button under it went to
                the importer, which makes recipe cards. Now both things the
                sentence offers are things you can press. */}
            <StartNewProject className="mt-cp-5" lead onStart={startNew} />
          </div>
        ) : (
          <>
            {error && <p className="mb-cp-4 rounded-lg border border-[var(--cp-error-border)] bg-[var(--cp-error-soft)] p-cp-3 text-cp-small text-error">{error}</p>}
            <div className="mb-cp-6 flex items-center gap-cp-2">
              <SearchField
                className="flex-1"
                placeholder="Search projects or the recipes in them"
                label="Search projects"
                value={projectQuery}
                onChange={setProjectQuery}
              />
              <MenuChoiceButton
                label="Sort projects"
                icon={<SortIcon size={ICON_SIZE.md} />}
                sections={[{
                  value: projectSort,
                  onChange: setProjectSort,
                  options: [
                    { value: "updated", label: "Recently updated" },
                    { value: "oldest", label: "Oldest first" },
                    { value: "az", label: "A to Z" },
                  ],
                }]}
              />
            </div>
            {/* Both sections always render, even when empty — the "New …"
                button is the point of the empty one, and a section that
                disappears when you have none of that kind hides the only way to
                start one. */}
            {/* Signed out, the shelf only ever holds a bought cookbook or two
                (lib/projectLibrary.ts), so it's one plain list: no "Cookbooks"
                and "Recipe cards" headings over a section that can only be
                empty. Starting something new goes under the list instead. */}
            {(user
              ? ([
                  ["Cookbooks", arrangeProjects(cookbooks), true],
                  ["Recipe cards", arrangeProjects(recipeCardProjects), false],
                ] as const)
              : ([[null, arrangeProjects([...cookbooks, ...recipeCardProjects]), true]] as const)
            ).map(([heading, groupedProjects, isCookbook]) => (
              <section key={heading ?? "shelf"} className="mb-cp-7">
                {heading && (
                <div className="mb-cp-4 flex flex-wrap items-center justify-between gap-cp-3">
                  <h2 className="text-cp-h2 font-extrabold tracking-[-0.02em]">{heading}</h2>
                  {/* Beside the things it makes, so it says which KIND it
                      starts. A single "New cookbook" over both groups was the
                      only way to start anything, and there was no way at all to
                      deliberately start recipe cards. */}
                  {/* On a phone just "New": the heading beside it already
                      names the kind, and the full label crowds the row. */}
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    aria-label={isCookbook ? "New cookbook" : "New recipe cards"}
                    onClick={() => startNew(isCookbook)}
                  >
                    <PlusIcon size={ICON_SIZE.md} />
                    <span className="sm:hidden">New</span>
                    <span className="hidden sm:inline">{isCookbook ? "New cookbook" : "New recipe cards"}</span>
                  </button>
                </div>
                )}
                {groupedProjects.length === 0 ? (
                  <p className="rounded-md border border-dashed border-line-strong px-cp-5 py-cp-5 text-cp-small text-ink-soft">
                    {projectQuery.trim()
                      ? `No ${heading === null ? "projects" : isCookbook ? "cookbooks" : "recipe cards"} match.`
                      : isCookbook
                        ? "No cookbooks yet. Any set of recipes can be made into a cookbook."
                        : "No recipe cards yet."}
                  </p>
                ) : (
                <ul className="grid gap-cp-3 sm:grid-cols-2 sm:gap-cp-4 lg:grid-cols-3">
              {groupedProjects.map((project) => (
                <li key={project.id} className="project-card group relative flex overflow-hidden rounded-md border border-line bg-card transition-colors hover:border-line-strong sm:min-h-44 sm:flex-col">
                  <Link
                    href={`/print?project=${encodeURIComponent(project.id)}`}
                    className="absolute inset-0 z-10 rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--cp-accent)]"
                    aria-label={`Open ${projectListTitle(project)}`}
                  />
                  <ProjectCover project={project} />
                  <div className="flex min-w-0 flex-1 flex-col px-cp-3 py-cp-2 sm:p-cp-4">
                    <div className="flex items-start justify-between gap-cp-3">
                      <div className="min-w-0">
                        {/* The section heading already says which kind, so a
                            phone leaves the label off. */}
                        <span className="hidden text-cp-label font-bold uppercase tracking-wide text-ink-soft sm:inline">
                          {project.kind === "printProject" ? "Recipe cards" : "Cookbook"}
                        </span>
                        {/* A card title sits UNDER the section heading in the
                            hierarchy, so it takes --cp-fs-body, not the section
                            heading's size. */}
                        <h3 className="line-clamp-2 text-cp-body font-bold leading-snug sm:mt-cp-1">
                          {projectListTitle(project)}
                        </h3>
                      </div>
                      <div className="hidden shrink-0 items-center gap-cp-1 sm:flex">
                        <IconButton
                          className="project-card__action icon-button--compact relative z-20"
                          aria-label={`Rename ${projectListTitle(project)}`}
                          title="Rename"
                          onClick={() => {
                            setRenameError(null);
                            setPendingRename(project);
                          }}
                        >
                          <PencilIcon size={ICON_SIZE.sm} />
                        </IconButton>
                        {/* No delete on a book someone paid for (projectDeletable). */}
                        {projectDeletable(project, projectPurchased(project)) && (
                          <IconButton className="project-card__action icon-button--compact relative z-20" tone="danger" aria-label={`Delete ${project.title || "project"}`} onClick={() => setPendingDelete(project)}>
                            <TrashIcon size={ICON_SIZE.sm} />
                          </IconButton>
                        )}
                      </div>
                    </div>
                    <div className="mt-cp-1 flex flex-wrap items-center gap-cp-2 text-cp-caption text-ink-soft sm:mt-cp-3">
                      <span>{project.recipeCount} recipe{project.recipeCount === 1 ? "" : "s"}</span>
                      <span aria-hidden>·</span>
                      <span>Updated {projectDate(project)}</span>
                    </div>
                    {/* Purchase state is a cookbook-only concept — recipe cards
                        are free and always were, so a "No purchase needed" badge
                        on them answered a question nobody had asked, and raised
                        the idea that they might cost something. */}
                    {project.kind !== "printProject" && !partnerIds.has(project.id) && (
                      <div className="mt-cp-1 flex flex-wrap items-center gap-cp-2 sm:mt-cp-3">
                        {/* A book on this device's shelf has no account
                            document behind it, so `purchasedIds` (built from
                            the account's unlock collections) can't speak for
                            it. Its unlock lives in the local map — which is
                            exactly where a signed-out purchase is recorded
                            until the webhook's TRANSFER event lands.

                            No "On this device" badge any more: the only
                            local-only book that reaches this list is a paid
                            one, and where the bytes happen to sit is our
                            problem rather than something to label. */}
                        {(() => {
                          const badge = cookbookPurchaseBadge({
                            purchased: localOnlyIds.has(project.id)
                              ? isCookbookProjectUnlocked(project.id)
                              : purchasedIds.has(project.id),
                            // Unknown yet reads as Studio: nothing unbought is
                            // said until the plan is known.
                            ownsStudio: ownsStudio !== false,
                          });
                          if (badge === "purchased")
                            return <Badge tone="success"><CheckIcon size={ICON_SIZE.sm} /> Purchased</Badge>;
                          return badge === "not_purchased" ? <Badge>Not purchased</Badge> : null;
                        })()}
                      </div>
                    )}
                    {/* A paid book that the account does not hold yet is the
                        one case worth a line, and the line is about the
                        PURCHASE, not about storage: signing in is how it
                        follows you to another device. "Open it and it'll save
                        to your account" is gone — a click that silently
                        changes where your work lives is not an explanation. */}
                    {localOnlyIds.has(project.id) && !user && (
                      <p className="mt-cp-2 text-cp-caption text-ink-soft leading-snug">
                        <button
                          type="button"
                          className="relative z-20 underline underline-offset-2"
                          onClick={() => setShowLogin(true)}
                        >
                          Sign in
                        </button>{" "}
                        to keep this on your other devices.
                      </p>
                    )}
                    {/* On a phone they sit under the text (Amelia, 2026-12-03); a
                        computer keeps them beside the title. The negative margin
                        lines the first glyph up with the text. Both copies take
                        the compact 30px size, no bigger than the "New" button
                        over them (e2e/projects-tile-actions.spec.ts). */}
                    <div className="-ml-cp-2 mt-auto flex items-center gap-cp-1 pt-cp-1 sm:hidden">
                      <IconButton
                        className="project-card__action icon-button--compact relative z-20"
                        aria-label={`Rename ${projectListTitle(project)}`}
                        title="Rename"
                        onClick={() => {
                          setRenameError(null);
                          setPendingRename(project);
                        }}
                      >
                        <PencilIcon size={ICON_SIZE.sm} />
                      </IconButton>
                      {/* No delete on a book someone paid for (projectDeletable). */}
                      {projectDeletable(project, projectPurchased(project)) && (
                        <IconButton className="project-card__action icon-button--compact relative z-20" tone="danger" aria-label={`Delete ${project.title || "project"}`} onClick={() => setPendingDelete(project)}>
                          <TrashIcon size={ICON_SIZE.sm} />
                        </IconButton>
                      )}
                    </div>
                  </div>
                  {/* On a phone the row is a list item, so a chevron at its
                      far right says it opens. The whole card is the link. */}
                  <span className="flex flex-shrink-0 items-center pr-cp-3 text-ink-soft sm:hidden" aria-hidden>
                    <ChevronRightIcon size={ICON_SIZE.md} />
                  </span>
                </li>
              ))}
                </ul>
                )}
                {heading === null && <StartNewProject className="mt-cp-5" onStart={startNew} />}
              </section>
            ))}
          </>
        )}
      </main>

      {/* The same footer the rest of the site has. This page is where someone
          goes looking for work they cannot find, which is exactly when they
          want Contact us and the FAQ — and it was the one page without them. */}
      <SiteFooter />

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete project?"
        description={<>“{pendingDelete ? projectListTitle(pendingDelete) : ""}” will be permanently removed from your account.</>}
        confirmLabel="Delete project"
        confirmIcon={<TrashIcon size={ICON_SIZE.sm} />}
        busy={deleting}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDelete()}
      />

      <RenameProjectDialog
        open={pendingRename !== null}
        name={pendingRename ? projectListTitle(pendingRename) : ""}
        busy={renaming}
        error={renameError}
        onCancel={() => setPendingRename(null)}
        onSave={(name) => void confirmRename(name)}
      />

      {showLogin && !user && <CookPilotLoginDialog onClose={() => setShowLogin(false)} onAuthenticated={() => setShowLogin(false)} />}
    </div>
  );
}
