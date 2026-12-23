"use client";

/**
 * Between recipe cards and a cookbook (the `cookbook` feature,
 * docs/print-architecture.md; roadmap Initiative 1, A-3): the Make a cookbook
 * and Print as cards dialogs, the copies a new job starts from, leaving for
 * it, and filling a new book from the cards it was made from. Moved out of the
 * page unchanged; its one effect keeps its place among the page's effects.
 */
import { MutableRefObject, useEffect, useRef, useState } from "react";
import { navigateAfterOverlayHistory } from "@/lib/useBackDismiss";
import { isBookPage } from "@/lib/bookPages";
import { waitingRecipesMayArrive } from "@/lib/cookbookFreeSize";
import { FREE_COOKBOOK_RECIPES, IMPORT_ALLOWANCE_LIVE } from "@/lib/freeImports";
import { track } from "@/lib/analytics";
import { cardSwitchesFromCookbook, FieldSwitchId } from "@/lib/recipeFields";
import { sessionStore } from "@/lib/storage";
import type { QueueItem, Recipe } from "@/types/recipe";
import { stashPendingImport } from "@/lib/pendingImport";
import { madeFromTitle } from "@/lib/project";
import { savedProjectHref } from "@/lib/projectLibrary";
import { uid as newItemId } from "@/lib/ids";
import { BOOK_FROM_CARDS_KEY, CARDS_FROM_COOKBOOK_KEY, CARDS_SOURCE_KEY, recipeToShare, SOLO_CARDS_KEY } from "@/lib/linkedRecipes";
import { printProjectFingerprint } from "@/lib/printSave";
import { shouldSaveOnLeave } from "@/lib/printAutosave";
import { User } from "firebase/auth";
import { PrintLayoutSettings } from "@/lib/printProjects";
import { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { usePageDialogsStore, usePrintJobStore, useProjectMetaStore, useQueueStore, useSaveStateStore, useToastStore } from "@/app/print/state/stores";

/** How long opening another project waits for this one's save. */
const SAVE_BEFORE_OPENING_MS = 8000;

export interface CardsAndCookbookDeps {
  cookPilotUser: User | null;
  cookbookMode: boolean;
  recipeCount: number;
  fieldSwitches: Partial<Record<FieldSwitchId, boolean>> | undefined;
  proBookMember: boolean;
  savedToProfile: boolean;
  cookbookProjectId: string;
  ownPhotosOnly: boolean;
  autosaveEnabledForCurrentMode: boolean;
  currentLayoutSettings: () => PrintLayoutSettings;
  handleSaveProject: (projectIdOverride?: string) => Promise<void>;
  leavingHomeRef: MutableRefObject<boolean>;
  router: AppRouterInstance;
  openBookBought: boolean;
}

export function useCardsAndCookbook({ cookPilotUser, cookbookMode, recipeCount, fieldSwitches, proBookMember, savedToProfile, cookbookProjectId, ownPhotosOnly, autosaveEnabledForCurrentMode, currentLayoutSettings, handleSaveProject, leavingHomeRef, router, openBookBought }: CardsAndCookbookDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { saveInFlightRef, queuedSaveRef, lastSavedFingerprintRef } = useSaveStateStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  const { items } = usePrintJobStore();
  const queue = useQueueStore();
  const { showToast, showErrorToast } = useToastStore();
  const { setCookbookInsteadOpen } = usePageDialogsStore();
  const [printCardsOpen, setPrintCardsOpen] = useState(false);
  const [printCardsInitialIds, setPrintCardsInitialIds] = useState<string[]>([]);
  /**
   * Opens the chosen recipes as a new card job, saved to Projects.
   *
   * Signed in, each recipe joins (or starts) its shared record, so an edit on
   * a card is offered to the book and the other way round, and the cards say
   * which book they came from. The copies travel to /print through the ordinary
   * pending-import hand-off, by way of /print-cards, which sets the book aside
   * the way "New recipe cards" does. The book is saved on the way out, like
   * leaving by the logo. Signed out there is no account to share through, so
   * the cards are plain copies of a book nobody has saved; `linked: false`
   * makes plain copies too (a paywall's "print one on its own").
   */
  async function printRecipesAsCards(itemIds: string[], linked = true) {
    const chosen = itemIds
      .map((id) => items?.find((item) => item.id === id))
      .filter((item): item is QueueItem & { recipe: Recipe } => Boolean(item?.recipe) && item?.status === "ready");
    if (chosen.length === 0) return;
    const copies = await copiesForNewJob(chosen, linked);
    // Cards linked to the book show the lines the book shows (see
    // `cardSwitchesFromCookbook`); separate copies start as any new cards do.
    if (copies.some((copy) => copy.link)) sessionStore.setJson(CARDS_FROM_COOKBOOK_KEY, cardSwitchesFromCookbook(fieldSwitches));
    else sessionStore.remove(CARDS_FROM_COOKBOOK_KEY);
    if (linked) sessionStore.setJson(CARDS_SOURCE_KEY, { projectId: cookbookProjectId, title: madeFromTitle(projectMeta.meta) });
    else sessionStore.remove(CARDS_SOURCE_KEY);
    sessionStore.remove(BOOK_FROM_CARDS_KEY);
    track("print_as_cards", { recipeCount: copies.length, linked: copies.some((copy) => copy.link) });
    await leaveForNewJob(copies);
  }
  /**
   * The free way on when several recipes stop Print (`ProFreeWay` "solo"): the
   * recipe on screen opens as a new one-recipe card job, the way "Print as
   * recipe cards" hands recipes on, and this job stays saved in Projects with
   * every recipe in it (offered only once it is saved). A plain copy, not a
   * linked one: linking is only ever the cook's own choice.
   */
  async function printOneOnItsOwn(recipeId: string | null) {
    const onScreen =
      recipeId && items?.some((item) => item.id === recipeId && item.status === "ready" && item.recipe)
        ? recipeId
        : (items?.find((item) => item.status === "ready" && item.recipe)?.id ?? null);
    if (!onScreen) return;
    try {
      sessionStore.setJson(SOLO_CARDS_KEY, { at: Date.now() });
      await printRecipesAsCards([onScreen], false);
    } catch {
      sessionStore.remove(SOLO_CARDS_KEY);
      showErrorToast("We couldn't open that recipe on its own. Please try again.");
    }
  }
  /**
   * Arrived from that free way: once the recipe is on screen, say the job it
   * came from is still saved, since that is out of sight (rule 4 in
   * lib/useToast). Once: the marker goes as it's read.
   */
  useEffect(() => {
    if (!items?.some((item) => item.status === "ready" && item.recipe)) return;
    if (!sessionStore.getJson(SOLO_CARDS_KEY)) return;
    sessionStore.remove(SOLO_CARDS_KEY);
    showToast("Ready to print. All your recipes are still saved in Projects.");
    // Read once, when the recipe first lands.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items]);
  /**
   * "Make a cookbook" from a card job: a new cookbook holding these cards'
   * recipes, linked like "Print as recipe cards" the other way round.
   *
   * A free book holds ten (FREE_COOKBOOK_RECIPES): the first ones come in, and the
   * rest stay where they already are, in this card project. The book remembers
   * it (`fillFromProjectId`) and takes the rest from it once it is bought, so
   * nothing is held anywhere new, and nothing waits on a dialog being answered
   * or survives only in a page that checkout might reload. The welcome every new
   * book opens with says how many are waiting.
   */
  async function makeCookbookFromCards() {
    const recipes = (items ?? []).filter(
      (item): item is QueueItem & { recipe: Recipe } => Boolean(item.recipe) && item.status === "ready" && !isBookPage(item),
    );
    if (recipes.length === 0) return;
    const first = IMPORT_ALLOWANCE_LIVE && !proBookMember ? recipes.slice(0, FREE_COOKBOOK_RECIPES) : recipes;
    const waitingIds = recipes.slice(first.length).map((item) => item.id);
    const waiting = waitingIds.length;
    const copies = await copiesForNewJob(first);
    sessionStore.remove(CARDS_FROM_COOKBOOK_KEY);
    sessionStore.setJson(BOOK_FROM_CARDS_KEY, {
      projectId: savedToProfile && cookPilotUser ? cookbookProjectId : null,
      waitingIds,
      linked: true,
      title: madeFromTitle(projectMeta.meta),
    });
    track("make_cookbook_from_cards", { recipeCount: recipes.length, waiting, linked: copies.some((copy) => copy.link) });
    await leaveForNewJob(copies);
  }
  /** The new job's copies of these recipes: linked to them when `linked` and
      signed in (lib/linkedRecipeStore), plain copies otherwise. */
  async function copiesForNewJob(
    chosen: Array<QueueItem & { recipe: Recipe }>,
    linked = true,
  ): Promise<QueueItem[]> {
    const owner = linked ? (cookPilotUser?.uid ?? null) : null;
    const { shareRecipe } = await import("@/lib/linkedRecipeStore");
    return Promise.all(
      chosen.map(async (item): Promise<QueueItem> => {
        const shared = recipeToShare(item.recipe, projectMeta.meta.itemPlacements?.[item.id], ownPhotosOnly);
        const joined = owner
          ? await shareRecipe(owner, {
              projectId: cookbookProjectId,
              member: savedToProfile,
              itemId: item.id,
              recipe: item.recipe,
              shared,
              link: item.link,
            })
          : { recipe: shared, link: undefined };
        return {
          id: newItemId(),
          method: item.method,
          source: item.source,
          originalUrl: item.originalUrl,
          status: "ready",
          title: joined.recipe.title || item.title,
          recipe: joined.recipe,
          ...(joined.link ? { link: joined.link } : {}),
          localPhotoId: joined.link ? undefined : item.localPhotoId,
          addedAt: Date.now(),
        };
      }),
    );
  }
  /** Whether leaving now would leave edits the account hasn't got. */
  function unsavedOnLeave(): boolean {
    if (!autosaveEnabledForCurrentMode || !queue.items.some((item) => item.status === "ready" && item.recipe)) return false;
    return shouldSaveOnLeave(
      {
        saveInFlight: saveInFlightRef.current,
        saveQueued: queuedSaveRef.current !== null,
        lastSavedFingerprint: lastSavedFingerprintRef.current,
      },
      () => printProjectFingerprint(items, projectMeta.meta, currentLayoutSettings()),
    );
  }
  /**
   * Opens another saved project from this one (the "From …" line). Opening it
   * replaces the working copy this page holds, so what isn't saved yet is saved
   * first, and a save that doesn't land keeps the cook here.
   */
  async function openSavedProject(id: string) {
    if (unsavedOnLeave()) {
      void handleSaveProject();
      const giveUpAt = Date.now() + SAVE_BEFORE_OPENING_MS;
      while (unsavedOnLeave()) {
        if (Date.now() > giveUpAt) {
          showErrorToast("We couldn't save your latest changes, so we kept this open. Please try again.");
          return;
        }
        await new Promise((resolve) => window.setTimeout(resolve, 100));
      }
    }
    window.location.assign(savedProjectHref(id));
  }
  /** Hands the copies to a new job by way of /print-cards, which sets this
      project aside first, and saves this one on the way out, exactly as
      leaving by the logo does. */
  async function leaveForNewJob(copies: QueueItem[]) {
    if (!(await stashPendingImport({ kind: "ready", recipes: copies }))) throw new Error("Hand-off refused");
    if (unsavedOnLeave()) void handleSaveProject();
    leavingHomeRef.current = true;
    setPrintCardsOpen(false);
    setCookbookInsteadOpen(null);
    navigateAfterOverlayHistory(() => router.push("/print-cards"));
  }
  /**
   * A book made from recipe cards, now bought: the recipes that didn't fit the
   * free book come in from the card project they waited in. Only ever after a
   * confirmed purchase of THIS book (`isCookbookProjectUnlocked`), never while
   * the purchase check is still loading, and once: the marker is cleared first.
   */
  const fillingFromCardsRef = useRef(false);
  useEffect(() => {
    const sourceId = projectMeta.meta.fillFromProjectId;
    const owner = cookPilotUser?.uid;
    if (fillingFromCardsRef.current) return;
    if (!waitingRecipesMayArrive({ waitingIn: sourceId, signedIn: Boolean(owner), cookbookMode, bookBought: openBookBought, pro: proBookMember })) return;
    if (!sourceId || !owner) return;
    fillingFromCardsRef.current = true;
    void (async () => {
      try {
        const [{ loadPrintProject }, { linkedRecipeId }] = await Promise.all([
          import("@/lib/printProjects"),
          import("@/lib/linkedRecipeStore"),
        ]);
        const source = await loadPrintProject(owner, sourceId);
        // Exactly the ones left out when the book was made, in the cards'
        // order. One the cook has since added to the book by hand (it is
        // linked to the same recipe) isn't added twice; one deleted from the
        // cards is simply gone.
        const waitingIds = new Set(projectMeta.meta.fillFromItemIds ?? []);
        const inBook = new Set(queue.getItems().flatMap((item) => (item.link ? [item.link.id] : [])));
        const rest = (source?.sections ?? [])
          .flatMap((section) => section.items)
          .filter(
            (item): item is QueueItem & { recipe: Recipe } =>
              waitingIds.has(item.id) && Boolean(item.recipe) && item.status === "ready" && !isBookPage(item),
          )
          .filter((item) => !inBook.has(item.link?.id ?? linkedRecipeId(sourceId, item.id)));
        const { shareRecipe } = await import("@/lib/linkedRecipeStore");
        // Separate copies only for a book whose cook chose that, when it was a
        // choice.
        const linked = projectMeta.meta.fillFromLinked !== false;
        const copies = await Promise.all(
          rest.map(async (item): Promise<QueueItem> => {
            if (!linked) {
              return {
                id: newItemId(),
                method: item.method,
                source: item.source,
                originalUrl: item.originalUrl,
                status: "ready",
                title: item.recipe.title || item.title,
                recipe: item.recipe,
                addedAt: Date.now(),
              };
            }
            const joined = await shareRecipe(owner, {
              projectId: sourceId,
              member: true,
              itemId: item.id,
              recipe: item.recipe,
              shared: item.recipe,
              link: item.link,
            });
            return {
              id: newItemId(),
              method: item.method,
              source: item.source,
              originalUrl: item.originalUrl,
              status: "ready",
              title: joined.recipe.title || item.title,
              recipe: joined.recipe,
              link: joined.link,
              addedAt: Date.now(),
            };
          }),
        );
        projectMeta.clearFillFrom();
        const added = copies.length > 0 ? await queue.addReadyRecipes(copies, { pickedAsMulti: true }) : 0;
        if (added > 0) showToast(added === 1 ? "We added your other recipe." : `We added your other ${added} recipes.`);
      } catch (error) {
        // Tried again on the next visit: the marker is still there.
        fillingFromCardsRef.current = false;
        console.warn("RecipePrinter: could not add the rest of the cards' recipes", error);
      }
    })();
    // The queue and meta setters are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectMeta.meta.fillFromProjectId, cookPilotUser, cookbookMode, openBookBought, proBookMember]);

  return { setPrintCardsInitialIds, setPrintCardsOpen, makeCookbookFromCards, printCardsOpen, printCardsInitialIds, printRecipesAsCards, printOneOnItsOwn, openSavedProject };
}
