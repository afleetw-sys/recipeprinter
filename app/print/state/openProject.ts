"use client";

/**
 * Opening a saved project on the print page, and whether this book is kept
 * automatically (the `BookSession` owner, docs/print-architecture.md; roadmap
 * Initiative 1, A-3): loading an account project by id, applying its content
 * once both stores are ready, adopting a project made signed out, and the
 * autosave policy that follows from where the book came from. Moved out of
 * the page unchanged, as one block: its effects run in the same order, at
 * the same point in the page, as before.
 */
import { Dispatch, MutableRefObject, SetStateAction, useEffect, useRef, useState } from "react";
import type { useQueue } from "@/lib/queue";
import type { useProjectMeta } from "@/lib/project";
import type { useBookIdentity } from "./bookSession";
import { isBookPage } from "@/lib/bookPages";
import { savedProjectOpensAsCookbook, metaFromProject, loadPrintProject, loadPrintProjectHead } from "@/lib/printProjects";
import { loadLocalProject, workingCopyAsProject } from "@/lib/localProjects";
import { newerLocalCopy } from "@/lib/unsavedLocalCopy";
import { markWorkingCopyEdited, rememberWorkingBase, unsavedEditsBase } from "@/lib/workingBase";
import { importsKnownUnlimited } from "@/lib/importMeter";
import { captureImportStartsFresh } from "@/lib/recipePrinterPurchases";
import { track } from "@/lib/analytics";
import { readCurrentPrintJobIds } from "@/lib/queue";
import type { PrintCardSize, PrintProject, PrintProjectSettings, QueueItem, RecipePrintTemplate } from "@/types/recipe";
import { hasPendingImport, takePendingImport } from "@/lib/pendingImport";
import { hasSomethingToSave, keepsItself, LOADED_BASELINE } from "@/lib/printAutosave";
import { User } from "firebase/auth";
import { AccountSaveStatus } from "@/components/AccountControl";
import { CustomerInfoLoadStatus, EffectiveCustomerInfo } from "@/lib/proAccessFallback";

export interface OpenProjectDeps {
  accountProjectId: string | null;
  setProjectLoading: Dispatch<SetStateAction<boolean>>;
  cookPilotAuthReady: boolean;
  projectMeta: ReturnType<typeof useProjectMeta>;
  queue: ReturnType<typeof useQueue>;
  replaceJob: Dispatch<SetStateAction<string[] | null>>;
  applySavedSettings: (saved: PrintProjectSettings) => void;
  identity: ReturnType<typeof useBookIdentity>;
  cookPilotUser: User | null;
  projectRevisionRef: MutableRefObject<number>;
  lastSavedFingerprintRef: MutableRefObject<string | null>;
  lastAttemptedFingerprintRef: MutableRefObject<string | null>;
  lastSavedCookbookModeRef: MutableRefObject<boolean>;
  setSaveStatus: Dispatch<SetStateAction<AccountSaveStatus | null>>;
  setProjectAccess: Dispatch<SetStateAction<"needs-auth" | "missing" | "failed" | null>>;
  savedProjectIdRef: MutableRefObject<string | null>;
  cookbookProjectId: string;
  cookbookMode: boolean;
  initialQueueIdsRef: MutableRefObject<Set<string>>;
  idsParam: string;
  consumedPendingImportRef: MutableRefObject<boolean>;
  beginCookbookBuild: ({ offerAfter, followImport, }?: { offerAfter?: boolean; followImport?: boolean; }) => void;
  effectiveCustomerInfo: EffectiveCustomerInfo;
  template: RecipePrintTemplate;
  cardSize: PrintCardSize;
  customerInfoStatus: CustomerInfoLoadStatus;
  savedProjectId: string | null;
  items: QueueItem[] | null;
  everKeptProjectId: string | null;
  projectLoading: boolean;
  projectAttachChecked: boolean;
  cookbookBuilding: boolean;
  saveInFlightRef: MutableRefObject<boolean>;
  quietFirstSaveRef: MutableRefObject<boolean>;
  handleSaveProject: (projectIdOverride?: string) => Promise<void>;
}

export function useOpenProject({ accountProjectId, setProjectLoading, cookPilotAuthReady, projectMeta, queue, replaceJob, applySavedSettings, identity, cookPilotUser, projectRevisionRef, lastSavedFingerprintRef, lastAttemptedFingerprintRef, lastSavedCookbookModeRef, setSaveStatus, setProjectAccess, savedProjectIdRef, cookbookProjectId, cookbookMode, initialQueueIdsRef, idsParam, consumedPendingImportRef, beginCookbookBuild, effectiveCustomerInfo, template, cardSize, customerInfoStatus, savedProjectId, items, everKeptProjectId, projectLoading, projectAttachChecked, cookbookBuilding, saveInFlightRef, quietFirstSaveRef, handleSaveProject }: OpenProjectDeps) {
  /**
   * Show the loading state the moment a DIFFERENT project is asked for.
   *
   * `projectLoading` is seeded from `useState(Boolean(accountProjectId))`,
   * which only runs when this page mounts. Opening a project from the account
   * menu while already on /print is a client-side navigation: the query
   * changes, the component does not remount, and the initialiser never runs
   * again. So the deck went on painting the project already open until the
   * load below finished and swapped it — the flash of the wrong book.
   *
   * Keyed on the id rather than on a boolean, so re-landing on the project
   * that is already open stays quiet instead of flashing a loader at someone
   * who is already looking at what they asked for.
   */
  /**
   * Whether an import was waiting for this page when it mounted.
   *
   * A lazy `useState` initializer, so it is answered on the first render and
   * never changes afterwards: the effect below consumes the payload, and a
   * value that flipped back to false at that moment would pull the workspace
   * out from under the recipes it had just let in.
   */
  const [importInbound] = useState(() => hasPendingImport());
  const loadedProjectIdRef = useRef<string | null>(accountProjectId);
  useEffect(() => {
    if (!accountProjectId) return;
    if (loadedProjectIdRef.current === accountProjectId) return;
    loadedProjectIdRef.current = accountProjectId;
    setProjectLoading(true);
  }, [accountProjectId, setProjectLoading]);
  /**
   * Which project's recipes are actually sitting in the deck right now.
   *
   * `projectLoading` above cannot answer this on its own, because an effect
   * runs AFTER the commit it belongs to: for the one render between the URL
   * changing and that effect firing, the page is asked for project B while
   * still holding project A's content and still believing it is not loading.
   * The browser is free to paint that render, and it does — the flash.
   *
   * What it flashes depends on what was open. Switching books, it is a frame
   * of the previous book; arriving from a workspace with nothing in it, `items`
   * is `[]` and it is a frame of the empty state, which reads as "your cookbook
   * is gone" for exactly as long as the load takes.
   *
   * So the deck's identity is compared during RENDER, where there is no gap to
   * paint into. The ref advances in `applyProject`, when content genuinely
   * arrives — not when the load is merely requested, or the same frame would
   * be uncovered again one step later.
   */
  const appliedProjectIdRef = useRef<string | null>(null);
  const projectContentPending =
    Boolean(accountProjectId) && appliedProjectIdRef.current !== accountProjectId;
  useEffect(() => {
    if (!accountProjectId || !cookPilotAuthReady || !projectMeta.hydrated || !queue.hydrated) return;

    /**
     * A book filed on this device by leaving the workspace (lib/localProjects).
     * Consulted whether or not anyone is signed in, because a book on the shelf
     * belongs to the browser, not to an account — which is the whole reason the
     * shelf exists.
     */
    const shelved = loadLocalProject(accountProjectId);
    /**
     * This tab's own working copy, when it is this very book: a tab reopened
     * after closing recovers it from the device mirrors. Taken now, before
     * anything below replaces it.
     */
    const workingCopy =
      projectMeta.meta.projectId === accountProjectId ? workingCopyAsProject(queue.items, projectMeta.meta) : null;

    /**
     * Loads a project into the working copy.
     *
     * `source` decides what happens to the SAVE identity afterwards, which is
     * the only way the two sources differ:
     *
     *  - `account` — this document already exists in Firestore under this id, so
     *    adopt its revision and identity and start from a clean "Saved" state.
     *  - `shelf` — it doesn't exist in any account yet, so leave the save
     *    identity unset. For a signed-in cook that means the next autosave takes
     *    the ADOPTION path (`adoptAnonymousProject`), which migrates the book's
     *    anonymous photo assets and re-keys its cookbook unlock — exactly what
     *    moving a device-local book into an account has to do. Deliberately no
     *    `LOADED_BASELINE` sentinel either: that sentinel exists to stop a freshly
     *    loaded account document re-saving itself unchanged, and here the save
     *    is the point. Opening a shelved book while signed in files it to the
     *    account, which is the product's rule for cookbooks.
     */
    const applyProject = (project: PrintProject, source: "account" | "shelf" | "recovered", account?: PrintProject) => {
        // The deck now holds this project. Read during render to keep the
        // previous project (or an empty workspace) off screen until here.
        appliedProjectIdRef.current = accountProjectId;
        const loadedItems = project.sections.flatMap((section) => section.items);
        queue.replaceAll(loadedItems);
        replaceJob(loadedItems.map((item) => item.id));
        // Every part of the saved book, read the way the save wrote it (see
        // `metaFromProject`, tested as a round trip with the save).
        projectMeta.replaceMeta(metaFromProject(project));
        applySavedSettings(project.settings);
        if (source === "recovered" && account) {
          // The device's copy is on screen; the account's document is still
          // where it belongs. Take that document's identity and revision, and
          // leave no baseline, so the autosave sees these edits for what they
          // are and writes them up. See lib/unsavedLocalCopy.
          identity.attach(cookPilotUser!.uid, account.id, Number(account.revision ?? 0), "recovered", Number(account.updatedAt) || null);
          rememberWorkingBase(account.id, projectRevisionRef.current);
          markWorkingCopyEdited();
          lastSavedFingerprintRef.current = null;
          lastAttemptedFingerprintRef.current = null;
          lastSavedCookbookModeRef.current = savedProjectOpensAsCookbook(account);
        }
        if (source === "account") {
          identity.attach(cookPilotUser!.uid, project.id, Number(project.revision ?? 0), "opened", Number(project.updatedAt) || null);
          rememberWorkingBase(project.id, projectRevisionRef.current);
          lastSavedFingerprintRef.current = LOADED_BASELINE;
          // Whatever this document loaded as IS the last thing it was saved
          // as — the same value just used to set `cookbookMode` above, so a
          // reopened project starts agreeing with itself.
          lastSavedCookbookModeRef.current = savedProjectOpensAsCookbook(project);
          setSaveStatus("saved");
        }
    };

    // Signed out there is no account to ask, so the shelf is the only answer
    // available — and for a book built or bought while signed out, it is the
    // right one. Only when the shelf has nothing either is "sign in" the honest
    // thing to say.
    if (!cookPilotUser) {
      if (shelved) {
        applyProject(shelved, "shelf");
        setProjectLoading(false);
        setProjectAccess(null);
        return;
      }
      setProjectLoading(false);
      setProjectAccess("needs-auth");
      return;
    }

    let cancelled = false;
    setProjectLoading(true);
    setProjectAccess(null);
    loadPrintProject(cookPilotUser.uid, accountProjectId)
      .then((project) => {
        if (cancelled) return;
        // The account copy is authoritative when it exists; the shelf is the
        // fallback for a book that hasn't been adopted into this account yet.
        if (project) {
          // …unless this device holds that same version plus edits the account
          // never received (the tab closed before autosave landed). Then the
          // device copy opens, and saves itself. Freshest first: the live
          // working copy, then what was filed on the way out.
          const unsaved = newerLocalCopy(project, [workingCopy, shelved]);
          if (unsaved) {
            applyProject(unsaved, "recovered", project);
            track("unsaved_edits_recovered", { source: unsaved === workingCopy ? "working_copy" : "shelf" });
            return;
          }
          applyProject(project, "account");
          return;
        }
        if (shelved) {
          applyProject(shelved, "shelf");
          return;
        }
        setProjectAccess("missing");
      })
      .catch((error) => {
        if (cancelled) return;
        console.warn("RecipePrinter: could not open project", error);
        /**
         * A failed read is the absence of an answer, not proof the account
         * lacks the book — so this must NOT fall back to the shelf.
         *
         * It used to, on the reasoning that showing a copy we are holding beats
         * showing an error page about it. The reasoning was right about what a
         * cook wants to see and wrong about what the fallback does, because
         * this page has no way to show a shelved book without also arming a
         * write of it. `applyProject(…, "shelf")` deliberately leaves the save
         * identity unset, which routes the next autosave — and there is always
         * a next autosave, within 1.5s, with no edit required — through
         * `adoptAnonymousProject`, which takes the destination's revision
         * rather than checking it and therefore cannot conflict.
         *
         * So the old fallback spent a transient failure replacing a book edited
         * on another device with whatever this one last filed on its way out.
         * A book edited on a laptop and then opened on a phone with one bar is
         * the whole scenario.
         *
         * The `failed` screen below already says the true thing ("Your project
         * is safe, so it's worth another try") and its action is a reload,
         * which is a real fix for a read that failed once. The shelf copy is
         * untouched on disk and still listed in /projects either way.
         */
        setProjectAccess("failed");
      })
      .finally(() => {
        if (!cancelled) setProjectLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // The hydration methods are stable; the URL/account are the load identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountProjectId, cookPilotAuthReady, cookPilotUser?.uid, projectMeta.hydrated, queue.hydrated]);
  // A working copy keeps its project id in session/local storage, but only the
  // ?project= loader above knows that id already has a saved document behind it.
  // Arriving on /print without the param — the workspace's Print button, a
  // reload, a return visit — therefore left `savedProjectIdRef` null on a book
  // that was already saved, and the next autosave took the adoption path. So
  // reattach to the existing document before any save can run.
  useEffect(() => {
    if (accountProjectId) {
      identity.markChecked(cookPilotUser?.uid ?? null);
      return;
    }
    if (!cookPilotAuthReady || !projectMeta.hydrated) return;
    // Signed out there is nothing to attach to, and — this is the part that
    // matters — nothing has been checked. Claiming otherwise used to leave the
    // flag standing at `true` from the signed-out session, so the save that
    // fires on signing in read a check belonging to no account and went ahead
    // without one. Every consumer of this flag is already paired with a
    // signed-in test, so leaving it unset here costs nothing and makes signing
    // in wait for its own answer.
    if (!cookPilotUser) return;
    if (savedProjectIdRef.current) {
      identity.markChecked(cookPilotUser.uid);
      return;
    }
    const account = cookPilotUser.uid;
    let cancelled = false;
    // Identity and revision only — the local copy is the newer draft here, so
    // its content must still autosave up to the document it belongs to. This
    // used to call `loadPrintProject`, which meant fetching the entire book to
    // read two numbers and throw the rest away, on every signed-in load of the
    // app's main screen.
    loadPrintProjectHead(cookPilotUser.uid, cookbookProjectId)
      .then((head) => {
        if (cancelled || !head) return;
        // This device still holds edits the account never got: a save failed
        // (offline, or a book too big for one document) and the page reloaded.
        // Marking the copy as in step and saying "Saved" here meant nothing
        // ever wrote them, and reopening the book from Projects after the tab
        // closed opened the account's older copy over them. So the edits stay
        // marked unsaved and are written against the version they were made
        // from: if the account has moved on since, that is the conflict prompt,
        // not an overwrite.
        const unsavedFrom = unsavedEditsBase(head.id);
        if (unsavedFrom !== null) {
          identity.attach(account, head.id, unsavedFrom, "reattached_unsaved", head.updatedAt ?? null);
          // Null, not LOADED_BASELINE: the live document differs from what the
          // account holds, so the autosave writes it.
          lastSavedFingerprintRef.current = null;
          lastSavedCookbookModeRef.current = cookbookMode;
          return;
        }
        identity.attach(account, head.id, head.revision, "reattached", head.updatedAt ?? null);
        rememberWorkingBase(head.id, head.revision);
        // The other reattach path (the `?project=` loader above) sets these
        // same three right after finding its match; this one didn't, which
        // is the whole bug report — a refresh restored the ID (autosave
        // correctly kept targeting the real document) but never told
        // `saveStatus` or the header about it, so the Save button came back
        // for a project that was never actually unsaved.
        setSaveStatus("saved");
        // `LOADED_BASELINE` is a sentinel the autosave effect below already
        // knows how to consume: it seeds the real fingerprint from the
        // live document on its first pass instead of comparing against
        // nothing, which is what a bare `null` here would do — declaring
        // an untouched reload "changed" and firing a real save at nothing.
        lastSavedFingerprintRef.current = LOADED_BASELINE;
        // `loadPrintProjectHead` reads identity and revision only (see its
        // own doc comment) — not settings, so there's no saved `cookbookMode`
        // to read here the way the full-project loader above has one. The
        // live value is the right stand-in: nothing has changed it since
        // the save this is reattaching to, or there'd be a real edit to
        // autosave in the first place.
        lastSavedCookbookModeRef.current = cookbookMode;
      })
      .catch((error) => {
        console.warn("RecipePrinter: could not match the working copy to a saved project", error);
      })
      .finally(() => {
        if (!cancelled) identity.markChecked(account);
      });
    return () => {
      cancelled = true;
    };
    // projectMeta.hydrated gates the id; the hydration methods themselves are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountProjectId, cookPilotAuthReady, cookPilotUser?.uid, projectMeta.hydrated, cookbookProjectId]);
  useEffect(() => {
    if (accountProjectId || !queue.hydrated) return;
    // Read the already-hydrated in-memory queue rather than re-reading (and
    // re-parsing) sessionStorage — the hook hydrated it from the same source on
    // mount. `queue.items` is read as a one-shot snapshot at hydration (and on
    // any ?ids= change), NOT a reactive dependency: re-running on every parse
    // would reset `initialQueueIdsRef` and clobber the merged/edited selection.
    const fullQueue = queue.items;
    initialQueueIdsRef.current = new Set(fullQueue.map((it) => it.id));
    const byId = new Map(fullQueue.map((it) => [it.id, it]));
    const idsFromUrl = idsParam.split(",").map((s) => s.trim()).filter(Boolean);
    const ids =
      (idsFromUrl.length > 0 ? idsFromUrl : readCurrentPrintJobIds()) ??
      fullQueue.filter((it) => it.status === "ready").map((it) => it.id);
    // Preserve the order from the current print job, keeping only ids that
    // resolve to a ready recipe or one of the book's own pages — the same set
    // `items` would project (see `projectPrintJob`).
    const printIds = ids.filter((id) => {
      const it = byId.get(id);
      return Boolean(it && it.status === "ready" && (it.recipe || isBookPage(it)));
    });
    replaceJob(printIds);
    // queue.items is read as an intentional snapshot (see above), not a trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountProjectId, idsParam, queue.hydrated]);
  /**
   * Capture → app handoff: finish the import a visitor started on a landing page.
   *
   * This used to happen on the home page, which is where the SEO capture blocks
   * pushed to. It lands here now because this is where the recipe becomes a
   * thing you can look at: the same paste used to arrive as a row in a list with
   * a Clear all over it, on a page that empties itself on arrival, which taught
   * brand-new visitors that the app holds a cart before it had shown them a
   * single printed card.
   *
   * Deliberately declared AFTER the job bootstrap above, and gated on the same
   * `queue.hydrated`, so effects run in that order: the bootstrap snapshots
   * `initialQueueIdsRef` from the hydrated queue first, which is what makes the
   * item this adds afterwards read as `isOursToAwait`. Get that the wrong way
   * round and the import is born already excluded, and never shows a placeholder
   * or a page.
   *
   * Consumed exactly once per mount, and consume-and-delete at the storage layer
   * (see lib/pendingImport), so a refresh can't re-import.
   *
   * On the home page this raced the mount-clear, and only a ref ordering kept
   * the two apart. Nothing here clears anything, so there is no race left.
   */
  useEffect(() => {
    if (!queue.hydrated || consumedPendingImportRef.current) return;
    consumedPendingImportRef.current = true;
    let cancelled = false;
    void takePendingImport().then((pending) => {
      if (cancelled || !pending) return;
      // The homepage's Cookbook tab carries its choice the same way "New
      // cookbook" from the library does — `cookbookIntent` on project meta,
      // set by `startNewProject({ cookbook: true })` right before the
      // handoff. Consumed HERE rather than left to the separate
      // cookbookIntent effect further down: that one waits on `items` to
      // finish hydrating, and the recipe this same pending import is about
      // to start parsing can resolve before it gets there. A roundup link or
      // a multi-recipe photo blooms into every recipe it found only while
      // `cookbookMode` is already true (see `singleRecipeOnlyRef` in
      // lib/queue.ts) — so the scaffold has to land before `queue.addX`
      // below, not sometime after it.
      //
      // `offerAfter: true`, unlike the library's "New cookbook" flow: the
      // homepage tab dropped its own pricing banner in favor of this dialog
      // doing that job once the book is actually built, over the finished
      // article rather than a bare choice of tabs.
      // The book is switched on inside `beginCookbookBuild`'s timer, after
      // the import below has already started, so the queue's own cookbook
      // gate still reads "cards" for it. Saying so here keeps the import
      // meter off a recipe that is landing in a book (lib/importMeter).
      const intoNewBook = Boolean(projectMeta.meta.cookbookIntent && !projectMeta.meta.cookbookMode);
      if (intoNewBook) {
        projectMeta.clearCookbookIntent();
        // A book made from recipe cards had its own dialog first, so it skips
        // the welcome (see MakeCookbookDialog).
        beginCookbookBuild({ offerAfter: !projectMeta.meta.bookFromCards, followImport: pending.kind !== "empty" });
      }
      const importOptions = { meterExempt: intoNewBook };
      // A cookbook begun with nothing in it: the book is built above, and
      // there is no recipe to add.
      if (pending.kind === "empty") return;
      // A landing page's capture block means "start me a fresh recipe",
      // never "add to whatever is already open" — the whole point of that
      // page is a free, single-recipe import (see SeoCapture's own file
      // comment). Import one, then use Back to return to the SEO page you
      // came from (the project you just built is still sitting on /print)
      // and submit a second link there, and it used to land in that SAME
      // project — which on the free tier meant either silently growing a
      // batch-print job nobody paid for, or (an earlier version of this
      // fix) refusing the second recipe outright. Neither is right: the
      // cook didn't ask to combine two recipes, they asked to import a
      // different one. Clearing first makes the second import replace the
      // first, the same "fresh start" the capture block always promised —
      // and it only applies on the free tier, where nothing could have
      // been printed as a batch anyway; Pro and cookbook mode keep
      // accumulating recipes across imports, same as before.
      //
      // Recomputed here rather than reusing the outer `multiRecipeAddLocked`
      // on purpose: that one is derived from `items`, which is itself
      // projected through `jobIds` — and `jobIds` is only set by a LATER
      // bootstrap effect that reads a separately-persisted job-id list,
      // which can still be empty on a brand-new mount even once the queue
      // itself already holds the earlier recipe. `queue.items` doesn't go
      // through that second hop: `useQueue`'s hydration sets it in the same
      // batch as `hydrated`, so it's already correct the moment this effect
      // (gated on `queue.hydrated`) runs — which is exactly the fresh-mount
      // case this happens in (Back always remounts this page).
      const recipeCountNow = queue.items.filter(
        (it) => it.status === "ready" && Boolean(it.recipe),
      ).length;
      //
      // This runs before the purchase SDK has answered, so a Pro member is
      // told apart by what this browser last knew (`captureImportStartsFresh`).
      // Without that, every import a Pro member sent from a landing page
      // wiped the recipes they had paid to print together.
      const startsFresh = captureImportStartsFresh({
        customerInfo: effectiveCustomerInfo.customerInfo,
        cookbookMode,
        template,
        cardSize,
        recipeCount: recipeCountNow,
        entitlementLoaded: customerInfoStatus === "ok",
        rememberedPro: importsKnownUnlimited(),
      });
      if (startsFresh) queue.clear();
      if (pending.kind === "url") queue.addUrl(pending.url, importOptions);
      else if (pending.kind === "text") queue.addText(pending.text, importOptions);
      // A library pick of several was allowed by the page it was made on,
      // which had already read the account as Pro (see `pickedAsMulti`).
      else if (pending.kind === "ready")
        queue.addReadyRecipes(pending.recipes, { ...importOptions, pickedAsMulti: pending.recipes.length > 1 });
      // Files, not data URLs: the decode now happens HERE, inside `runParse`,
      // so the placeholder row goes up first and the photo is worked on in
      // front of the cook instead of behind a spinner on the page they left.
      else if (pending.kind === "imageFiles") queue.addImageFiles(pending.files, pending.label, importOptions);
      else if (pending.kind === "images") queue.addImages(pending.images, pending.label, importOptions);
    });
    return () => {
      cancelled = true;
    };
    // The queue's add methods are stable; `hydrated` is the only real trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queue.hydrated]);
  /**
   * Whether this project exists in the account — not merely whether someone is
   * signed in. `savedProjectId` is set by a save, by adopting an anonymous
   * draft, and by opening a project from the profile; it is null for a draft
   * nobody has kept yet.
   *
   * Two things hang off it. The bar shows the project's NAME only once there is
   * a project to name (until then the name is a stand-in derived from the first
   * recipe, and renaming it would change something nothing remembers). And
   * saving becomes automatic: once a copy exists, every later edit belongs to
   * it, and asking someone to press Save again to keep a book they already told
   * us to keep is asking them to do our bookkeeping.
   */
  const savedToProfile = Boolean(cookPilotUser) && savedProjectId !== null;
  /**
   * Which projects write themselves to the account, without being asked: the
   * ones somebody asked us to keep, and only those. One rule, both kinds.
   *
   * Once a copy exists, every edit after that is an edit to a thing in your
   * library, so it goes there on its own. Until then nothing is written and the
   * bar makes no claim. What starts the first copy is `keptAutomatically` (a
   * cookbook, or a second recipe) or a signed-out cook signing in to keep it.
   *
   * Cookbooks used to be exempt — `isCookbookDocument` was ORed in here, so a
   * book autosaved from its first edit on the reasoning that building one was
   * deliberate enough to count as asking. Two things were wrong with that. A
   * card job that had once been a cookbook still carries the book in
   * `stashedCookbook`, so it counted too: printing a few cards, looking at what
   * a cookbook would be, and coming back put an ordinary print job into the
   * autosaving state — which is where the header went quiet and said "Saved"
   * about a document nobody had asked for. And a save that happens without
   * being asked is a save nobody watches: when one silently stopped landing,
   * there was no button and no moment where a cook could have noticed.
   */
  const autosaveEnabled = savedToProfile;
  /**
   * `autosaveEnabled` alone answers "has this document ever been saved" —
   * not "has THIS MODE of it." Comparing `lastSavedCookbookModeRef` (set on
   * every successful save and on load — see its own comment) against the
   * CURRENT `cookbookMode` is what closes the gap: a cards project already
   * saved keeps autosaving cards edits normally (the two already agree), but
   * the moment `cookbookMode` flips to `true` in memory without a save
   * having happened yet, they disagree and every automatic save site below
   * stands down until an explicit Save press brings them back into
   * agreement. Explicit saves (a button press, a completed purchase, the
   * sign-in-intent replay) are untouched by this — they should always be
   * allowed to save regardless of which mode was last agreed to, since an
   * explicit save is exactly what restores agreement.
   */
  const autosaveEnabledForCurrentMode = autosaveEnabled && lastSavedCookbookModeRef.current === cookbookMode;
  /**
   * The two kinds of job a signed-in cook never has to ask us to keep.
   *
   * A cookbook is kept from the moment it exists: it is deliberate, and it is
   * the thing most worth not losing. A card job is kept once it has a second
   * recipe: one recipe is a quick print that should not feel like a project,
   * two is something a cook is putting together and will want back. Neither
   * has a Save button. Below that (one card) nothing is written until the job
   * grows or somebody presses the save cloud, and a job saved once stays kept
   * (`everKeptProjectId`).
   *
   * This is the one save nobody presses. It fires once per project, after the
   * build reveal has finished so the book that lands is the finished one and
   * not the empty shell, and it hands over to the ordinary autosave the moment
   * it lands (`savedProjectId` is set, and `lastSavedCookbookModeRef` now
   * agrees with the mode). It is level-triggered, not an event on "a recipe
   * was added": a job that reaches two recipes while signed out is kept the
   * moment its cook signs in, and a job restored with several recipes is not a
   * quick print either.
   *
   * The reasons cookbooks lost this before are answered differently. A card
   * job that was once a cookbook no longer counts as one — the switch back to
   * recipe cards is gone, and this reads `cookbookMode`, never the stash. And
   * the save is not silent: the header says "Saving…" then "Saved", the first save of a card job says so in a toast,
   * and a failure surfaces in the header with a retry.
   */
  const keptOnItsOwnRef = useRef<string | null>(null);
  const keptAutomatically = keepsItself({
    cookbookMode,
    recipeCount: items?.length ?? 0,
    cardsFromCookbook: projectMeta.meta.cardsFromCookbook,
    askedToKeep: everKeptProjectId !== null && everKeptProjectId === cookbookProjectId,
  });
  useEffect(() => {
    if (!cookPilotUser || !keptAutomatically || savedToProfile) return;
    if (projectLoading || !projectAttachChecked || cookbookBuilding || !items) return;
    if (!hasSomethingToSave({ itemCount: items.length, cookbook: cookbookMode })) return;
    if (keptOnItsOwnRef.current === cookbookProjectId) return;
    keptOnItsOwnRef.current = cookbookProjectId;
    // A save is already carrying this job (a sign-in intent replayed just
    // before this ran). It reports itself, and a failure has its own retry.
    if (saveInFlightRef.current) return;
    quietFirstSaveRef.current = cookbookMode;
    void handleSaveProject();
    // handleSaveProject reads the latest render state, like the autosave below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cookPilotUser,
    keptAutomatically,
    savedToProfile,
    projectLoading,
    projectAttachChecked,
    cookbookBuilding,
    items,
    cookbookProjectId,
  ]);

  return { autosaveEnabledForCurrentMode, savedToProfile, keptOnItsOwnRef, importInbound, projectContentPending };
}
