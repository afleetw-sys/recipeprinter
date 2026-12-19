"use client";

import { Dialog } from "@/components/Dialog";
import { IconButton } from "@/components/Controls";
import { ICON_SIZE, XIcon } from "@/components/icons";

export type StudioDoneChoice = "keep" | "switch" | "cancel";

/**
 * Monthly Studio's promise kept: after a cookbook's first download, a short
 * note that they can switch to Pro or cancel now, or keep going. Who sees it
 * and when is lib/studioDoneReminder.ts. Switch and Cancel open the billing
 * page, where the change is confirmed, so nothing happens from one tap here.
 * Draft words, for review on staging.
 */
export function StudioDoneReminder({
  open,
  busy,
  addon = false,
  onChoose,
}: {
  open: boolean;
  busy: boolean;
  /** Studio added to Pro Annual (lib/studioAddon.ts): cancelling the add-on
      is the one change, and Pro stays as it is. */
  addon?: boolean;
  onChoose: (choice: StudioDoneChoice) => void;
}) {
  return (
    <Dialog
      open={open}
      onClose={() => onChoose("keep")}
      closeDisabled={busy}
      labelledBy="studio-done-title"
      className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center dialog-scrim p-cp-4"
      panelClassName="relative w-full max-w-md rounded-2xl border border-line bg-card p-cp-6 shadow-cp-lg"
      portal
    >
      <IconButton className="absolute right-3 top-3" aria-label="Close" disabled={busy} onClick={() => onChoose("keep")}>
        <XIcon size={ICON_SIZE.md} />
      </IconButton>
      <h2 id="studio-done-title" className="pr-10 text-cp-dialog-title font-bold tracking-tight">
        Your cookbook&rsquo;s ready
      </h2>
      <p className="mt-cp-3 text-cp-body leading-relaxed text-ink-soft">
        {addon
          ? "Making another one? Keep Studio and carry on. If this was the one, you can cancel the Studio add-on now. Your Pro plan stays as it is."
          : "Making another one? Keep Studio and carry on. If this was the one, you can switch to Pro or cancel your subscription now."}
      </p>
      <p className="mt-cp-3 text-cp-small leading-relaxed text-ink-soft">
        Your books and cards stay saved either way, and the PDF you downloaded is yours to keep. You&rsquo;ll confirm
        any change on your billing page.
      </p>
      <div className="mt-cp-6 flex flex-wrap justify-end gap-cp-3">
        <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onChoose("cancel")}>
          {addon ? "Cancel add-on" : "Cancel subscription"}
        </button>
        {!addon && (
          <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => onChoose("switch")}>
            Switch to Pro
          </button>
        )}
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => onChoose("keep")}>
          Keep Studio
        </button>
      </div>
    </Dialog>
  );
}
