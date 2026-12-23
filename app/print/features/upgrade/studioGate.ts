"use client";

import { useRef } from "react";
import { downloadOffer, type Access } from "@/lib/access/plans";
import { planSwitch } from "./planSwitch";
import type { StudioWelcome } from "@/components/CookbookWelcomeDialog";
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
 * (./planSwitch.ts), so everything Studio asks of the page is in one call.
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
  function bind({
    access,
    cookbookMode,
    openUpgrade,
    ...portal
  }: {
    access: Access;
    cookbookMode: boolean;
    openUpgrade: (trigger: string) => void;
  } & Parameters<typeof planSwitch>[0]) {
    const { customerInfo } = portal;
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
    return { switchToStudio: planSwitch(portal), studioWelcome: welcome, studioAddonOffered };
  }
  return { ask, gate, bind };
}
