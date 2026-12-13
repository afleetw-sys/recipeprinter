"use client";

import { useRouter } from "next/navigation";
import { navigateAfterOverlayHistory } from "@/lib/useBackDismiss";
import { Dialog } from "@/components/Dialog";
import { CrownIcon, ICON_SIZE, XIcon } from "@/components/icons";

const WELCOME = {
  pro: {
    title: "You're on Pro",
    body: "Every theme, every card size, and printing several recipes at once are yours now.",
  },
  studio: {
    title: "You're on Studio",
    body: "Everything in Pro, plus cookbooks you can design, download and print.",
  },
} as const;

/**
 * "You're on Pro" or "You're on Studio": shown once, right after a purchase,
 * or after redeeming a gift, when it sends them home to start (Amelia,
 * 2026-12-02). It names the plan bought (Amelia, 2026-12-11).
 */
export function ProWelcomeDialog({
  onClose,
  gift = false,
  plan = "pro",
}: {
  onClose: () => void;
  gift?: boolean;
  plan?: "pro" | "studio";
}) {
  const words = WELCOME[plan];
  const router = useRouter();
  return (
    <Dialog
      onClose={onClose}
      labelledBy="pro-welcome-title"
      portal
      className="no-print sheet-scrim"
      panelClassName="sheet sm:max-w-[400px] max-h-none overflow-visible sm:p-cp-5"
    >
      <button type="button" className="icon-close-btn absolute right-3 top-3" aria-label="Close" onClick={onClose}>
        <XIcon size={ICON_SIZE.md} />
      </button>
      <div className="flex items-center gap-2 pr-8">
        <CrownIcon size={ICON_SIZE.md} className="text-[var(--cp-premium-bright)]" />
        <h2 id="pro-welcome-title" className="text-cp-dialog-title font-extrabold tracking-tight">
          {words.title}
        </h2>
      </div>
      <p className="text-cp-body text-ink-soft">
        {words.body}
      </p>
      {gift ? (
        // Home on the far side of the dialog's own history pop, which would
        // otherwise cancel it (see `navigateAfterOverlayHistory`).
        <button
          type="button"
          className="btn btn-primary w-full"
          onClick={() => {
            onClose();
            navigateAfterOverlayHistory(() => router.push("/"));
          }}
        >
          Start adding recipes
        </button>
      ) : (
        <button type="button" className="btn btn-primary w-full" onClick={onClose}>
          Got it
        </button>
      )}
    </Dialog>
  );
}
