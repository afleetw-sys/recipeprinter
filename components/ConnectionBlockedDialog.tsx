"use client";

import { Dialog } from "@/components/Dialog";
import { ICON_SIZE, XIcon } from "@/components/icons";

/** See ConnectionBlockedNotice. */
export function ConnectionBlockedDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog
      onClose={onClose}
      labelledBy="connection-blocked-title"
      portal
      className="no-print sheet-scrim"
      panelClassName="sheet sheet--sm"
    >
      <button type="button" className="icon-close-btn absolute right-3 top-3" aria-label="Close" onClick={onClose}>
        <XIcon size={ICON_SIZE.md} />
      </button>
      <h2 id="connection-blocked-title" className="pr-8 text-cp-dialog-title font-extrabold tracking-tight">
        Your connection is blocking RecipePrinter
      </h2>
      <p className="text-cp-body text-ink-soft">
        Our pages load, but importing, signing in and saving can&apos;t get through on this network. A VPN,
        firewall or content blocker usually causes this.
      </p>
      <p className="text-cp-body text-ink-soft">Turn it off or switch to another network, then reload the page.</p>
      <button type="button" className="btn btn-primary w-full" onClick={() => window.location.reload()}>
        Reload
      </button>
    </Dialog>
  );
}
