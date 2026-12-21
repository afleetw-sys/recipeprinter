"use client";

/**
 * Collect recipes on /print (lib/book/collection.ts): whether it is offered,
 * its dialog, and approving into the open book. The page calls this once and
 * passes the entry to the header's "⋯" and the Add dialog's sources.
 *
 * Offered in a cookbook, signed in or not. Opening it without
 * `collect_recipes` and no collection yet opens the Studio upgrade, which
 * handles signing in; with a collection, the inbox opens paused.
 */
import dynamic from "next/dynamic";
import { useCallback, useMemo, useState } from "react";
import { useCookPilotAuth } from "@/components/CookPilotAuth";
import type { CollectRecipesEntry } from "@/components/import/CollectRecipesContext";
import { useCollectionInbox } from "@/app/print/state/collectionInbox";
import { useBookIdentityStore, useProjectMetaStore, usePrintJobStore, useQueueStore } from "@/app/print/state/stores";
import { track } from "@/lib/analytics";
import type { Access } from "@/lib/access/plans";
import { approveSubmission, type CollectionSubmission } from "@/lib/book/collection";
import { collectRecipesLive } from "@/lib/collectRecipesLive";
import { projectDisplayTitle } from "@/lib/project";
import { STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import { retryChunkLoad } from "@/lib/retryChunkLoad";

const CollectionDialog = dynamic(
  () => retryChunkLoad(() => import("@/app/print/features/collect/CollectionDialog")).then((m) => m.CollectionDialog),
  { ssr: false },
);

export function useCollect({
  access,
  cookbookMode,
  openUpgrade,
}: {
  access: Pick<Access, "can">;
  cookbookMode: boolean;
  openUpgrade: (trigger: string) => void;
}): { entry: CollectRecipesEntry | null; pane: React.ReactNode } {
  const { user } = useCookPilotAuth();
  const { savedProjectId } = useBookIdentityStore();
  const { meta } = useProjectMetaStore();
  const { items } = usePrintJobStore();
  const queue = useQueueStore();
  const [open, setOpen] = useState(false);
  const offered = cookbookMode && collectRecipesLive();
  const canCollect = access.can({ kind: "collect_recipes" });
  const uid = user?.uid ?? null;
  const projectId = savedProjectId ?? null;
  const bookItemIds = useMemo(() => new Set((items ?? []).map((item) => item.id)), [items]);
  const state = useCollectionInbox({ uid, projectId, enabled: offered, bookItemIds });

  const getStudio = useCallback(
    (action: "create" | "reopen" | "regenerate") => {
      track("collection_needs_plan", { collectionId: projectId ?? "", action });
      setOpen(false);
      openUpgrade(STUDIO_TRIGGERS.collect);
    },
    [openUpgrade, projectId],
  );

  const openCollect = useCallback(() => {
    if (!canCollect && !state.collection) {
      getStudio("create");
      return;
    }
    setOpen(true);
  }, [canCollect, state.collection, getStudio]);

  const approve = useCallback(
    async (submission: CollectionSubmission, options: { includeNote: boolean }) => {
      if (!projectId) return "failed" as const;
      const { adoptSubmissionPhotos } = await import("@/lib/collections");
      const outcome = await approveSubmission(submission, options, {
        adoptPhotos: (id) => adoptSubmissionPhotos(projectId, id),
        // As "Your recipes" adds copies: never an import, never metered.
        addToBook: (next) => queue.addReadyRecipes(next, { pickedAsMulti: true }),
        bookHas: (id) => bookItemIds.has(id),
        markApproved: (id) => state.setStatus(id, "approved"),
        now: Date.now,
      });
      if (outcome === "added") track("collection_approved", { collectionId: projectId, edited: false });
      return outcome;
    },
    // `addReadyRecipes` is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [projectId, bookItemIds, state.setStatus],
  );

  const entry = useMemo(
    () => (offered ? { open: openCollect, waitingCount: state.waitingCount } : null),
    [offered, openCollect, state.waitingCount],
  );

  const pane =
    open && offered && projectId ? (
      <CollectionDialog
        projectId={projectId}
        bookTitle={projectDisplayTitle(meta, items?.find((item) => item.recipe)?.recipe?.title)}
        bookCoverUrl={meta.cover?.imageUrl ?? null}
        ownerFirstName={(user?.displayName ?? "").trim().split(/\s+/)[0] ?? ""}
        collection={state.collection}
        loaded={state.loaded}
        inbox={state.inbox}
        canCollect={canCollect}
        getStudio={getStudio}
        onApprove={approve}
        onSetStatus={(id, status) => state.setStatus(id, status)}
        onClose={() => setOpen(false)}
      />
    ) : null;

  return { entry, pane };
}
