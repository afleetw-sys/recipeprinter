"use client";

import { useEffect, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { IconButton } from "@/components/Controls";
import { CheckIcon, ICON_SIZE, XIcon } from "@/components/icons";
import { ProBadge } from "@/components/ProBadge";
import { useStudioAccess } from "@/components/print/StudioFieldGate";
import { COOKBOOK_DEMO } from "@/lib/cookbookDemo";

const DESIGNER_PARTS = [
  "Custom covers",
  "Chapters and table of contents",
  "Custom pages and layouts",
  "Print-ready PDF downloads",
  "Unlimited recipe imports",
];

/**
 * What Studio adds to a book (Amelia, 2026-12-11): a book without Studio
 * shows every page the designer makes, cover to back cover, in its theme,
 * and this is the one place that says what designing them takes, as the
 * next step rather than a list of locked parts. It sits at the top of the
 * Cookbook settings panel on a computer and the Pages panel on a phone,
 * neither of which grows with the recipes, so a long book never pushes it
 * out of reach. Shown only to a customer without the designer.
 *
 * "See an example" plays the designer's demo (lib/cookbookDemo.ts), the
 * homepage's own video, in a small dialog: the finished book, with nothing
 * here to click that isn't real.
 */
export function BookDesignerIntro({ className = "" }: { className?: string }) {
  const { has, getStudio } = useStudioAccess();
  const [example, setExample] = useState(false);
  if (has("cover")) return null;
  return (
    <section className={`book-designer ${className}`} aria-labelledby="book-designer-title">
      <h2 id="book-designer-title" className="book-designer__title">
        Design your cookbook
      </h2>
      <p className="book-designer__lede">Turn your recipe collection into a finished cookbook with Studio.</p>
      <ul className="book-designer__parts">
        {DESIGNER_PARTS.map((part) => (
          <li key={part}>
            <CheckIcon size={ICON_SIZE.sm} />
            {part}
          </li>
        ))}
      </ul>
      <div className="book-designer__actions">
        <button type="button" className="btn btn-primary btn-compact book-designer__unlock" onClick={getStudio}>
          Unlock designer
          <ProBadge variant="inline" plan="studio" />
        </button>
        <button type="button" className="book-designer__example" onClick={() => setExample(true)}>
          See an example
        </button>
      </div>
      {example && (
        <BookDesignerExample
          onClose={() => setExample(false)}
          onUnlock={() => {
            setExample(false);
            getStudio();
          }}
        />
      )}
    </section>
  );
}

let showExample: (() => void) | null = null;

/** Plays the example cookbook from anywhere on /print: the import limit's
    way on for a customer with no recipes to reuse (Amelia, 2026-12-11). */
export function openCookbookExample(): void {
  showExample?.();
}

/** Mounted once on /print (DeckPane), so `openCookbookExample` has a dialog
    to open whatever panel is showing. */
export function CookbookExampleHost() {
  const { getStudio } = useStudioAccess();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const show = () => setOpen(true);
    showExample = show;
    return () => {
      if (showExample === show) showExample = null;
    };
  }, []);
  if (!open) return null;
  return (
    <BookDesignerExample
      onClose={() => setOpen(false)}
      onUnlock={() => {
        setOpen(false);
        getStudio();
      }}
    />
  );
}

function BookDesignerExample({ onClose, onUnlock }: { onClose: () => void; onUnlock: () => void }) {
  return (
    <Dialog
      onClose={onClose}
      labelledBy="book-designer-example-title"
      dismissOnBackdropClick
      className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center dialog-scrim p-cp-4"
      panelClassName="relative w-full max-w-3xl rounded-2xl border border-line bg-card p-cp-6 shadow-cp-lg"
      portal
    >
      <IconButton className="absolute right-3 top-3" aria-label="Close" onClick={onClose}>
        <XIcon size={ICON_SIZE.md} />
      </IconButton>
      <h2 id="book-designer-example-title" className="pr-10 text-cp-dialog-title font-bold tracking-tight">
        An example cookbook
      </h2>
      <p className="mt-cp-2 text-cp-body leading-relaxed text-ink-soft">
        A recipe goes in, then a cover, chapters and a theme, and out comes a finished book.
      </p>
      <video
        className="mt-cp-4 block w-full rounded-xl border border-line"
        src={COOKBOOK_DEMO.src}
        poster={COOKBOOK_DEMO.poster}
        width={COOKBOOK_DEMO.width}
        height={COOKBOOK_DEMO.height}
        controls
        muted
        playsInline
        autoPlay
        preload="metadata"
      />
      <div className="mt-cp-5 flex justify-end">
        <button type="button" className="btn btn-primary book-designer__unlock" onClick={onUnlock}>
          Unlock designer
          <ProBadge variant="inline" plan="studio" />
        </button>
      </div>
    </Dialog>
  );
}
