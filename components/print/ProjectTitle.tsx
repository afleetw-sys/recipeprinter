"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { PROJECT_NAME_MAX } from "@/components/RenameProjectDialog";

/** Two taps this close together on a touch screen are a double tap. */
const DOUBLE_TAP_MS = 350;

/**
 * A saved project's name, centred in the /print top bar beside its save
 * cloud (Amelia, 2026-12-19), for recipe cards and cookbooks alike. A
 * double click, or a double tap on a touch screen, turns it into a field to
 * rename it in place: Enter or clicking away keeps the new name, Escape
 * leaves it as it was. An empty or unchanged name changes nothing.
 * Enter on the focused name starts renaming too, for a keyboard. The save
 * cloud's menu still has Rename project.
 */
export function ProjectTitle({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  const lastTap = useRef(0);
  // Escape ends editing without the blur that follows keeping the text.
  const cancelled = useRef(false);

  function start() {
    cancelled.current = false;
    setValue(name);
    setEditing(true);
  }

  function finish() {
    setEditing(false);
    if (cancelled.current) return;
    const next = value.trim();
    if (next && next !== name.trim()) onRename(next);
  }

  // Mobile Safari doesn't send dblclick for a double tap, so taps are timed.
  function onTouchEnd() {
    const now = Date.now();
    if (now - lastTap.current < DOUBLE_TAP_MS) {
      lastTap.current = 0;
      start();
    } else {
      lastTap.current = now;
    }
  }

  if (editing) {
    return (
      <input
        className="rp-project-title rp-project-title__field"
        aria-label="Project name"
        value={value}
        maxLength={PROJECT_NAME_MAX}
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setValue(event.target.value)}
        onBlur={finish}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          } else if (event.key === "Escape") {
            event.preventDefault();
            cancelled.current = true;
            event.currentTarget.blur();
          }
        }}
      />
    );
  }

  return (
    <span
      className="rp-project-title"
      tabIndex={0}
      title="Double-click to rename"
      aria-label={`${name}. Press Enter to rename.`}
      onDoubleClick={start}
      onTouchEnd={onTouchEnd}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          start();
        }
      }}
    >
      {name}
    </span>
  );
}
