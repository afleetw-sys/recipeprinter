"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { IconButton } from "@/components/Controls";
import { ICON_SIZE, XIcon } from "@/components/icons";

/**
 * A contextual tip: a small card floating beside a control, with an arrow
 * pointing at it and a close button (lib/contextualTip says when one shows).
 * Non-blocking: no scrim, and it never takes focus, so the page under it
 * works as before. A tip that wants a spotlight draws its own (PhotoStyleTip).
 *
 * Positioned from script, following its target every frame while it shows:
 * the page scrolls, a sheet slides, the toolbar reflows. It only re-renders
 * when something actually moved.
 */

export type TipSide = "left" | "top" | "bottom";

/** From the target's edge to the tip, room for its arrow. */
const TOOLTIP_GAP = 12;
/** Closest the tip comes to the edge of the screen. */
const EDGE = 12;
/** How close the arrow may come to a corner of the tip. */
const ARROW_INSET = 18;

interface Placement {
  side: TipSide;
  top: number;
  left: number;
  /** Along the tip's edge, where the arrow sits, so it points at the middle
      of the target even when the tip is pushed off-centre. */
  arrow: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

/**
 * Where the tip goes: the first of `sides` it fits on, else the last.
 * `pad` is extra room kept around the target (a spotlight's opening).
 */
export function placeTip(
  rect: DOMRect,
  tip: { width: number; height: number },
  sides: TipSide[],
  pad = 0,
): Placement {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const offset = pad + TOOLTIP_GAP;
  const midX = rect.left + rect.width / 2;
  const midY = rect.top + rect.height / 2;
  const left = clamp(midX - tip.width / 2, EDGE, w - tip.width - EDGE);
  const across = clamp(midX - left, ARROW_INSET, tip.width - ARROW_INSET);
  const place = (side: TipSide): Placement | null => {
    if (side === "left") {
      if (rect.left - offset - tip.width < EDGE) return null;
      const top = clamp(midY - tip.height / 2, EDGE, h - tip.height - EDGE);
      return { side, left: rect.left - offset - tip.width, top, arrow: clamp(midY - top, ARROW_INSET, tip.height - ARROW_INSET) };
    }
    if (side === "top") {
      if (rect.top - offset - tip.height < EDGE) return null;
      return { side, top: rect.top - offset - tip.height, left, arrow: across };
    }
    if (rect.bottom + offset + tip.height > h - EDGE) return null;
    return { side, top: rect.bottom + offset, left, arrow: across };
  };
  for (const side of sides) {
    const placed = place(side);
    if (placed) return placed;
  }
  const last = sides[sides.length - 1] ?? "bottom";
  return last === "top"
    ? { side: "top", top: rect.top - offset - tip.height, left, arrow: across }
    : { side: "bottom", top: rect.bottom + offset, left, arrow: across };
}

export function AnchoredTip({
  target,
  id,
  title,
  children,
  onClose,
  sides = ["bottom", "top"],
  pad = 0,
  className = "",
}: {
  target: HTMLElement;
  /** For the title's id, which labels the tip. */
  id: string;
  title: ReactNode;
  children: ReactNode;
  onClose: (how: "close" | "escape") => void;
  sides?: TipSide[];
  pad?: number;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Placement | null>(null);

  useEffect(() => {
    let frame = 0;
    let last = "";
    const follow = () => {
      const tip = ref.current;
      const next = placeTip(
        target.getBoundingClientRect(),
        { width: tip?.offsetWidth ?? 0, height: tip?.offsetHeight ?? 0 },
        sides,
        pad,
      );
      const key = JSON.stringify(next);
      if (key !== last) {
        last = key;
        setPlacement(next);
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
    // `sides` is a literal at every call site; following the target is enough.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, pad]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") onClose("escape");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      className={`contextual-tip contextual-tip--${placement?.side ?? sides[0]} no-print ${className}`}
      role="dialog"
      aria-modal="false"
      aria-labelledby={`${id}-title`}
      style={{
        top: placement?.top ?? 0,
        left: placement?.left ?? 0,
        // Measured before it is placed, so it stays invisible for that first
        // frame rather than flashing in the corner.
        visibility: placement ? "visible" : "hidden",
        ["--arrow" as string]: `${placement?.arrow ?? 0}px`,
      }}
    >
      <div className="contextual-tip__head">
        <p id={`${id}-title`} className="contextual-tip__title">
          {title}
        </p>
        <IconButton className="icon-button--compact icon-button--bare" onClick={() => onClose("close")} aria-label="Close">
          <XIcon size={ICON_SIZE.sm} />
        </IconButton>
      </div>
      <p className="contextual-tip__body">{children}</p>
    </div>,
    document.body,
  );
}
