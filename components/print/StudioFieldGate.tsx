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
  /** The book shows its recipes alone, without the designer
      (lib/book/studioStage.ts): the designer's controls aren't drawn. */
  preparing: boolean;
}

/** Every book tool Studio unlocks, the fields' two and page layout. */
export type StudioTool = StudioFieldTool | "layout";

const StudioFieldGateContext = createContext<StudioGateValue>({ ask: () => true, has: () => true, getStudio: () => {}, preparing: false });

export const StudioFieldGateProvider = StudioFieldGateContext.Provider;

export function useStudioFieldGate(): (tool: StudioFieldTool) => boolean {
  return useContext(StudioFieldGateContext).ask;
}

/** Whether this customer has a Studio tool, without asking: for drawing the
    crown and leaving off the editable look on what they can't change. */
export function useStudioAccess(): StudioGateValue {
  return useContext(StudioFieldGateContext);
}

/** Whether to draw a designer's control (Add chapter, Add blank page, Full
    page, Move to chapter): not while the book is its recipes alone. */
export function useBookTools(): boolean {
  return !useContext(StudioFieldGateContext).preparing;
}

/** The crown beside a book tool's control (Add chapter, Full page), only for
    a customer who hasn't got that tool: the same crown as every paid
    feature, Pro or Studio. */
export function StudioCrown({ tool, tooltip, variant = "inline" }: { tool: StudioTool; tooltip: string; variant?: "inline" | "overlay" }) {
  const { has, preparing } = useStudioAccess();
  // A book at its recipes alone draws none of the designer's controls, and
  // what's left of one there (Organize's reordering) is free.
  if (has(tool) || preparing) return null;
  return <ProBadge variant={variant} plan="studio" tooltip={tooltip} />;
}

/** One quiet line under the Cookbook settings title for a book its customer
    can't design: what Studio is, as the whole designer rather than a list of
    locked parts, and a way to it. No banner (Amelia, 2026-12-11). */
export function StudioNote() {
  const { has, getStudio, preparing } = useStudioAccess();
  // A book still at its recipes has the Design your cookbook section instead.
  if (has("cover") || preparing) return null;
  return (
    <p className="recipe-config-panel__note recipe-config-panel__note--studio">
      <ProBadge variant="inline" plan="studio" />
      <span>
        Unlock all cookbook design tools{" "}
        <span className="whitespace-nowrap">
          with{" "}
          <button type="button" className="recipe-config-panel__note-link" onClick={getStudio}>
            Studio
          </button>
          .
        </span>
      </span>
    </p>
  );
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
