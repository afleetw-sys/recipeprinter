"use client";

import { useState } from "react";
import { ArrowRightIcon, CheckIcon, ICON_SIZE, PlayIcon, XIcon } from "@/components/icons";
import { StudioCookbookPrice } from "@/components/StudioCookbookPrice";
import { CookbookDemo } from "@/components/CookbookDemo";
import { Dialog } from "@/components/Dialog";

const COOKBOOK_CHECKS = [
  "Free to preview",
  "Pages designed for you",
  "Print wherever you like",
] as const;

/**
 * The homepage's Cookbook tab: under the centred headline and subhead, the
 * one button that starts a book and "See how it works", which opens the
 * cookbook designer demo (CookbookDemo) in a dialog, then what it costs
 * (Amelia, 2026-12-14). No picture or panel: a two-column hero with the book
 * and an empty-state panel were both tried and not kept.
 *
 * It opens an empty book and the recipes go in from inside it: a book is a
 * cover, chapters and a contents page that recipes go into over time.
 */
export function CookbookIntro({ busy, onStart }: { busy: boolean; onStart: () => void }) {
  const [demoOpen, setDemoOpen] = useState(false);
  return (
    // Pulled up a step so the buttons sit 24px under the subhead rather than
    // the front door's 32px gap, which is spacing for a whole panel.
    // The extra bottom margin is room before the photo cards (Amelia,
    // 2026-12-14); Print recipes gets its own from the holiday banner.
    <div className="-mt-cp-2 mb-cp-7 flex animate-fade-up flex-col items-center gap-cp-5">
      {/* What a cookbook gets you, as checks (Amelia, 2026-12-14). Only what
          a book really does: the preview is free on every plan, the cover and
          contents are laid out automatically, and the PDF prints anywhere.
          A vertical list, left-aligned as one centred block. */}
      <ul className="flex flex-wrap items-center justify-center gap-x-cp-5 gap-y-cp-2" aria-label="What you get">
        {COOKBOOK_CHECKS.map((item) => (
          <li key={item} className="flex items-center gap-cp-2 text-cp-body-lg text-ink">
            <CheckIcon size={ICON_SIZE.sm} className="shrink-0 text-ink-soft" />
            {item}
          </li>
        ))}
      </ul>
      <section aria-label="Start a cookbook" className="flex flex-wrap items-center justify-center gap-cp-2">
        <button
          type="button"
          className="btn btn-primary"
          onClick={onStart}
          disabled={busy}
          aria-busy={busy || undefined}
        >
          Start a cookbook
          <ArrowRightIcon size={ICON_SIZE.md} />
        </button>
        <button type="button" className="btn btn-secondary" onClick={() => setDemoOpen(true)}>
          <PlayIcon size={ICON_SIZE.sm} />
          See how it works
        </button>
        {demoOpen && (
          <Dialog
            onClose={() => setDemoOpen(false)}
            labelledBy="rp-cookbook-demo-title"
            className="sheet-scrim"
            panelClassName="sheet sheet--lg gap-cp-4"
            dismissOnBackdropClick
            portal
          >
            <button
              type="button"
              className="icon-close-btn icon-close-btn--soft absolute right-3 top-3 z-10"
              aria-label="Close"
              onClick={() => setDemoOpen(false)}
            >
              <XIcon size={ICON_SIZE.md} />
            </button>
            <h2 id="rp-cookbook-demo-title" className="pr-10 text-cp-dialog-title font-extrabold tracking-[-0.02em]">
              How a cookbook comes together
            </h2>
            <CookbookDemo autoPlay />
          </Dialog>
        )}
      </section>
      {/* Last, and small: what it costs. */}
      <p className="rp-cookbook-page__price text-center text-cp-small text-ink-soft">
        <StudioCookbookPrice variant="line" />
      </p>
    </div>
  );
}
