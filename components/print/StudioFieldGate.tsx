"use client";

import { createContext, useContext, type FocusEvent } from "react";
import { ProBadge } from "@/components/ProBadge";

/** The book tools whose words a field edits (app/print/features/upgrade/studioGate.ts). */
export type StudioFieldTool = "cover" | "chapters";

/**
 * Studio's gate, for the fields of the tools it unlocks: a cover line, a
 * chapter name. Every locked field asks when it's opened or focused, never on
 * the first key typed (Amelia, 2026-12-11): some fields asked on the click and
 * some on typing, and the ones that waited let you click in, then stopped you.
 *
 * Asking opens the Studio dialog when it says no. Outside the print page there
 * is no gate and every field is open.
 */
/** The page's Studio gate (app/print/features/upgrade/studioGate.ts): `ask`
    opens the Studio dialog when it refuses; `has` only says, for marking what
    is locked before anyone tries it (one crown on the page's toolbar). */
export interface StudioGateValue {
  ask: (tool: StudioTool) => boolean;
  has: (tool: StudioTool) => boolean;
  /** Opens the Studio dialog with no one tool behind it. */
  getStudio: () => void;
}

/** Every book tool Studio unlocks, the fields' two and page layout. */
export type StudioTool = StudioFieldTool | "layout";

const StudioFieldGateContext = createContext<StudioGateValue>({ ask: () => true, has: () => true, getStudio: () => {} });

export const StudioFieldGateProvider = StudioFieldGateContext.Provider;

export function useStudioFieldGate(): (tool: StudioFieldTool) => boolean {
  return useContext(StudioFieldGateContext).ask;
}

/** Whether this customer has a Studio tool, without asking: for drawing the
    crown and leaving off the editable look on what they can't change. */
export function useStudioAccess(): StudioGateValue {
  return useContext(StudioFieldGateContext);
}

/** The crown beside a book tool's control (Add chapter, Full page), only for
    a customer who hasn't got that tool: the same crown as every paid
    feature, Pro or Studio. */
export function StudioCrown({ tool, tooltip, variant = "inline" }: { tool: StudioTool; tooltip: string; variant?: "inline" | "overlay" }) {
  if (useStudioAccess().has(tool)) return null;
  return <ProBadge variant={variant} plan="studio" tooltip={tooltip} />;
}

/** The Studio tool behind a sheet's page: a cover, dedication or back cover;
    a chapter opener or its facing photo; a full-page photo. */
function sheetTool(sheet: { slots: readonly ({ kind: string } | null)[] } | undefined): StudioTool | null {
  const kind = sheet?.slots[0]?.kind;
  return kind === "section-photo" ? "chapters" : kind ? pageTool(kind) : null;
}

/** Whether a page's thumbnail (the rail, the phone's Pages panel) is muted:
    a page the customer can see in their theme but can't design without
    Studio (Amelia, 2026-12-11). The page itself, on the canvas, never is. */
export function useMutedThumb(): (sheet: { slots: readonly ({ kind: string } | null)[] } | undefined) => boolean {
  const { has } = useStudioAccess();
  return (sheet) => {
    const tool = sheetTool(sheet);
    return tool !== null && !has(tool);
  };
}

/** The Studio tool behind a book page's words: a cover or dedication, a
    chapter opener, a full-page photo. */
function pageTool(kind: string): StudioTool | null {
  return kind === "cover" ? "cover" : kind === "divider" ? "chapters" : kind === "image" ? "layout" : null;
}

/**
 * "Edit" and the crown, first on a page's toolbar (PrintDeck), when the page
 * is Studio's and the customer hasn't got it: worded like the Download
 * button, so it reads as "editing this page needs a plan" rather than an
 * action of its own (Amelia, 2026-12-11). The same on a phone, where the bar
 * shows for the page on screen, so a tap finds it. It opens the Studio dialog
 * for that page's tool. While it shows, the bar's "+" for lines they can't
 * write is hidden (print.css).
 */
export function PageStudioCrown({ kind }: { kind: string }) {
  const { has, ask } = useStudioAccess();
  const tool = pageTool(kind);
  if (!tool || has(tool)) return null;
  return (
    <div className="recipe-page-toolbar__group">
      <button
        type="button"
        className="recipe-page-toolbar__btn recipe-page-toolbar__btn--crown"
        aria-label="Edit this page with Studio"
        title="Editing this page is part of Studio"
        onClick={(event) => {
          event.stopPropagation();
          ask(tool);
        }}
      >
        Edit
        <ProBadge variant="inline" plan="studio" />
      </button>
    </div>
  );
}

/** An onFocus for a locked field: refused, the field lets go of the focus
    and the Studio dialog opens instead. */
export function useLockedFieldFocus(tool: StudioFieldTool | undefined) {
  const ask = useStudioFieldGate();
  return (event: FocusEvent<HTMLElement>): boolean => {
    if (!tool || ask(tool)) return true;
    event.currentTarget.blur();
    return false;
  };
}
