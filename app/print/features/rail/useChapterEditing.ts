"use client";

/**
 * Editing chapters from the rail (the `rail` feature, docs/print-architecture.md;
 * roadmap Initiative 1, A-3): which chapter's name is being edited, adding, moving and renaming a chapter (the rename
 * is debounced and never stranded), a chapter opener page, moving recipes into
 * a chapter or a new one, and asking to delete a chapter. Moved out of the
 * page unchanged; its one effect keeps its place among the page's effects.
 */
import { Dispatch, SetStateAction, useCallback, useEffect, useRef, useState } from "react";
import { sectionDisplayTitle } from "@/lib/project";
import { Section } from "@/types/recipe";
import { PendingDelete } from "@/lib/book/deletion";
import { useDeckFocusStore, useProjectMetaStore, useToastStore } from "@/app/print/state/stores";

export interface ChapterEditingDeps {
  sections: Section[];
  sectionTitleForId: (sectionId: string) => string;
  setPendingDelete: Dispatch<SetStateAction<PendingDelete | null>>;
  itemIdsForSection: (sectionId: string) => string[];
  /** Studio's gate for chapters (features/upgrade/studioGate.ts): false means
      the Studio dialog opened instead and nothing changes. Moving a recipe
      into a chapter the book has, and deleting one, never ask. */
  allowChapters?: () => boolean;
}

export function useChapterEditing({ sections, sectionTitleForId, setPendingDelete, itemIdsForSection, allowChapters = () => true }: ChapterEditingDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setPendingFocusNavId, setPendingRailChapterFocusId } = useDeckFocusStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  const { showToast } = useToastStore();
  const [editingSectionId, setEditingSectionId] = useState<string | null>(null);
  const [editingSectionTitle, setEditingSectionTitle] = useState("");
  /** A chapter just made: its page opens with "New chapter" selected, so the
      first key typed replaces it. Cleared by the first edit, so a redraw
      while typing never selects the name again. */
  const [newSectionTitleId, setNewSectionTitleId] = useState<string | null>(null);
  // Moves a whole section past its neighbour AS THE COOK SEES THEM, by stored
  // (meta) index. `sections` drops empty/unnamed sections that the stored list
  // still holds, so stepping one stored place could land on an invisible one
  // and look like nothing happened; this moves to the visible neighbour's slot.
  function moveSectionInBook(sectionId: string, direction: -1 | 1) {
    const visible = sections.findIndex((section) => section.id === sectionId);
    const neighbour = visible === -1 ? undefined : sections[visible + direction];
    if (!neighbour) return;
    if (!allowChapters()) return;
    const metaSections = projectMeta.meta.sections;
    const from = metaSections.findIndex((section) => section.id === sectionId);
    const to = metaSections.findIndex((section) => section.id === neighbour.id);
    if (from === -1 || to === -1) return;
    projectMeta.reorderSections(from, to);
  }
  function addStructureSection() {
    if (!allowChapters()) return;
    // To its page, behind the phone's pages panel, so that is what shows when
    // the panel closes. The panel names it itself.
    setPendingFocusNavId(projectMeta.addSection("New chapter"));
  }
  // Bottom-sheet reorder/structure surface for phones — the touch-native
  // replacement for the drag-only desktop rail (hidden on mobile). Rendered
  // only in cookbook mode; the CSS keeps it off desktop entirely.

  function startSectionEdit(sectionId: string) {
    if (!allowChapters()) return;
    // Seeded from what's actually printed (which may be hidden, i.e. ""), not
    // the chapter's organizational name — otherwise clicking in and clicking
    // straight back out of a hidden title would silently un-hide it by
    // re-committing the unchanged org name.
    const section = sections.find((candidate) => candidate.id === sectionId);
    setEditingSectionId(sectionId);
    setEditingSectionTitle(section ? sectionDisplayTitle(section) : "");
  }
  // Typing a chapter name used to write project meta on every character, and a
  // meta change re-packs every sheet (section grouping, page numbering, the TOC)
  // and re-renders every page in the deck. The textarea itself is driven by
  // `editingSectionTitle` — local state — so only the meta write has to wait.
  //
  // A throttle, not a resetting debounce: the write always lands within the
  // window, so a title is saved while it is still being typed rather than only
  // once the field closes. `commitSectionEdit` writes the final value itself,
  // so a cancelled trailing write is never the only copy of anything.
  const SECTION_RENAME_DEBOUNCE_MS = 200;
  const pendingSectionRenameRef = useRef<{ sectionId: string; value: string } | null>(null);
  const sectionRenameTimerRef = useRef<number | undefined>(undefined);
  const updateSection = projectMeta.updateSection;
  const setArtPhoto = projectMeta.setArtPhoto;
  const setArtCaption = projectMeta.setArtCaption;
  const cancelPendingSectionRename = useCallback(() => {
    window.clearTimeout(sectionRenameTimerRef.current);
    sectionRenameTimerRef.current = undefined;
    pendingSectionRenameRef.current = null;
  }, []);
  const flushSectionRename = useCallback(() => {
    const pending = pendingSectionRenameRef.current;
    window.clearTimeout(sectionRenameTimerRef.current);
    sectionRenameTimerRef.current = undefined;
    pendingSectionRenameRef.current = null;
    if (!pending) return;
    const trimmed = pending.value.trim();
    // A non-empty title renames the chapter (and shows again if it had been
    // hidden). An emptied field is NOT a request to unname the chapter — that
    // would drop its opener and rail header out from under the cook mid-edit
    // — it only hides the printed title, via `titleOverride`; the section's
    // real name (`title`) is untouched, so the rail/mobile sheet/TOC/running
    // header keep showing it.
    if (trimmed) {
      updateSection(pending.sectionId, { title: trimmed, titleOverride: undefined });
    } else {
      updateSection(pending.sectionId, { titleOverride: "" });
    }
  }, [updateSection]);
  const editSectionTitle = useCallback(
    (sectionId: string, value: string) => {
      // A locked title never opens (Studio asks on the click, the same as
      // every locked field: components/print/StudioFieldGate.tsx). This is
      // only the backstop, so no write lands without Studio.
      if (!allowChapters()) return;
      setEditingSectionTitle(value);
      setNewSectionTitleId(null);
      // Moving to a different section's title must not discard the one still
      // pending — land it before this one takes over the slot.
      const pending = pendingSectionRenameRef.current;
      if (pending && pending.sectionId !== sectionId) flushSectionRename();
      pendingSectionRenameRef.current = { sectionId, value };
      if (sectionRenameTimerRef.current !== undefined) return;
      sectionRenameTimerRef.current = window.setTimeout(flushSectionRename, SECTION_RENAME_DEBOUNCE_MS);
    },
    // allowChapters reads the gate's ref, so it never goes stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flushSectionRename],
  );
  // Never strand a pending rename when the page goes away.
  useEffect(() => flushSectionRename, [flushSectionRename]);
  function commitSectionEdit() {
    if (!editingSectionId) return;
    // Commit writes the authoritative value right here, so a queued trailing
    // write would only repeat it.
    cancelPendingSectionRename();
    // Committing an empty title hides it on the page (`titleOverride`)
    // without renaming the chapter away — see `flushSectionRename`.
    const trimmed = editingSectionTitle.trim();
    if (trimmed) {
      updateSection(editingSectionId, { title: trimmed, titleOverride: undefined });
    } else {
      updateSection(editingSectionId, { titleOverride: "" });
    }
    setEditingSectionId(null);
    setEditingSectionTitle("");
    setNewSectionTitleId(null);
  }
  function renameSectionEverywhere(sectionId: string, value: string) {
    if (!allowChapters()) return;
    projectMeta.renameSection(sectionId, value || undefined);
    // A section created from the organizer is also the active opener edit.
    // Keep that local textarea value synchronized so it cannot mask the title
    // just written to project metadata when the user returns to the page.
    if (editingSectionId === sectionId) setEditingSectionTitle(value);
  }
  function addSectionDivider() {
    if (!allowChapters()) return;
    const title = "New chapter";
    const sectionId = projectMeta.addSection(title);
    setEditingSectionId(sectionId);
    setEditingSectionTitle(title);
    setNewSectionTitleId(sectionId);
    setPendingFocusNavId(sectionId);
    setPendingRailChapterFocusId(sectionId);
  }
  /**
   * Move one recipe into another chapter, from the page toolbar.
   *
   * Appends to the destination rather than asking where in it: from the page
   * you are looking at, "put this in Desserts" is the whole thought, and a
   * second question about position would be answered by dragging in the rail
   * anyway. `moveItems` is the same commit a rail drag makes, so this lands
   * in the project the same way and gets the same undo.
   */
  const moveRecipeToSection = useCallback(
    (recipeId: string, sectionId: string) => {
      const destination = projectMeta.meta.sections.find((section) => section.id === sectionId);
      if (!destination || !allowChapters()) return;
      projectMeta.moveItems([recipeId], sectionId, destination.itemIds.length);
      const name = sectionTitleForId(sectionId);
      showToast(name ? `Moved to ${name}` : "Moved");
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectMeta, sectionTitleForId],
  );
  /**
   * Make a chapter and put this recipe in it, from the toolbar's move menu.
   *
   * Named "New chapter", the same as "Add chapter" — an UNTITLED chapter is
   * the implicit ungrouped pool, gets no opener page and shows nothing in the
   * rail, so creating one here looked like the button had done nothing at all.
   * The rail opens on its title for renaming.
   */
  const moveRecipeToNewSection = useCallback(
    (recipeId: string) => {
      if (!allowChapters()) return;
      const sectionId = projectMeta.addSection("New chapter");
      projectMeta.moveItems([recipeId], sectionId, 0);
      setEditingSectionId(sectionId);
      setEditingSectionTitle("New chapter");
      // To its page, name selected, like every other way of making one. The
      // toast that asked for a name is gone: the name is in front of them.
      setNewSectionTitleId(sectionId);
      setPendingFocusNavId(sectionId);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectMeta],
  );
  const requestDeleteSection = useCallback((sectionId: string) => {
    setPendingDelete({
      kind: "section",
      id: sectionId,
      title: sectionTitleForId(sectionId),
      recipeIds: itemIdsForSection(sectionId),
    });
  }, [itemIdsForSection, sectionTitleForId, setPendingDelete]);

  return { setArtPhoto, setArtCaption, setEditingSectionId, setEditingSectionTitle, setNewSectionTitleId, moveRecipeToSection, moveRecipeToNewSection, renameSectionEverywhere, requestDeleteSection, moveSectionInBook, addSectionDivider, addStructureSection, editingSectionId, editingSectionTitle, newSectionTitleId, editSectionTitle, commitSectionEdit, startSectionEdit };
}
