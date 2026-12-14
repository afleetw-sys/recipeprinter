"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnchoredTip } from "@/components/AnchoredTip";
import type { PhotoStyle } from "@/lib/project";

export interface PhotoStyleTipState {
  mode: PhotoStyle;
  /** Where the Photos section it points at is showing: the desktop panel, or
      the phone's "Every recipe" sheet. Both are always mounted (the panel is
      only moved off-screen on a phone), so the tip has to be told which one,
      or the hidden copy spotlights a section nobody can see and its scrim
      covers the whole screen. */
  surface: "panel" | "sheet";
}

/** Room left around the section inside the spotlight's opening. */
const SPOTLIGHT_PAD = 8;
const SPOTLIGHT_RADIUS = 14;

/**
 * The scrim's shape: the whole screen, minus a rounded opening over `rect`.
 * `evenodd` is what makes the inner shape a hole, and a clip-path hole is also
 * a hole for the pointer, so the section inside stays clickable while a click
 * anywhere on the dimmed part lands on the scrim.
 */
function spotlightPath(rect: DOMRect): string {
  const w = window.innerWidth;
  const h = window.innerHeight;
  const x = rect.left - SPOTLIGHT_PAD;
  const y = rect.top - SPOTLIGHT_PAD;
  const rw = rect.width + SPOTLIGHT_PAD * 2;
  const rh = rect.height + SPOTLIGHT_PAD * 2;
  const r = Math.min(SPOTLIGHT_RADIUS, rw / 2, rh / 2);
  return (
    `M0 0H${w}V${h}H0Z ` +
    `M${x + r} ${y}H${x + rw - r}A${r} ${r} 0 0 1 ${x + rw} ${y + r}` +
    `V${y + rh - r}A${r} ${r} 0 0 1 ${x + rw - r} ${y + rh}` +
    `H${x + r}A${r} ${r} 0 0 1 ${x} ${y + rh - r}` +
    `V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`
  );
}

/**
 * Dims everything but the "Every recipe" Photos section, following it every
 * frame while it shows: the panel scrolls, and on a phone the sheet it lives
 * in is still sliding up when this mounts. The tip beside it is a plain
 * AnchoredTip: beside the section when there is room to its left (the desktop
 * panel, on the right edge of the screen), otherwise above it (a phone's
 * sheet, at the bottom), otherwise below.
 */
function Spotlight({ target, onDismiss }: { target: HTMLElement; onDismiss: () => void }) {
  const [path, setPath] = useState<string | null>(null);

  useEffect(() => {
    let frame = 0;
    let last = "";
    const follow = () => {
      const next = spotlightPath(target.getBoundingClientRect());
      if (next !== last) {
        last = next;
        setPath(next);
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [target]);

  return (
    <>
      {path &&
        createPortal(
          <div
            className="recipe-photo-style-spotlight no-print"
            style={{ clipPath: `path(evenodd, "${path}")` }}
            onClick={onDismiss}
            aria-hidden
          />,
          document.body,
        )}
      <AnchoredTip
        target={target}
        id="photo-style-tooltip"
        title="Change every recipe at once"
        onClose={onDismiss}
        sides={["left", "top", "bottom"]}
        pad={SPOTLIGHT_PAD}
        className="contextual-tip--over-scrim"
      >
        These settings update the photo on every recipe in one go.
      </AnchoredTip>
    </>
  );
}

/**
 * Mounted inside the "Every recipe" Photos section once a cook has set the
 * same layout on recipe after recipe from each page's own Photo dialog (see
 * lib/photoStyleStreak.ts). Takes no room there itself: it only finds the
 * section, then dims everything else and floats the tip beside it. The tiles
 * in the section are the answer; closing, Escape, or a click on the dimmed
 * part is "not now".
 */
export function PhotoStyleTip({ onDismiss }: { onDismiss: () => void }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [section, setSection] = useState<HTMLElement | null>(null);

  useEffect(() => {
    const found = ref.current?.closest<HTMLElement>("[data-photo-style-section]") ?? null;
    found?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    setSection(found);
  }, []);

  return (
    <span ref={ref} hidden>
      {section && <Spotlight target={section} onDismiss={onDismiss} />}
    </span>
  );
}
