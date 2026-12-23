"use client";

/**
 * Adding to the book (the `add` feature, docs/print-architecture.md; roadmap
 * Initiative 1, A-3): where Add aims (below a page, at a chapter's end), the
 * import paywall and waiting for Pro status, a blank page, Swap recipe, Try
 * another way, and a chapter from the selection. Moved out of the page
 * unchanged. The effect that opens Add on arrival stays in the page, where
 * it runs before the deck's effects, as it always has.
 */
import { NOT_IN_A_CHAPTER_LABEL } from "@/components/print/PageRail";
import { type NavItem } from "@/lib/usePrintSheets";
import { addRecipeTarget, replacementTarget } from "@/lib/addRecipeTarget";
import { proStatusKnown, useRunWhenKnown } from "@/lib/proStatusGate";
import { IMPORT_LIMIT_TRIGGER } from "@/lib/proUpgradeCopy";
import { importsSpent } from "@/lib/importMeter";
import { openSavedRecipesNext } from "@/lib/recipeAppsSource";
import { addTargetFrom, chapterEndTarget } from "@/lib/book/landing";
import { track } from "@/lib/analytics";
import { Section } from "@/types/recipe";
import { Access } from "@/lib/access/plans";
import { User } from "firebase/auth";
import { CustomerInfoLoadStatus } from "@/lib/proAccessFallback";
import { retriesSameLink } from "@/components/print/FailedImportCard";
import { Dispatch, SetStateAction } from "react";
import { useAddDialogStore, useAddTargetStore, useDeckFocusStore, usePrintJobStore, useProjectMetaStore, useQueueStore } from "@/app/print/state/stores";

export interface AddFlowDeps {
  cookbookMode: boolean;
  sections: Section[];
  access: Access;
  openProUpgradeDialog: (trigger: string) => void;
  /** Free cards' Add more offers Pro or a cookbook (features/upgrade/useCookbookInstead). */
  addMoreCookbookOffered: boolean;
  openAddMoreChoice: () => void;
  cookPilotAuthReady: boolean;
  cookPilotUser: User | null;
  customerInfoStatus: CustomerInfoLoadStatus;
  profileSettledUid: string | null;
  activeNavItem: NavItem | null;
  multiRecipeAddLocked: boolean;
  bookCapReached: boolean;
  recipeCount: number;
  cookbookPrice: string;
  purchaseCookbookAndContinue: (onUnlocked: (freshPurchase: boolean) => void) => Promise<void>;
  moveProjectItem: (itemId: string, toSectionId: string, toIndex: number) => void;
  itemIdsForSection: (sectionId: string) => string[];
  activeRecipeId: string | null;
  effectiveRailSelection: Set<string>;
  orderedRailSelection: (selection?: ReadonlySet<string>) => string[];
  clearRailSelection: () => void;
  setEditingSectionId: Dispatch<SetStateAction<string | null>>;
  setEditingSectionTitle: Dispatch<SetStateAction<string>>;
  setNewSectionTitleId: Dispatch<SetStateAction<string | null>>;
  /** The Studio gate on chapters; false when it said no (and showed why). */
  allowChapters: () => boolean;
}

export function useAddFlow({ cookbookMode, sections, access, openProUpgradeDialog, addMoreCookbookOffered, openAddMoreChoice, cookPilotAuthReady, cookPilotUser, customerInfoStatus, profileSettledUid, activeNavItem, multiRecipeAddLocked, bookCapReached, recipeCount, cookbookPrice, purchaseCookbookAndContinue, moveProjectItem, itemIdsForSection, activeRecipeId, effectiveRailSelection, orderedRailSelection, clearRailSelection, setEditingSectionId, setEditingSectionTitle, setNewSectionTitleId, allowChapters }: AddFlowDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const landing = useAddTargetStore();
  const { addTarget, aimAdd, startSwap, cancelSwap } = useAddTargetStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setPendingFocusRecipeId, setPendingFocusNavId } = useDeckFocusStore();
  const { setSwapDialogOpen, setShowAddRecipeDialog } = useAddDialogStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const queue = useQueueStore();
  const { addToJob, items } = usePrintJobStore();
  const projectMeta = useProjectMetaStore();
  /**
   * The one place every "add a recipe" entry point goes through — the rail's
   * header button, the mobile toolbar's Recipe button, and the empty-deck's
   * own Add recipes button all call this rather than opening the dialog
   * directly, so the multi-recipe Pro gate lives in exactly one place rather
   * than being re-checked (and possibly re-derived slightly differently) at
   * each button. The gate only applies once there is already a recipe to add
   * a second one to — an empty project's first recipe is always free — and
   * never in cookbook mode, which has always supported many recipes under
   * its own, separate per-project purchase (see "several_recipes" in
   * lib/access/plans.ts). A cookbook's own per-chapter "Add recipes" button bypasses
   * this function entirely (it sets the pending-add state directly), which
   * is correct for the same reason.
   */
  /**
   * The Add dialog's "Adding to" choice: every chapter, plus the recipes in no
   * chapter when there are any (or when that is where this add was aimed).
   * Only in a book with at least one named chapter. Picking one sends the
   * recipe to the END of that chapter; the default stays wherever
   * `addRecipeTarget` aimed it from the page on screen.
   */
  const addChapterTarget = (() => {
    if (!cookbookMode || !sections.some((section) => section.title?.trim())) return undefined;
    let hasUngrouped = false;
    const options = sections.flatMap((section) => {
      if (section.title?.trim()) return [{ id: section.id, label: section.title.trim() }];
      if (hasUngrouped || (section.items.length === 0 && section.id !== addTarget.sectionId)) return [];
      hasUngrouped = true;
      return [{ id: section.id, label: NOT_IN_A_CHAPTER_LABEL }];
    });
    return {
      options,
      value: addTarget.sectionId,
      onChange: (sectionId: string) => {
        const section = sections.find((candidate) => candidate.id === sectionId);
        if (!section) return;
        aimAdd(chapterEndTarget(section));
      },
      // The Move menu's "Add chapter": an empty "New chapter" (named, since an
      // untitled one is the ungrouped pool and would vanish), and what is
      // added goes into it. Renamed on its page, like every new chapter.
      onNewChapter: () => {
        if (!allowChapters()) return;
        const title = "New chapter";
        const sectionId = projectMeta.addSection(title);
        aimAdd(chapterEndTarget({ id: sectionId, title, items: [] }));
      },
    };
  })();
  /**
   * Opens the import-limit paywall when a free card-mode cook has no imports
   * left, and says so. Cookbooks and Pro have no allowance to run out of. It
   * goes by the server's last answer to this browser (refreshed whenever an
   * import box or the header ring mounts, and after every import), so it is
   * true from the moment the last import lands.
   */
  function importPaywallIfSpent(): boolean {
    if (access.can({ kind: "unlimited_imports" })) return false;
    if (!importsSpent()) return false;
    openProUpgradeDialog(IMPORT_LIMIT_TRIGGER);
    return true;
  }
  // "Add more" and "Try another way" clicked before the account's Pro status
  // has answered wait for it, rather than showing a Pro member the upgrade
  // dialog (lib/proStatusGate.ts).
  const proKnown = proStatusKnown({
    authReady: cookPilotAuthReady,
    signedIn: Boolean(cookPilotUser),
    liveStatus: customerInfoStatus,
    profileSettled: Boolean(cookPilotUser) && profileSettledUid === cookPilotUser?.uid,
  });
  const whenProKnown = useRunWhenKnown<
    { kind: "add"; navItem: NavItem | null } | { kind: "replace"; id: string } | { kind: "swap" }
  >(proKnown, (intent) =>
    intent.kind === "add"
      ? openAddRecipeBelow(intent.navItem)
      : intent.kind === "replace"
        ? tryAnotherImportWay(intent.id)
        : swapRecipe(),
  );
  function openAddRecipeBelow(navItem: NavItem | null = activeNavItem, reusing = false) {
    if (!proKnown) {
      whenProKnown({ kind: "add", navItem });
      return;
    }
    // Out of free imports: the paywall, not a form to fill in and be refused
    // from. Checked first, so the dialog names the limit they actually hit
    // rather than "print multiple recipes". Not for a recipe they already
    // have (`openYourRecipes`), which is a copy, never an import.
    if (!reusing && importPaywallIfSpent()) return;
    if (multiRecipeAddLocked) {
      track("pro_feature_encountered", { feature: "batch_print", source: "add_more_recipes" });
      // Pro or a cookbook (Amelia, 2026-12-07): a cook who wants more than
      // one recipe may really want a book. Cards printed from a cookbook
      // already have one, so they go straight to Pro.
      if (addMoreCookbookOffered) openAddMoreChoice();
      else openProUpgradeDialog("add_more_recipes");
      return;
    }
    // A full free preview: straight to this book's checkout, the way Print
    // reads "Buy & download", and on to the add the cook asked for once it's
    // bought. Cancelling leaves the book exactly as it was.
    if (bookCapReached) {
      buyBookThenAdd(() => openAddRecipeDialogAt(navItem));
      return;
    }
    openAddRecipeDialogAt(navItem);
  }
  /**
   * The import limit's way on (Amelia, 2026-12-11): the Add dialog open on
   * Your recipes, past the import paywall. A recipe added from there is a
   * copy of one they imported before and uses no import; the dialog's other
   * tabs still meet the limit if they're used. Every other gate (one card on
   * Free, a free book's size) still applies.
   */
  function openYourRecipes() {
    openSavedRecipesNext();
    projectMeta.setLastImportSource("apps");
    openAddRecipeBelow(activeNavItem, true);
  }
  /** The checkout every add on a full free preview goes through first: this
      Add button and Organize's chapter Add buttons. */
  function buyBookThenAdd(then: () => void) {
    track("cookbook_preview_full", { recipeCount, price: cookbookPrice });
    void purchaseCookbookAndContinue(then);
  }
  /**
   * A blank page, straight after the page being looked at, where a recipe
   * added from here would go (`addRecipeTarget`). Not an import and not a
   * recipe, so no paywall or free-preview cap applies.
   */
  function addBlankPage(navItem: NavItem | null = activeNavItem) {
    const target = addRecipeTarget(navItem, sections);
    const id = queue.addBlankPage();
    addToJob([id]);
    const sectionId = target?.sectionId ?? sections[0]?.id;
    if (sectionId) moveProjectItem(id, sectionId, target?.index ?? itemIdsForSection(sectionId).length);
    setPendingFocusRecipeId(id);
  }
  /**
   * Swap recipe: the Add dialog, aimed at the recipe on screen rather than the
   * slot after it. Nothing is removed when it opens. The current recipe goes
   * only once the new one has landed (the arrival effect above), so cancelling
   * or a link that's already here leaves it untouched. A failed import takes
   * its place, as a successful one would.
   *
   * Not behind the multi-recipe gate: the deck still holds one recipe after,
   * which is why this is the free account's way to a different recipe. It is
   * still an import, so a spent allowance still meets the paywall.
   */
  function swapRecipe(recipeId?: string) {
    if (!proKnown) {
      whenProKnown({ kind: "swap" });
      return;
    }
    if (importPaywallIfSpent()) return;
    // The recipe whose toolbar was pressed, else the one on screen.
    const named = recipeId && items?.some((item) => item.id === recipeId) ? recipeId : null;
    const onScreen =
      named ?? (activeRecipeId && items?.some((item) => item.id === activeRecipeId) ? activeRecipeId : null);
    const oldId = onScreen ?? items?.find((item) => item.status === "ready" && item.recipe)?.id ?? null;
    if (!oldId) {
      openAddRecipeBelow();
      return;
    }
    // The loading card waits beside the recipe it's replacing.
    startSwap(oldId, addTargetFrom(replacementTarget(oldId, sections)));
    setSwapDialogOpen(true);
    setShowAddRecipeDialog(true);
  }
  /** Something was committed in a Swap dialog: from here, the next new recipe replaces. */
  function armSwap() {
    landing.armSwap(queue.items.map((item) => item.id));
  }
  function openAddRecipeDialogAt(navItem: NavItem | null) {
    cancelSwap();
    setSwapDialogOpen(false);
    aimAdd(addTargetFrom(addRecipeTarget(navItem, sections), sections[0]?.id ?? null));
    setShowAddRecipeDialog(true);
  }
  /**
   * A failed parse has no useful same-input retry (except a link that never
   * started, `retriesSameLink`, which goes again in place). Clear its terminal
   * placeholder and reopen the shared source picker so the cook can choose a
   * link, recipe app, image, or pasted text without meeting a second recovery
   * UI. This bypasses the normal "add another" gate only for the failed slot
   * itself — being replaced isn't being added to. It does NOT bypass the gate
   * for a free account that already has a real recipe sitting somewhere else:
   * that recipe was never the failed item, so removing the failed item
   * doesn't free up anything for it to be replacing.
   */
  function tryAnotherImportWay(id: string) {
    if (!proKnown) {
      whenProKnown({ kind: "replace", id });
      return;
    }
    if (importPaywallIfSpent()) return;
    if (multiRecipeAddLocked) {
      track("pro_feature_encountered", { feature: "batch_print", source: "add_more_recipes" });
      openProUpgradeDialog("add_more_recipes");
      return;
    }
    cancelSwap();
    setSwapDialogOpen(false);
    // Read before the remove, while the failed item still has a place.
    const target = replacementTarget(id, sections);
    const failed = queue.items.find((item) => item.id === id);
    queue.remove(id);
    aimAdd(addTargetFrom(target));
    // Never started (the meter was out of reach): the same link again, here.
    if (failed && retriesSameLink(failed)) {
      queue.addUrl(failed.originalUrl);
      return;
    }
    // The failure said where the recipe can come in from instead (a screenshot
    // of the video, the caption pasted): the dialog opens there.
    if (failed?.tryInstead) projectMeta.setLastImportSource(failed.tryInstead);
    setShowAddRecipeDialog(true);
  }
  // ── Rail multi-select (cookbook) ─────────────────────────────────────────
  function makeSectionFromSelection(
    selection: ReadonlySet<string> = effectiveRailSelection,
    /** Open the new chapter's title on the page. Off from the phone's pages
        sheet, which opens the chapter and its name itself: the page's title
        field, behind the sheet, took the focus from it. */
    { editOnPage = true }: { editOnPage?: boolean } = {},
  ) {
    const ids = orderedRailSelection(selection);
    if (ids.length === 0) return;
    const sectionId = projectMeta.addSection("New chapter");
    ids.forEach((id, index) => moveProjectItem(id, sectionId, index));
    clearRailSelection();
    setPendingFocusNavId(sectionId);
    if (!editOnPage) {
      track("cookbook_section_created_from_selection", { count: ids.length });
      return;
    }
    setEditingSectionId(sectionId);
    setEditingSectionTitle("New chapter");
    setNewSectionTitleId(sectionId);
    track("cookbook_section_created_from_selection", { count: ids.length });
  }

  return { swapRecipe, openAddRecipeBelow, openYourRecipes, buyBookThenAdd, addBlankPage, makeSectionFromSelection, tryAnotherImportWay, armSwap, addChapterTarget };
}
