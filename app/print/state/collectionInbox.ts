"use client";

/**
 * The open cookbook's collection and what has been sent to it, live, for its
 * organizer (Collect recipes, lib/book/collection.ts). The one owner of that
 * state on /print (docs/print-architecture.md).
 *
 * - Listens to the collection document only while Collect recipes is shown for
 *   a saved book, and to its submissions only once the collection exists, so a
 *   book that never collected costs one small read.
 * - Repairs a lost approval: a submission still pending whose recipe is
 *   already in the book (`inboxOf().toMarkApproved`) is marked approved.
 * - Writes only a submission's status, as the rules allow; everything else is
 *   CookPilot's callable.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recipePrinterUserPath } from "@/lib/firebase/recipePrinterPaths";
import {
  inboxOf,
  submissionFromStored,
  type CollectionSubmission,
  type Inbox,
  type RecipeCollection,
  type SubmissionStatus,
} from "@/lib/book/collection";

function collectionPath(uid: string, projectId: string) {
  return [...recipePrinterUserPath(uid), "collections", projectId] as const;
}

export interface CollectionInboxState {
  collection: RecipeCollection | null;
  /** The collection document has answered at least once. */
  loaded: boolean;
  inbox: Inbox;
  /** Sent recipes waiting for a decision. */
  waitingCount: number;
  setStatus: (submissionId: string, status: SubmissionStatus) => Promise<void>;
}

export function useCollectionInbox({
  uid,
  projectId,
  enabled,
  bookItemIds,
}: {
  uid: string | null;
  projectId: string | null;
  enabled: boolean;
  /** Every item id in the open book. */
  bookItemIds: ReadonlySet<string>;
}): CollectionInboxState {
  const [collection, setCollection] = useState<RecipeCollection | null>(null);
  const [submissions, setSubmissions] = useState<CollectionSubmission[]>([]);
  const [loaded, setLoaded] = useState(false);
  const reconciling = useRef(new Set<string>());
  const exists = collection !== null;
  const listening = enabled && Boolean(uid && projectId);

  useEffect(() => {
    setCollection(null);
    setLoaded(false);
    if (!listening || !uid || !projectId) return;
    let cancelled = false;
    let unsubscribe = () => {};
    void (async () => {
      const [{ doc, onSnapshot }, { getDb }] = await Promise.all([import("firebase/firestore"), import("@/lib/firebase/db")]);
      if (cancelled) return;
      unsubscribe = onSnapshot(
        doc(getDb(), ...collectionPath(uid, projectId)),
        (snap) => {
          setCollection(snap.exists() ? ({ ...(snap.data() as RecipeCollection), id: snap.id }) : null);
          setLoaded(true);
        },
        () => setLoaded(true),
      );
    })().catch(() => {
      // Firestore didn't start: the book has no inbox to show, and nothing else waits on it.
      if (!cancelled) setLoaded(true);
    });
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [listening, uid, projectId]);

  useEffect(() => {
    setSubmissions([]);
    if (!listening || !exists || !uid || !projectId) return;
    let cancelled = false;
    let unsubscribe = () => {};
    void (async () => {
      const [{ collection: col, onSnapshot }, { getDb }] = await Promise.all([
        import("firebase/firestore"),
        import("@/lib/firebase/db"),
      ]);
      if (cancelled) return;
      unsubscribe = onSnapshot(
        col(getDb(), ...collectionPath(uid, projectId), "submissions"),
        (snap) => setSubmissions(snap.docs.flatMap((d) => submissionFromStored(d.id, d.data()) ?? [])),
        () => undefined,
      );
    })().catch(() => undefined);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [listening, exists, uid, projectId]);

  const setStatus = useCallback(
    async (submissionId: string, status: SubmissionStatus) => {
      if (!uid || !projectId) return;
      const [{ doc, serverTimestamp, updateDoc }, { getDb }] = await Promise.all([
        import("firebase/firestore"),
        import("@/lib/firebase/db"),
      ]);
      await updateDoc(doc(getDb(), ...collectionPath(uid, projectId), "submissions", submissionId), {
        status,
        decidedAt: serverTimestamp(),
      });
    },
    [uid, projectId],
  );

  const inbox = useMemo(() => inboxOf(submissions, bookItemIds), [submissions, bookItemIds]);

  useEffect(() => {
    for (const id of inbox.toMarkApproved) {
      if (reconciling.current.has(id)) continue;
      reconciling.current.add(id);
      // Offline or refused: tried again on the next change.
      setStatus(id, "approved").catch(() => reconciling.current.delete(id));
    }
  }, [inbox, setStatus]);

  return { collection, loaded, inbox, waitingCount: inbox.waiting.length, setStatus };
}
