"use client";

import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { ICON_SIZE, XIcon } from "@/components/icons";
import { STUDIO_ADDON_CARDS } from "@/lib/studioUpgradeCopy";

type Choice = "addon" | "year" | "book";

/**
 * A paying Pro Annual member's Studio dialog (lib/studioAddon.ts): one list of
 * choices, each a row with its price, and one button that does the one picked
 * (Amelia, 2026-12-19). The rows are the upgrade dialog's plan radios
 * (`plan-pick`, components/PlanPicker.tsx), so they look and behave alike.
 *
 * - Add Studio to Pro: the $5 monthly add-on, beside their Pro year.
 * - Switch to Studio Annual: the year changed in the billing portal.
 * - Purchase this cookbook: only when this book can still be bought once
 *   (lib/access/plans "book_or_studio"). Before 2026-12-19 the add-on dialog
 *   replaced the book-or-Studio one for these cooks, and the option vanished.
 */
export function StudioAddonDialog({
  title,
  body,
  prices,
  book,
  busy,
  closeDisabled,
  onClose,
  onAddStudio,
  onSwitchYear,
}: {
  title: string;
  body?: string;
  prices: { addon: string; year: string };
  /** This book, when it can still be bought once; `until` when that ends. */
  book?: { price: string; until?: string; buy: () => void };
  busy: boolean;
  closeDisabled: boolean;
  onClose: () => void;
  onAddStudio: () => void;
  /** Missing when the billing portal can't be opened from here. */
  onSwitchYear?: () => void;
}) {
  const [choice, setChoice] = useState<Choice>("addon");
  const { addon, year, book: bookCopy } = STUDIO_ADDON_CARDS;
  const rows: { key: Choice; name: string; price: string; per?: string; plus?: boolean; body: string; until?: string }[] = [
    { key: "addon", name: addon.name, price: prices.addon, per: "/mo", plus: true, body: addon.body },
    { key: "year", name: year.name, price: prices.year, per: "/yr", body: year.body },
    ...(book ? [{ key: "book" as const, name: bookCopy.name, price: book.price, body: bookCopy.body, until: book.until }] : []),
  ];
  const act: Record<Choice, { label: string; run?: () => void }> = {
    addon: { label: addon.cta, run: onAddStudio },
    year: { label: year.cta, run: onSwitchYear },
    book: { label: bookCopy.cta, run: book?.buy },
  };
  const picked = act[choice];

  return (
    <Dialog
      onClose={onClose}
      closeDisabled={closeDisabled}
      labelledBy="pro-upgrade-title"
      className="sheet-scrim"
      panelClassName="sheet sheet--sm gap-cp-5"
      portal
    >
      <button
        type="button"
        className="icon-close-btn icon-close-btn--soft absolute right-3 top-3 z-10"
        aria-label="Close"
        disabled={closeDisabled}
        onClick={onClose}
      >
        <XIcon size={ICON_SIZE.md} />
      </button>
      <div className="pr-10">
        <h2 id="pro-upgrade-title" className="text-cp-offer-title font-extrabold leading-tight tracking-tight [text-wrap:pretty]">
          {title}
        </h2>
        {body && <p className="mt-cp-2 text-cp-body text-ink-soft">{body}</p>}
      </div>
      <div role="radiogroup" aria-labelledby="pro-upgrade-title" className="plan-pick">
        {rows.map((row) => (
          <div key={row.key} className={`plan-pick__option${row.key === choice ? " is-picked" : ""}`}>
            <button
              type="button"
              role="radio"
              aria-checked={row.key === choice}
              data-studio-addon={row.key === "addon" ? "add" : row.key}
              className="plan-pick__row"
              disabled={busy}
              onClick={() => setChoice(row.key)}
            >
              <span className="plan-pick__what">
                <span className="plan-pick__name">{row.name}</span>
                <span className="plan-pick__tagline">{row.body}</span>
                {row.until && (
                  <span className="plan-pick__tagline" data-book-offer-ends>
                    {bookCopy.until(row.until)}
                  </span>
                )}
              </span>
              <span className="plan-pick__cost">
                <span className="plan-pick__price">
                  {row.plus && "+"}
                  {row.price}
                  {row.per && <span className="plan-pick__per">{row.per}</span>}
                </span>
              </span>
              <span className="plan-pick__radio" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-cp-3">
        <button
          type="button"
          data-studio-addon-continue
          className="btn btn-primary w-full"
          disabled={busy || !picked.run}
          onClick={() => picked.run?.()}
        >
          {picked.label}
        </button>
        {choice === "addon" && <p className="text-center text-cp-label text-ink-soft">{addon.note}</p>}
      </div>
    </Dialog>
  );
}
