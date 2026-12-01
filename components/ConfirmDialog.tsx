"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Dialog } from "@/components/Dialog";
import { IconButton } from "@/components/Controls";
import { ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";

/**
 * The one dialog for "are you sure?".
 *
 * There were two. The print workspace had its own — same question, same two
 * buttons, built on the `.print-success-dialog` panel — and the two drifted
 * exactly as far as you would expect: one centred its text and its buttons,
 * the other left-aligned the text and put the buttons on the right. Aligning
 * them by hand is what this replaces, because hand-alignment is how they came
 * apart the first time.
 *
 * Two things the print one needed that this now carries: extra content between
 * the question and the buttons (`children` — its "also delete the recipes in
 * this chapter" checkbox), and the option to focus the confirm button rather
 * than the X, so Enter commits.
 */
export function ConfirmDialog({
  open,
  title,
  description,
  children,
  autoFocusConfirm = false,
  confirmLabel,
  busy = false,
  tone = "danger",
  confirmIcon,
  cancelLabel = "Cancel",
  onCancel,
  onClose,
  onConfirm,
}: {
  open: boolean;
  title: string;
  description: ReactNode;
  /** Extra content between the description and the buttons. */
  children?: ReactNode;
  /** Focus the confirm button on open instead of the X, so Enter commits.
      Off by default: on a destructive dialog that is a deliberate choice, not
      something every caller should get for free. */
  autoFocusConfirm?: boolean;
  confirmLabel: string;
  busy?: boolean;
  tone?: "danger" | "primary";
  confirmIcon?: ReactNode;
  /** The left button's words. "Cancel" unless it does something else, such
      as the gift-credit dialog's "Pay instead". */
  cancelLabel?: string;
  onCancel: () => void;
  /** The X and Escape. The same as Cancel unless Cancel is an action of its
      own; then closing is the way to do nothing. */
  onClose?: () => void;
  onConfirm: () => void;
}) {
  const confirmRef = useRef<HTMLButtonElement>(null);
  // After the Dialog's own mount-time focus, which takes the first focusable
  // element (the X). A caller effect ordered after that one wins.
  useEffect(() => {
    if (open && autoFocusConfirm) confirmRef.current?.focus();
  }, [open, autoFocusConfirm]);

  return (
    <Dialog
      open={open}
      onClose={onClose ?? onCancel}
      closeDisabled={busy}
      labelledBy="confirm-dialog-title"
      className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center dialog-scrim p-cp-4"
      panelClassName="relative w-full max-w-md rounded-2xl border border-line bg-card p-cp-6 shadow-cp-lg"
      portal
    >
      <IconButton
        className="absolute right-3 top-3"
        aria-label="Close"
        disabled={busy}
        onClick={onClose ?? onCancel}
      >
        <XIcon size={ICON_SIZE.md} />
      </IconButton>
      {/* The heading names what's being deleted, and a name can be a link with
          no spaces to wrap at. It breaks anywhere and stops at two lines with
          an ellipsis; the whole name is its tooltip. */}
      <h2
        id="confirm-dialog-title"
        className="confirm-dialog__title pr-10 text-cp-dialog-title font-bold tracking-tight"
        title={title}
      >
        {title}
      </h2>
      <div className="confirm-dialog__message mt-cp-3 text-cp-body leading-relaxed text-ink-soft">{description}</div>
      {children}
      <div className="mt-cp-6 flex flex-wrap justify-end gap-cp-3">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          ref={confirmRef}
          type="button"
          className={`btn ${tone === "danger" ? "btn-danger" : "btn-primary"}`}
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? <SpinnerIcon size={ICON_SIZE.md} /> : confirmIcon}
          {confirmLabel}
        </button>
      </div>
    </Dialog>
  );
}
