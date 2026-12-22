"use client";

import { useEffect, useId, useState, type MouseEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ICON_SIZE, XIcon } from "@/components/icons";

/**
 * A small panel that opens beside Recipe design's sidebar from a button in
 * it, the way a design tool opens a setting's details beside its inspector:
 * the rest of a group (each size on its own, every printed word) without the
 * sidebar stretching down to hold it (Amelia, 2026-12-21). On a phone it sits
 * over the foot of the screen (print.css `.recipe-sizes-popover`).
 *
 * `useSidePanel` is the open state and where the panel sits; `SidePanel`
 * draws it. Escape, its close button or its button again closes it.
 */
export function useSidePanel() {
  // Beside the sidebar, level with the button that opened it. Null while
  // it's closed.
  const [at, setAt] = useState<{ top: number; right: number } | null>(null);
  const open = at !== null;
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAt(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);
  return {
    id,
    open,
    at,
    close: () => setAt(null),
    /** The button's click: opens the panel beside the sidebar, or closes it. */
    toggle: (event: MouseEvent<HTMLElement>) => {
      if (open) {
        setAt(null);
        return;
      }
      const button = event.currentTarget.getBoundingClientRect();
      const sidebar = event.currentTarget.closest(".recipe-config-panel")?.getBoundingClientRect();
      setAt({
        top: Math.max(8, Math.min(button.top - 16, window.innerHeight - 480)),
        right: sidebar ? window.innerWidth - sidebar.left + 8 : 8,
      });
    },
    /** For the button that opens it. */
    buttonProps: { "aria-expanded": open, "aria-controls": id },
  };
}

export function SidePanel({
  panel,
  title,
  closeLabel,
  foot,
  children,
}: {
  panel: ReturnType<typeof useSidePanel>;
  title: string;
  closeLabel: string;
  /** A short note pinned under what scrolls. */
  foot?: ReactNode;
  children: ReactNode;
}) {
  if (!panel.at) return null;
  return createPortal(
    <div
      id={panel.id}
      className="recipe-sizes-popover no-print"
      role="dialog"
      aria-labelledby={`${panel.id}-title`}
      style={{ top: panel.at.top, right: panel.at.right }}
    >
      <div className="recipe-sizes-popover__head">
        <h3 id={`${panel.id}-title`} className="recipe-sizes-popover__title">
          {title}
        </h3>
        <button
          type="button"
          className="icon-button icon-button--bare recipe-sizes-popover__close"
          aria-label={closeLabel}
          onClick={panel.close}
        >
          <XIcon size={ICON_SIZE.md} />
        </button>
      </div>
      <div className="recipe-sizes-popover__body">{children}</div>
      {foot && <p className="recipe-sizes-popover__foot">{foot}</p>}
    </div>,
    document.body,
  );
}
