"use client";

import { useRef } from "react";
import type { Access } from "@/lib/access/plans";
import { planSwitch } from "./planSwitch";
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
 * (./planSwitch.ts), so everything Studio asks of the page is in one call.
 *
 * Kept in a ref because the tools' hooks run before the page has its access
 * and its upgrade dialog: `ask` is stable, and `bind` points it at the
 * current ones each render.
 */
export function useStudioGate() {
  const current = useRef<(tool: StudioTool) => boolean>(() => true);
  const ask = useRef((tool: StudioTool) => current.current(tool)).current;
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
    current.current = (tool) => {
      if (!cookbookMode) return true;
      if (access.can({ kind: "book_design", tool })) return true;
      openUpgrade(STUDIO_TRIGGERS[tool]);
      return false;
    };
    return { switchToStudio: planSwitch(portal) };
  }
  return { ask, bind };
}
