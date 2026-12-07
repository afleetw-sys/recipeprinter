"use client";

/**
 * Undo and redo on the print page (lib/editHistory), wired to the book's
 * stores (the `BookStore`'s history, docs/print-architecture.md; roadmap
 * Initiative 1, step 8). Moved out of the page unchanged.
 *
 * One history across the book's meta, the recipes, the print job and the
 * print settings, because a single edit often touches several: undoing half
 * of one would leave a book that never existed. Recording waits until the
 * project has finished arriving (`ready`), and starting again resets it.
 * Reattaching to a saved document doesn't gate it: that changes the save
 * identity, not the book, and signing in mid-edit shouldn't throw the history
 * away.
 */
import { useMemo, useRef } from "react";
import type { useBookSettings } from "@/app/print/state/bookSettings";
import type { usePrintJob } from "@/app/print/state/printJob";
import { changedHistorySettings, type HistorySettings } from "@/lib/book/settings";
import { useEditHistory } from "@/lib/editHistory";
import type { ProjectMeta, useProjectMeta } from "@/lib/project";
import type { useQueue } from "@/lib/queue";
import type { QueueItem, RecipePrintTemplate } from "@/types/recipe";

export function useBookHistory({
  ready,
  projectMeta,
  queue,
  printJob,
  bookSettings,
  pickTemplate,
}: {
  ready: boolean;
  projectMeta: ReturnType<typeof useProjectMeta>;
  queue: ReturnType<typeof useQueue>;
  printJob: ReturnType<typeof usePrintJob>;
  bookSettings: ReturnType<typeof useBookSettings>;
  /** The theme picker's own setter, so a theme put back by undo counts as
      chosen (see useFreeThemeOnOpen). */
  pickTemplate: (template: RecipePrintTemplate) => void;
}) {
  const { cardSize, template, doubleSided, showCutLines, showPhoto, showSourceUrl, showDescription } = bookSettings;
  const fontScale = bookSettings.themeLook.fontScale;
  const settings = useMemo<HistorySettings>(
    () => ({ cardSize, template, doubleSided, showCutLines, showPhoto, showSourceUrl, showDescription, fontScale }),
    [cardSize, template, doubleSided, showCutLines, showPhoto, showSourceUrl, showDescription, fontScale],
  );
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  return useEditHistory({
    ready,
    job: printJob.jobIds,
    settings,
    adapters: {
      meta: { read: projectMeta.getMeta, write: (next) => projectMeta.restoreMeta(next as ProjectMeta) },
      queue: { read: queue.getItems, write: (next) => queue.restoreItems(next as QueueItem[]) },
      job: { read: () => printJob.jobIdsRef.current ?? [], write: (next) => printJob.replaceJob(next as string[]) },
      settings: {
        read: () => settingsRef.current,
        write: (value) => {
          const changed = changedHistorySettings(settingsRef.current, value as HistorySettings);
          if (changed.cardSize !== undefined) bookSettings.setCardSize(changed.cardSize);
          if (changed.template !== undefined) pickTemplate(changed.template);
          if (changed.doubleSided !== undefined) bookSettings.setDoubleSided(changed.doubleSided);
          if (changed.showCutLines !== undefined) bookSettings.setShowCutLines(changed.showCutLines);
          if (changed.showPhoto !== undefined) bookSettings.setShowPhoto(changed.showPhoto);
          if (changed.showSourceUrl !== undefined) bookSettings.setShowSourceUrl(changed.showSourceUrl);
          if (changed.showDescription !== undefined) bookSettings.setShowDescription(changed.showDescription);
          if (changed.fontScale !== undefined) bookSettings.setFontScale(changed.fontScale);
        },
      },
    },
  });
}
