"use client";

import { useEffect, useMemo, useState } from "react";
import { bookPlace, ON_CARDS, type Place } from "@/lib/access/plans";
import { STUDIO_LIVE } from "@/lib/studioProduct";

/**
 * Where the cook is working, for every feature gate (lib/access/plans.ts):
 * cards, or the open book, bought or not, and made before Studio launched or
 * after (decision D2: grandfathered books keep today's design tools).
 *
 * A book's creation date is the one its project was first saved with, which
 * reopening, recovering or adopting it keeps. It's read here, once per book,
 * from the saved project (or this browser's copy of it, signed out) rather
 * than from the page's book session. A book with no saved copy anywhere is
 * new. While the read is out, the book counts as grandfathered: the answer
 * can only ever give an old book its tools a moment early, never take them
 * from it. Before Studio is live, no read is made: both kinds of book get the
 * same rules then.
 *
 * Answers are kept per account and book: a book first read before sign-in
 * finished (this browser's copy only) is read again for the account. A read
 * that fails is never kept, and leaves the book pending.
 */
const createdAtByBook = new Map<string, number>();

async function readCreatedAt(uid: string | null, projectId: string): Promise<number | null> {
  if (uid) {
    const { loadPrintProjectCreatedAt } = await import("@/lib/printProjects");
    const saved = await loadPrintProjectCreatedAt(uid, projectId);
    if (saved !== null) return saved;
  }
  const { loadLocalProject } = await import("@/lib/localProjects");
  const local = loadLocalProject(projectId);
  if (local) return typeof local.createdAt === "number" ? local.createdAt : 0;
  return null;
}

export function useBookPlace({
  cookbookMode,
  projectId,
  uid,
  bought,
  studioLive = STUDIO_LIVE,
}: {
  cookbookMode: boolean;
  projectId: string | null | undefined;
  uid: string | null | undefined;
  bought: boolean;
  studioLive?: boolean;
}): Place {
  const key = projectId ? `${uid ?? ""}/${projectId}` : null;
  const [createdAt, setCreatedAt] = useState<{ key: string | null; value: number | undefined }>(() => ({
    key,
    value: key ? createdAtByBook.get(key) : undefined,
  }));

  const needed = studioLive && cookbookMode && !bought && key !== null;
  useEffect(() => {
    if (!needed || key === null) return;
    if (createdAtByBook.has(key)) {
      setCreatedAt({ key, value: createdAtByBook.get(key) });
      return;
    }
    let alive = true;
    readCreatedAt(uid ?? null, projectId!)
      .then((value) => {
        // No saved copy: a new book, made now.
        const resolved = value === null ? Date.now() : value;
        createdAtByBook.set(key, resolved);
        if (alive) setCreatedAt({ key, value: resolved });
      })
      // A failed read leaves it pending, which is grandfathered: never less than today.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [needed, key, uid, projectId]);

  return useMemo(() => {
    if (!cookbookMode) return ON_CARDS;
    const known = createdAt.key === key ? createdAt.value : undefined;
    // Pending (undefined) counts as made before launch for its tools, and is
    // marked so nothing is sold on that guess (downloadOffer).
    const place = bookPlace({ bought, createdAtMs: known === undefined ? 0 : known });
    return known === undefined && needed ? { ...place, pending: true } : place;
  }, [cookbookMode, bought, createdAt, key, needed]);
}
