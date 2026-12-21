/**
 * Getting a print ready before anyone presses Print (A-3, out of the print
 * page): recipe photos warmed into the HTTP cache, a card deck drawn whole once
 * its layout settles, local photos packed ahead for the Safari hand-off, and
 * the once-per-person "Have more recipes to print?" before the first print and
 * the "Ready for your next recipe?" toast after every one. Called where these
 * effects always ran in the page, so they keep their order.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { printIsNative } from "@/lib/browserApp";
import { prepareLocalPhotos } from "@/lib/printHandoff";
import { isIOSPrinter } from "@/lib/printGesture";
import { type AccountPromptSeen, loadPostPrintDialogSeenOnAccount, markPostPrintDialogShown, markPostPrintDialogShownOnDevice, offerBeforePrint, shouldShowPostPrintDialog } from "@/lib/postPrintDialog";
import { QueueItem } from "@/types/recipe";
import { NavItem } from "@/lib/usePrintSheets";
import { User } from "firebase/auth";
import { usePageDialogsStore, usePrintJobStore, usePrintOutputStore, useProjectMetaStore, useToastStore } from "@/app/print/state/stores";
import { recordFinishedPrint } from "@/lib/soloPrintCount";
import { proStatusKnown } from "@/lib/proStatusGate";
import type { CustomerInfoLoadStatus } from "@/lib/proAccessFallback";

/** Above this many pages a recipe-card deck keeps drawing only the pages near
    the reader, like a cookbook, instead of the whole deck up front. */
const FULL_CARD_DECK_MAX_PAGES = 80;

export interface PrintReadinessDeps {
  bookImageOf: (item: QueueItem) => string | undefined;
  cookbookMode: boolean;
  navItems: NavItem[];
  printLayoutReady: boolean;
  cookPilotUser: User | null;
  /** The toast's Change recipe (the page's `printDifferentRecipe`). */
  changeRecipe: () => void;
  /** Whether the account's plan has answered (lib/proStatusGate), from these. */
  cookPilotAuthReady: boolean;
  customerInfoStatus: CustomerInfoLoadStatus;
  profileSettledUid: string | null;
}

export function usePrintReadiness({ bookImageOf, cookbookMode, navItems, printLayoutReady, cookPilotUser, changeRecipe, cookPilotAuthReady, customerInfoStatus, profileSettledUid }: PrintReadinessDeps) {
  // A paid member whose plan hasn't answered reads as free: never asked then.
  const planKnown = proStatusKnown({
    authReady: cookPilotAuthReady,
    signedIn: Boolean(cookPilotUser),
    liveStatus: customerInfoStatus,
    profileSettled: Boolean(cookPilotUser) && profileSettledUid === cookPilotUser?.uid,
  });
  // The after-print toast is delayed, and a homepage cookbook begins life as
  // cards while its project metadata is being built, so the render that
  // schedules it can still read `false`. Read the current mode when the
  // timer actually fires.
  const cookbookModeRef = useRef(cookbookMode);
  cookbookModeRef.current = cookbookMode;
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setShowDonateDialog } = usePageDialogsStore();
  const { showDoneToast } = useToastStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { items } = usePrintJobStore();
  const projectMeta = useProjectMetaStore();
  // ── Get the print's work done before the click ───────────────────────────
  //
  // Safari shows its print dialog only after the whole deck is drawn AND every
  // image in it has loaded. The deck normally draws five pages, and a photo on
  // a page nobody has scrolled to was never fetched, so pressing Print kicked
  // off the full render plus a download of every remaining recipe photo, and
  // the dialog waited on all of it (the multi-second delay reported
  // 2026-10-01). Neither can move after the click — `print()` has to stay
  // inside it (see `printNow`) — so both move before it.

  // Fetch every recipe photo into the HTTP cache once the deck is up, so the
  // print decodes from cache instead of waiting on the network. Same
  // `no-referrer` as the card's own <img>, so hotlink-protected hosts answer
  // this request exactly as they will answer the card's. Cards only: a
  // cookbook's PDF renders on the server, so this was 89 MB of photos for a
  // print that never happens (docs/perf-audit-2026-12).
  const printPhotoUrls = useMemo(() => {
    if (cookbookMode) return [];
    const urls = (items ?? []).map(bookImageOf).filter((src): src is string => Boolean(src) && !src!.startsWith("data:"));
    return Array.from(new Set(urls));
  }, [items, bookImageOf, cookbookMode]);
  useEffect(() => {
    if (printPhotoUrls.length === 0) return;
    const warmed: HTMLImageElement[] = [];
    const idle = window.setTimeout(() => {
      for (const src of printPhotoUrls) {
        const img = new Image();
        img.referrerPolicy = "no-referrer";
        img.decoding = "async";
        img.src = src;
        warmed.push(img);
      }
    }, 1_500);
    return () => {
      window.clearTimeout(idle);
      warmed.forEach((img) => img.removeAttribute("src"));
    };
  }, [printPhotoUrls]);
  // Every photo in the deck starts loading the moment the whole deck is drawn.
  // Card photos are `loading="lazy"`, which is right for editing but means a
  // page just drawn for printing has photos that have not even been requested:
  // Safari then fetches and decodes them while building the print, and the
  // dialog waits. Switched in place, not by prop, so the dozens of cards on a
  // big deck don't re-render for it; `afterprint` redraws the window anyway.
  /**
   * Recipe cards: draw the whole deck once its layout has settled.
   *
   * The deck draws only the pages near the reader (DECK_WINDOW in PrintDeck),
   * so every card further away was drawn for the FIRST time at the moment of
   * printing, mid-click, and printed off a layout that had never once been on
   * the page. Printing a large set came out differently the first time than
   * the second, when those cards had been drawn once already. Drawing them all
   * in the background, a moment after the layout is ready, makes every print a
   * "second" print. The window exists for 60-recipe cookbooks being edited, so
   * cookbooks keep it, and so does an unusually large set of cards.
   */
  const [cardDeckDrawn, setCardDeckDrawn] = useState(false);
  const cardDeckDrawable = !cookbookMode && navItems.length <= FULL_CARD_DECK_MAX_PAGES;
  useEffect(() => {
    if (!cardDeckDrawable) {
      setCardDeckDrawn(false);
      return;
    }
    // Once drawn it stays drawn: a settings change re-measures behind the
    // double buffer, and unmounting the deck for it would only redo the work.
    if (!printLayoutReady || cardDeckDrawn) return;
    const timer = window.setTimeout(() => setCardDeckDrawn(true), 600);
    return () => window.clearTimeout(timer);
  }, [cardDeckDrawable, printLayoutReady, cardDeckDrawn]);
  /**
   * Whether this account has seen "Have more recipes to print?", read once
   * per sign-in so a person sees it once wherever they print
   * (lib/postPrintDialog.ts). An unreadable account counts as seen. Held as
   * a plain value: Print decides inside the click and can't wait on a read.
   */
  const accountSeenRef = useRef<{ uid: string | null; seen: AccountPromptSeen }>({ uid: null, seen: "signed_out" });
  /** Pro as of the latest render (Pro can already print several recipes at
      once, so it is neither asked nor told). */
  const hasProRef = useRef(false);
  useEffect(() => {
    const uid = cookPilotUser?.uid;
    if (!uid) {
      accountSeenRef.current = { uid: null, seen: "signed_out" };
      return;
    }
    accountSeenRef.current = { uid, seen: "reading" };
    void loadPostPrintDialogSeenOnAccount(uid)
      .catch(() => true)
      .then((onAccount) => {
        if (accountSeenRef.current.uid !== uid) return;
        accountSeenRef.current = { uid, seen: onAccount ? "seen" : "unseen" };
        if (onAccount) markPostPrintDialogShownOnDevice();
        // Seen here while signed out, now signed in: carry it to the account
        // so their other devices know.
        else if (!shouldShowPostPrintDialog()) void markPostPrintDialogShown(uid);
      });
  }, [cookPilotUser?.uid]);
  /**
   * "Have more recipes to print?" (components/PrintDialogs.tsx), in place of
   * the cook's first card print: Pro to add the rest, or print this one.
   * True when it opened, and the press prints nothing.
   */
  function offerMoreBeforePrint(proLocked: boolean): boolean {
    const account = accountSeenRef.current;
    if (!offerBeforePrint({ cookbookMode, planKnown, hasPro: hasProRef.current, proLocked, account: account.seen })) return false;
    void markPostPrintDialogShown(account.uid);
    setShowDonateDialog(true);
    return true;
  }
  /**
   * "Ready for your next recipe?" after every card print or download, with
   * Change recipe on it. Never after an import. Not for Pro, who adds more
   * instead.
   */
  function offerNextRecipe(delayMs: number) {
    window.setTimeout(() => {
      if (cookbookModeRef.current || hasProRef.current) return;
      showDoneToast("Ready for your next recipe?", { label: "Change recipe", run: changeRecipe });
    }, delayMs);
  }
  /**
   * Local photos ready to travel to Safari (see lib/printHandoff), kept current
   * ahead of time on iPhone browsers whose print is not their own: the link
   * has to open inside the tap, and reading a photo is not instant.
   */
  const handoffPhotosRef = useRef<Map<string, string>>(new Map());
  useEffect(() => {
    if (!items || !isIOSPrinter() || printIsNative()) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void prepareLocalPhotos(items, projectMeta.meta, handoffPhotosRef.current).then((photos) => {
        if (!cancelled) handoffPhotosRef.current = photos;
      });
    }, 600);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [items, projectMeta.meta]);

  /**
   * After a print we started closes, plain cards offer the next recipe
   * (afterprint fires whether the cook saved, printed or cancelled, so a
   * cookbook's own post-export screen takes its place). A fresh Pro or
   * cookbook purchase skips the next one: they have their own. Read by the
   * output store's `afterprint` listener, set as the page renders, as the
   * store used to set it.
   */
  const skipNextToastRef = useRef(false);
  usePrintOutputStore().onPrintClosedRef.current = () => {
    const skip = skipNextToastRef.current;
    skipNextToastRef.current = false;
    // A card print of one recipe counts toward Add more's "Print the rest
    // all at once" (lib/soloPrintCount).
    if (!cookbookMode) recordFinishedPrint(items);
    if (cookbookMode || skip) return;
    offerNextRecipe(150);
  };
  const skipNextPostPrintPrompt = () => {
    skipNextToastRef.current = true;
  };

  return { offerMoreBeforePrint, offerNextRecipe, handoffPhotosRef, hasProRef, cardDeckDrawn, skipNextPostPrintPrompt };
}
