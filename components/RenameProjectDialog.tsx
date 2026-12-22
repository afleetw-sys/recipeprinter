"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Dialog } from "@/components/Dialog";
import { IconButton } from "@/components/Controls";
import { ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";

/** Long enough for any name a cook would type, short enough that a list card stays a card. */
export const PROJECT_NAME_MAX = 120;

/**
 * The one way to rename a project, from the Projects grid and from inside the
 * open project alike, so the two can't drift into different rules.
 *
 * Renames the project only. A cookbook's cover title is printed on the book and
 * is edited on the cover itself; this is the name it goes by in Projects.
 *
 * A name can't be blank: an empty one would leave the project listed under a
 * name nobody chose, which is the thing renaming is for.
 */
export function RenameProjectDialog({
  open,
  name,
  busy = false,
  error,
  onCancel,
  onSave,
}: {
  open: boolean;
  /** The name it goes by now, to start from. */
  name: string;
  busy?: boolean;
  error?: string | null;
  onCancel: () => void;
  onSave: (name: string) => void;
}) {
  const [value, setValue] = useState(name);
  // Save stays pressable with the box empty; pressing it then says what's
  // missing here, under the box (docs/design-system.md, Disabled controls).
  const [blankTried, setBlankTried] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Each opening starts from the current name, with it selected so typing
  // replaces it. Selected a frame later: the name is only in the field once
  // this render lands, and the Dialog's own mount-time focus must go first.
  useEffect(() => {
    if (!open) return;
    setValue(name);
    setBlankTried(false);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => window.cancelAnimationFrame(frame);
    // Only on opening: a name changing underneath an open dialog (an autosave
    // landing) must not wipe what is being typed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const trimmed = value.trim();
  const unchanged = trimmed === name.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!trimmed) {
      setBlankTried(true);
      inputRef.current?.focus();
      return;
    }
    if (unchanged) {
      onCancel();
      return;
    }
    onSave(trimmed);
  }

  return (
    <Dialog
      open={open}
      onClose={onCancel}
      closeDisabled={busy}
      labelledBy="rename-project-title"
      className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center dialog-scrim p-cp-4"
      panelClassName="relative w-full max-w-md rounded-2xl border border-line bg-card p-cp-6 shadow-cp-lg"
      portal
    >
      <IconButton className="absolute right-3 top-3" aria-label="Close" disabled={busy} onClick={onCancel}>
        <XIcon size={ICON_SIZE.md} />
      </IconButton>
      <form onSubmit={submit} noValidate>
        <h2 id="rename-project-title" className="pr-10 text-cp-dialog-title font-bold tracking-tight">
          Rename project
        </h2>
        <label className="field-label mt-cp-4 block" htmlFor="rename-project-name">
          Name
        </label>
        <input
          ref={inputRef}
          id="rename-project-name"
          className="field mt-cp-2 w-full"
          value={value}
          maxLength={PROJECT_NAME_MAX}
          autoComplete="off"
          enterKeyHint="done"
          disabled={busy}
          aria-invalid={(blankTried && !trimmed) || undefined}
          aria-describedby={blankTried && !trimmed ? "rename-project-error" : undefined}
          onChange={(event) => setValue(event.target.value)}
        />
        {blankTried && !trimmed ? (
          <p id="rename-project-error" className="field-error mt-cp-2" role="alert" data-error="blank">
            Give your project a name.
          </p>
        ) : error ? (
          <p className="field-error mt-cp-2" role="alert">
            {error}
          </p>
        ) : null}
        <div className="mt-cp-6 flex flex-wrap justify-end gap-cp-3">
          <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy && <SpinnerIcon size={ICON_SIZE.md} />}
            Save
          </button>
        </div>
      </form>
    </Dialog>
  );
}
