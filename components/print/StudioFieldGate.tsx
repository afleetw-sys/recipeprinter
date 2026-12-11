"use client";

import { createContext, useContext, type FocusEvent } from "react";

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
const StudioFieldGateContext = createContext<(tool: StudioFieldTool) => boolean>(() => true);

export const StudioFieldGateProvider = StudioFieldGateContext.Provider;

export function useStudioFieldGate(): (tool: StudioFieldTool) => boolean {
  return useContext(StudioFieldGateContext);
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
