"use client";

import { useRef, useState } from "react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { IconButton } from "@/components/Controls";
import { CheckIcon, FilterIcon, ICON_SIZE } from "@/components/icons";

export interface SortFilterSection<T extends string> {
  heading: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}

/**
 * One "Sort and filter" icon button and its menu, the way the organizer's
 * toolbar on /print does it: a row of glyphs rather than form fields. Each
 * section is pick-one; the button shows as active while any section is off
 * its first option, so a narrowed list never passes for the whole one.
 */
export function SortFilterMenu({
  label,
  sections,
}: {
  label: string;
  // Each section keeps its own option type at the call site.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sections: Array<SortFilterSection<any>>;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const changed = sections.some((section) => section.value !== section.options[0]?.value);

  return (
    <div className="sort-filter" ref={anchorRef}>
      <IconButton
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        selected={open || changed}
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        <FilterIcon size={ICON_SIZE.md} />
      </IconButton>
      {open && (
        <AnchoredMenu anchorRef={anchorRef} onClose={() => setOpen(false)} label={label} align="end" className="sort-filter__menu">
          {sections.map((section, index) => (
            <div key={section.heading} className={index > 0 ? "sort-filter__group" : undefined}>
              <p className="cp-menu__heading">{section.heading}</p>
              {section.options.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={section.value === option.value}
                  className={`cp-menu__item ${section.value === option.value ? "is-active" : ""}`}
                  onClick={() => {
                    section.onChange(option.value);
                    setOpen(false);
                  }}
                >
                  <span className="sort-filter__check">
                    {section.value === option.value && <CheckIcon size={ICON_SIZE.sm} />}
                  </span>
                  <span className="sort-filter__label">{option.label}</span>
                </button>
              ))}
            </div>
          ))}
        </AnchoredMenu>
      )}
    </div>
  );
}
