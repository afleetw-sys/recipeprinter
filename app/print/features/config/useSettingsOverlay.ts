"use client";

import { useCallback, useEffect, useState, type Dispatch, type RefObject, type SetStateAction } from "react";
import { EXPANDED_NARROW_QUERY } from "@/lib/breakpoints";

/**
 * The settings panel as an overlay, in a desktop window too narrow for it to
 * be a column (`expandedNarrow`, lib/breakpoints.ts).
 *
 * There the panel takes no width, so the page gets the room, and it slides
 * over the page's right side when opened (print.css, "Settings over the
 * page"). Closed by the same corner button that opened it, by Escape, or by a
 * press anywhere outside it. A wider window, or the phone layout, never sees
 * `overlay` true, and `open` is ignored there.
 */
export function useSettingsOverlay(
  panelRef: RefObject<HTMLElement | null>,
  setSidePanelsHiddenRaw: Dispatch<SetStateAction<boolean>>,
) {
  const [overlay, setOverlay] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    // No matchMedia (jsdom in the unit tests): stays a column.
    if (typeof window.matchMedia !== "function") return;
    const mql = window.matchMedia(EXPANDED_NARROW_QUERY);
    const update = () => {
      setOverlay(mql.matches);
      // Crossing into the range starts closed, so the page is what shows.
      setOpen(false);
    };
    update();
    mql.addEventListener("change", update);
    return () => mql.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!overlay || !open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) setOpen(false);
    };
    const onPress = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (!target || panelRef.current?.contains(target)) return;
      // The corner button toggles on its own; a menu or dialog the panel
      // opened (portalled to <body>) is still the panel's.
      if (target.closest(".recipe-panel-toggle, [role='dialog'], [role='menu'], [role='listbox']")) return;
      setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onPress, true);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onPress, true);
    };
  }, [overlay, open, panelRef]);

  const toggle = useCallback(() => setOpen((value) => !value), []);
  // What reveals the side panels (the photo-style tip) opens the overlay too,
  // since in that range there's no column to un-hide.
  const setSidePanelsHidden: Dispatch<SetStateAction<boolean>> = useCallback(
    (value) => {
      setSidePanelsHiddenRaw(value);
      if (value === false) setOpen(true);
    },
    [setSidePanelsHiddenRaw],
  );
  return { overlay, open: overlay && open, toggle, setSidePanelsHidden };
}
