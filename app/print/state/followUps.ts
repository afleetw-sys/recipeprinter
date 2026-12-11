"use client";

/**
 * What carries on once the cook has signed in or bought a book, on the print page (the
 * `Workflows` owner, docs/print-architecture.md; roadmap Initiative 1, A-2):
 * a save, a Pro checkout and a cookbook purchase, each pressed signed out.
 * Each is written down first (on a phone, signing in is a redirect and the
 * page dies), and each waits for the page the sign-in came back to. Moved out
 * of the page unchanged; when the book is ready is lib/book/followUps.ts.
 *
 * Three hooks, each called where its effect always ran: effects run in the
 * order they're declared, and the cookbook one reads the purchase hook's
 * answer.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { cookbookPurchaseCanResume, saveCanResume } from "@/lib/book/followUps";
import { takeProUpgradeIntent, type ProUpgradeIntent } from "@/lib/proUpgradeIntent";
import { takeCookbookPurchaseThenAfterSignIn, type CookbookPurchaseThen } from "@/lib/purchaseAfterSignIn";
import { forgetSaveIntent, rememberSaveIntent, takeSaveIntent } from "@/lib/saveIntent";
import type { QueueItem } from "@/types/recipe";

interface Page {
  uid: string | null;
  attachChecked: boolean;
  projectLoading: boolean;
  /** The book's items: their arrival (not just their count) is what this waits on. */
  items: readonly unknown[] | null;
  metaHydrated: boolean;
  projectId: string;
}

/**
 * A save waiting on the account. The durable copy is `lib/saveIntent`, which
 * is what carries the promise across a sign-in redirect; the ref is the popup
 * path (desktop) and a browser that can't store anything. Either being set
 * means the same thing, and both are spent together.
 */
export function useSaveAfterSignIn(page: Page & { cookbook: boolean; save: () => void }) {
  const armedRef = useRef(false);

  /** Signing in first: written down, because a phone's sign-in takes the page away. */
  const armThroughSignIn = useCallback((projectId: string) => {
    armedRef.current = true;
    rememberSaveIntent(projectId);
  }, []);
  /** Signed in, but the account's copy isn't known yet: the save waits for it. */
  const armUntilAttached = useCallback(() => {
    armedRef.current = true;
  }, []);
  /** Walking away from sign-in cancels the save that opened it. */
  const cancel = useCallback(() => {
    armedRef.current = false;
    forgetSaveIntent();
  }, []);

  const { uid, attachChecked, projectLoading, items, metaHydrated, projectId, cookbook } = page;
  useEffect(() => {
    if (
      !saveCanResume({ signedIn: Boolean(uid), attachChecked, projectLoading, itemCount: items?.length ?? null, metaHydrated, cookbook })
    ) {
      return;
    }
    // One-shot, and also how a save survives the page being destroyed by a
    // sign-in redirect.
    const asked = takeSaveIntent(projectId);
    if (!armedRef.current && !asked) return;
    armedRef.current = false;
    forgetSaveIntent();
    page.save();
    // The uid, not the User object: Firebase replaces that object on every
    // token refresh, and this should fire on signing in, not hourly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, attachChecked, projectLoading, items, metaHydrated]);

  return { armThroughSignIn, armUntilAttached, cancel };
}

/**
 * Resumes checkout once an account exists, for a cook who chose a Pro plan
 * and was then sent through a phone's sign-in redirect. A same-tab sign-in
 * runs this too, in the same tick as the dialog's own choice, because the
 * intent is still stored; `useProPurchase` drops the second request while the
 * first checkout is open. No book to wait on, just an account.
 */
export function useProCheckoutAfterSignIn(uid: string | null, resume: (intent: ProUpgradeIntent) => void) {
  useEffect(() => {
    if (!uid) return;
    const intent = takeProUpgradeIntent();
    if (!intent) return;
    resume(intent);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid]);
}

/**
 * Buy & download (or Buy now), pressed signed out, carries on once there is
 * an account: on a phone, on the page the redirect came back to, once that
 * page has rebuilt the book (the record is for one book) and knows whether
 * the account already owns it.
 */
export function useCookbookPurchaseAfterSignIn(
  page: Page & { cookbookMode: boolean; accessStatus: string; resume: (then: CookbookPurchaseThen) => void },
) {
  const { uid, attachChecked, projectLoading, items, metaHydrated, projectId, cookbookMode, accessStatus } = page;
  useEffect(() => {
    if (
      !cookbookPurchaseCanResume({
        signedIn: Boolean(uid),
        attachChecked,
        projectLoading,
        itemCount: items?.length ?? null,
        metaHydrated,
        cookbookMode,
        accessLoading: accessStatus === "loading",
      })
    ) {
      return;
    }
    const then = takeCookbookPurchaseThenAfterSignIn(projectId);
    if (!then) return;
    page.resume(then);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, attachChecked, projectLoading, items, metaHydrated, cookbookMode, accessStatus, projectId]);
}

/**
 * Recipes a free preview held back (the book was full) go in once the book is
 * bought: `bookRoom` is null when the book has no cap.
 */
export function useAddAfterBookBought({
  bookRoom,
  addReadyRecipes,
  showToast,
}: {
  bookRoom: number | null;
  addReadyRecipes: (recipes: QueueItem[]) => Promise<number>;
  showToast: (message: string) => void;
}) {
  const [held, setHeld] = useState<QueueItem[] | null>(null);
  useEffect(() => {
    if (!held || bookRoom !== null) return;
    setHeld(null);
    void addReadyRecipes(held).then((added) => {
      if (added > 0) showToast(added === 1 ? "We added your other recipe." : `We added your other ${added} recipes.`);
    });
    // The queue's add methods are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [held, bookRoom]);
  /** Stable (a state setter). */
  return setHeld as (recipes: QueueItem[] | null) => void;
}
