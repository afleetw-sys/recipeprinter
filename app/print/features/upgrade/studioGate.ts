"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { downloadOffer, plansInclude, type Access } from "@/lib/access/plans";
import { preparingRecipes } from "@/lib/book/studioStage";
import { planSwitch } from "./planSwitch";
import { openPlanPortal } from "@/lib/planPortal";
import { dueForBook, markBook, remindsWhenDone } from "@/lib/studioDoneReminder";
import type { StudioDoneChoice } from "@/components/StudioDoneReminder";
import type { StudioWelcome } from "@/components/CookbookWelcomeDialog";
import { track } from "@/lib/analytics";
import { STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";

/** A book tool Studio unlocks (lib/access/plans.ts `book_design`). */

export type StudioTool = "cover" | "chapters" | "layout";

/**
 * The print page's one Studio gate: asked by the cover, chapter and page
 * layout tools before they change the book. Allowed → the tool goes ahead;
 * refused → the Studio dialog opens on that tool and the change doesn't
 * happen. Choosing recipes and putting them in order never asks (they're part
 * of a free preview, the plan's "Customize or create" table), and what a book
 * already has stays and shows.
 *
 * With Studio not live every book tool is allowed, exactly as today
 * (`canUse` with the flag off), so this is inert until launch.
 *
 * `bind` also hands back "Switch to Studio" for a paying Pro member
 * (./planSwitch.ts) and monthly Studio's reminder after a book's download
 * (`studioDone`, lib/studioDoneReminder.ts), so everything Studio asks of the
 * page is in one call.
 *
 * Kept in a ref because the tools' hooks run before the page has its access
 * and its upgrade dialog: `ask` is stable, and `bind` points it at the
 * current ones each render.
 *
 * `preparing` is the book's stage (lib/book/studioStage.ts): its recipes
 * alone, without the designer. The page lays its sheets out before it knows
 * its access, so `bind` settles it during the same render (React re-renders
 * at once, before anything paints), and the sheets read it from here.
 */
export function useStudioGate() {
  const current = useRef<(tool: StudioTool) => boolean>(() => true);
  const allowed = useRef<(tool: StudioTool) => boolean>(() => true);
  const ask = useRef((tool: StudioTool) => current.current(tool)).current;
  /** For the page's context: `ask`, and `has` to mark what is locked
      without opening anything (components/print/StudioFieldGate.tsx). */
  const getStudio = useRef<() => void>(() => {});
  const [preparing, setPreparing] = useState(false);
  const gate = useMemo(
    () => ({ ask, has: (tool: StudioTool) => allowed.current(tool), getStudio: () => getStudio.current(), preparing }),
    [ask, preparing],
  );
  // A Studio member's book is marked as theirs once (ProjectMeta.designedWithStudio),
  // after the render that found it unmarked.
  const stamp = useRef<(() => void) | null>(null);
  useEffect(() => {
    const mark = stamp.current;
    stamp.current = null;
    mark?.();
  });
  // Monthly Studio's reminder: a download in the Cookbook ready dialog arms
  // it, and it opens when that dialog closes, never on top of it.
  const downloaded = useRef(false);
  const [doneOpen, setDoneOpen] = useState(false);
  const [doneBusy, setDoneBusy] = useState(false);
  function bind({
    access,
    cookbookMode,
    openUpgrade,
    bookId,
    book,
    ...portal
  }: {
    access: Access;
    cookbookMode: boolean;
    openUpgrade: (trigger: string) => void;
    bookId: string | null;
    /** Whether the book holds the designer's work, whether it's marked as a
        Studio member's, and the mark. */
    book: { designed: boolean; marked: boolean; mark: () => void };
  } & Parameters<typeof planSwitch>[0]) {
    const stage = preparingRecipes({ cookbookMode, canDesign: access.can({ kind: "book_design", tool: "cover" }), designed: book.designed });
    if (stage !== preparing) setPreparing(stage);
    stamp.current = cookbookMode && !book.marked && plansInclude(access.owned, "book_design") ? book.mark : null;
    const { cookPilotUser, customerInfo, showErrorToast } = portal;
    const studioDone = {
      open: doneOpen,
      busy: doneBusy,
      /** A cookbook file was downloaded from the Cookbook ready dialog. */
      downloaded: () => {
        downloaded.current = true;
      },
      /** The Cookbook ready dialog closed: remind now if this is the time. */
      readyClosed: () => {
        if (!downloaded.current) return;
        downloaded.current = false;
        const uid = cookPilotUser?.uid;
        // A book bought (or credited, or partner-unlocked) never needed
        // Studio, so its download says nothing about the plan. A book made
        // before launch but never bought did: someone who took monthly Studio
        // to finish it is reminded like anyone else.
        const bought = access.place.kind === "book" && access.place.bought;
        if (!uid || !bookId || bought || !remindsWhenDone(customerInfo)) return;
        const due = dueForBook(window.localStorage, uid, bookId);
        markBook(window.localStorage, uid, bookId, due);
        if (!due) return;
        setDoneOpen(true);
        track("studio_done_prompt_shown", {});
      },
      choose: (choice: StudioDoneChoice) => {
        track("studio_done_prompt_choice", { choice });
        if (choice === "keep" || !cookPilotUser) {
          setDoneOpen(false);
          return;
        }
        setDoneBusy(true);
        void openPlanPortal({
          getIdToken: () => cookPilotUser.getIdToken(),
          fallbackUrl: customerInfo?.managementURL ?? null,
        }).then((opened) => {
          setDoneBusy(false);
          if (opened === "opened") setDoneOpen(false);
          else showErrorToast("Couldn't open your billing page right now. Try again from Settings.");
        });
      },
    };
    getStudio.current = () => openUpgrade(STUDIO_TRIGGERS.general);
    allowed.current = (tool) => !cookbookMode || access.can({ kind: "book_design", tool });
    current.current = (tool) => {
      if (allowed.current(tool)) return true;
      openUpgrade(STUDIO_TRIGGERS[tool]);
      return false;
    };
    const place = access.place;
    const welcome: StudioWelcome = {
      mode:
        access.owned.plans.has("studio") || (place.kind === "book" && place.bought)
          ? "included"
          : downloadOffer(place, { hasGiftCredit: false, isPartner: false }) === "book_or_studio"
            ? "grandfathered"
            : "pitch",
      getStudio: () => openUpgrade(STUDIO_TRIGGERS.general),
    };
    return { switchToStudio: planSwitch(portal), studioDone, studioWelcome: welcome };
  }
  return { ask, gate, bind, preparing };
}
