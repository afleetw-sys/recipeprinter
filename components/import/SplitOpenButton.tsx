"use client";

import { useRef, useState, type ReactNode } from "react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { ChevronDownIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";

/**
 * One open button, split the way Print and Download are: the main half opens
 * the file, the arrow offers the other way in. Paprika's HTML export is a
 * folder, and a browser's file window can open files or folders but never
 * both, so the folder needs its own window; this keeps that one button
 * rather than two side by side (Amelia, 2026-12-08). Without `more` it's a
 * plain button.
 */
export function SplitOpenButton({
  label,
  ariaLabel,
  icon,
  onOpen,
  more,
  busy = false,
  variant,
}: {
  label: string;
  ariaLabel?: string;
  icon?: ReactNode;
  onOpen: () => void;
  more?: { label: string; onSelect: () => void };
  busy?: boolean;
  variant: "primary" | "secondary";
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const className = variant === "primary" ? "btn btn-primary" : "btn btn-secondary btn-compact";
  const main = (
    <button
      type="button"
      onClick={onOpen}
      disabled={busy}
      aria-busy={busy || undefined}
      aria-label={ariaLabel}
      className={className}
    >
      {busy ? <SpinnerIcon size={variant === "primary" ? ICON_SIZE.md : ICON_SIZE.sm} /> : icon}
      {label}
    </button>
  );
  if (!more) return main;
  return (
    <span className="recipe-print-split">
      {main}
      <button
        ref={anchorRef}
        type="button"
        className={className}
        disabled={busy}
        aria-label="More ways to open"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <ChevronDownIcon size={variant === "primary" ? ICON_SIZE.md : ICON_SIZE.sm} />
      </button>
      {open && (
        <AnchoredMenu anchorRef={anchorRef} onClose={() => setOpen(false)} label="Ways to open" align="end">
          <button
            type="button"
            role="menuitem"
            className="cp-menu__item"
            onClick={() => {
              setOpen(false);
              more.onSelect();
            }}
          >
            {more.label}
          </button>
        </AnchoredMenu>
      )}
    </span>
  );
}
