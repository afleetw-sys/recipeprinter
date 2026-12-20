"use client";

import { useRef, useState } from "react";
import { downloadOffer, type Access } from "@/lib/access/plans";
import { planSwitch } from "./planSwitch";
import { openPlanPortal } from "@/lib/planPortal";
import { dueForBook, markBook, remindsWhenDone } from "@/lib/studioDoneReminder";
import type { StudioDoneChoice } from "@/components/StudioDoneReminder";
import type { StudioWelcome } from "@/components/CookbookWelcomeDialog";
import { track } from "@/lib/analytics";
import { STUDIO_TRIGGERS } from "@/lib/studioUpgradeCopy";
import { studioAddonStatusOf } from "@/lib/recipePrinterPurchases";

/** A book tool Studio unlocks (lib/access/plans.ts `book_design`). */

export type StudioTool = "cover" | "chapters" | "layout";

/**
 * The print page's one Studio gate: asked by the cover, chapter and page
 * layout tools before they change the book. Allowed → the tool goes ahead;
 * refused → the Studio dialog opens on that tool and the change doesn't
 * happen. Choosing recipes never asks (part of the free preview); moving them
 * around the book does, through the chapters tool (Organize's drag, sort and
 * move to a chapter, Amelia 2026-12-11, a28eff32). What a book already has
 * stays and shows.
 *
 * Studio is live and permanent (2026-12-14), so this decides on every press.
 * Which plan unlocks a tool is lib/access/plans.ts's answer (`canUse`), never
 * this file's.
 *
 * `bind` also hands back "Switch to Studio" for a paying Pro member
 * (./planSwitch.ts) and monthly Studio's reminder after a book's download
 * (`studioDone`, lib/studioDoneReminder.ts), so everything Studio asks of the
 * page is in one call.
 *
 * Kept in a ref because the tools' hooks run before the page knows whether
 * the open book is bought (useCookbookPurchase) and has its upgrade dialog:
 * `ask` is stable, and `bind` points it at the current ones each render. The
 * account's ownership itself is read at the top of the page (Release E).
 * Until the first `bind`, every tool is refused, never allowed: the tools ask
 * only from a cook's press, which always comes after a render has bound it.
 */
export function useStudioGate() {
  const current = useRef<(tool: StudioTool) => boolean>(() => false);
  const allowed = useRef<(tool: StudioTool) => boolean>(() => false);
  const ask = useRef((tool: StudioTool) => current.current(tool)).current;
  /** For the page's context: `ask`, and `has` to mark what is locked
      without opening anything (components/print/StudioFieldGate.tsx). */
  const getStudio = useRef<() => void>(() => {});
  const gate = useRef({ ask, has: (tool: StudioTool) => allowed.current(tool), getStudio: () => getStudio.current() }).current;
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
    ...portal
  }: {
    access: Access;
    cookbookMode: boolean;
    openUpgrade: (trigger: string) => void;
    bookId: string | null;
  } & Parameters<typeof planSwitch>[0]) {
    const { cookPilotUser, customerInfo, showErrorToast } = portal;
    const studioDone = {
      open: doneOpen,
      busy: doneBusy,
      /** Studio added to Pro Annual: the reminder offers cancelling the add-on, Pro untouched. */
      addon: studioAddonStatusOf(customerInfo) === "has_addon",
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
        access.can({ kind: "book_download" })
          ? "included"
          : downloadOffer(place, { hasGiftCredit: false, isPartner: false }) === "book_or_studio"
            ? "grandfathered"
            : "pitch",
      getStudio: () => openUpgrade(STUDIO_TRIGGERS.general),
    };
    // A paying Pro Annual member gets Studio as an add-on beside their year,
    // or the year switched to Studio Annual (lib/studioAddon.ts).
    const studioAddonOffered = studioAddonStatusOf(customerInfo) === "eligible";
    return { switchToStudio: planSwitch(portal), studioDone, studioWelcome: welcome, studioAddonOffered };
  }
  return { ask, gate, bind };
}
