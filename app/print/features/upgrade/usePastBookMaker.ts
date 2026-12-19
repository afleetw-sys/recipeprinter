"use client";

import { useEffect, useState } from "react";
import { isPastBookMaker } from "@/lib/access/plans";

/**
 * Whether the signed-in cook started a cookbook before Studio, while their
 * window to buy books once is open (lib/access/plans `isPastBookMaker`; Amelia,
 * 2026-12-18). Read from their saved projects, the same shared list the account
 * menu reads (lib/printProjects `loadPrintProjectSummaries`), and from the
 * account's first cookbook purchase, so a bought book that was since deleted
 * still counts.
 *
 * Signed out, nobody buys anything (purchases need an account), so it's false.
 * Until the list arrives, and if it can't be read, only the purchase counts:
 * nothing is sold on a guess, and the offer can only appear, never vanish.
 * Answers are kept per account for the page's life.
 */
const booksByAccount = new Map<string, { kind?: string; createdAt: number }[]>();

export function usePastBookMaker(uid: string | null | undefined, firstCookbookGrantedAtMs: number | null): boolean {
  const [books, setBooks] = useState<{ uid: string; list: { kind?: string; createdAt: number }[] } | null>(null);

  useEffect(() => {
    if (!uid) return;
    const kept = booksByAccount.get(uid);
    if (kept) {
      setBooks({ uid, list: kept });
      return;
    }
    let alive = true;
    import("@/lib/printProjects")
      .then(({ loadPrintProjectSummaries }) => loadPrintProjectSummaries(uid))
      .then((summaries) => {
        const list = summaries.map(({ kind, createdAt }) => ({ kind, createdAt }));
        booksByAccount.set(uid, list);
        if (alive) setBooks({ uid, list });
      })
      // Unread: the purchase alone decides, as before the list arrives.
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [uid]);

  if (!uid) return false;
  return isPastBookMaker({
    books: books?.uid === uid ? books.list : [],
    firstCookbookGrantedAtMs,
    nowMs: Date.now(),
  });
}
