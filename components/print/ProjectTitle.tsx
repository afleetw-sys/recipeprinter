"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ICON_SIZE, PencilIcon } from "@/components/icons";
import { PROJECT_NAME_MAX } from "@/components/RenameProjectDialog";

/**
 * A saved project's name, renamed in place: centred in the desktop /print top
 * bar beside its save cloud (Amelia, 2026-12-19), and the first row of the
 * phone bar's "⋯" with a pencil after it (`menuItem`, 2026-12-20).
 *
 * One click or one tap turns it into a field (2026-12-20; it was a double
 * click). Enter or leaving the field keeps the new name, and so does the "⋯"
 * closing around it (a tap outside, Tab). Escape leaves it as it was. An
 * empty or unchanged name changes nothing.
 */
export function ProjectTitle({
  name,
  onRename,
  menuItem = false,
}: {
  name: string;
  onRename: (name: string) => void;
  /** Drawn as a row of a menu (PrintMoreMenu), with a pencil to its right. */
  menuItem?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name);
  // What finishing needs, readable from the unmount below.
  const latest = useRef({ value, name, onRename, editing });
  latest.current = { value, name, onRename, editing };
  // Escape ends editing without the blur or close that follows keeping the text.
  const cancelled = useRef(false);

  function start() {
    cancelled.current = false;
    setValue(name);
    setEditing(true);
  }

  function keep() {
    const { value: typed, name: was, onRename: rename } = latest.current;
    latest.current.editing = false;
    if (cancelled.current) return;
    const next = typed.trim();
    if (next && next !== was.trim()) rename(next);
  }

  function finish() {
    setEditing(false);
    keep();
  }

  useEffect(() => {
    // The "⋯" closes on Escape in a window capture listener and stops it
    // there (useMenuDismiss), so the field never hears it, and closing can
    // unmount the field before a later window listener runs. This one is added
    // on mount, before the menu's (a child's effects run before its
    // parent's), so it always hears Escape first.
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape" && latest.current.editing) cancelled.current = true;
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  // A menu that closes while the field is open (a tap outside it, Tab) takes
  // the field away with no blur: keep what was typed, as leaving it would.
  useEffect(
    () => () => {
      if (latest.current.editing) keep();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  if (editing) {
    const field = (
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
          } else if (event.key.startsWith("Arrow")) {
            // The caret's, not the menu's next row.
            event.stopPropagation();
          }
        }}
      />
    );
    return menuItem ? <div className="rp-project-title__row">{field}</div> : field;
  }

  return (
    <button
      type="button"
      role={menuItem ? "menuitem" : undefined}
      className={menuItem ? "cp-menu__item rp-project-title rp-project-title--menu" : "rp-project-title"}
      title="Rename"
      aria-label={`${name}, rename`}
      onClick={start}
    >
      <span className="rp-project-title__name">{name}</span>
      {menuItem && <PencilIcon size={ICON_SIZE.md} />}
    </button>
  );
}
