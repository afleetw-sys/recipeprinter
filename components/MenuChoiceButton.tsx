"use client";

import { useRef, useState, type ReactNode } from "react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { IconButton } from "@/components/Controls";
import { CheckIcon, ICON_SIZE } from "@/components/icons";

export interface MenuChoiceSection<T extends string> {
  /** Shown over the options when the menu has more than one section. */
  heading?: string;
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}

/**
 * An icon button that opens a pick-one menu on our own popover (`cp-menu`):
 * Sort, Filter. It shows as active while its choice is off the first option,
 * so a narrowed or reordered list never passes for the plain one.
 */
export function MenuChoiceButton({
  label,
  icon,
  sections,
}: {
  label: string;
  icon: ReactNode;
  // Each section keeps its own option type at the call site.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  sections: Array<MenuChoiceSection<any>>;
}) {
  const [open, setOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const changed = sections.some((section) => section.value !== section.options[0]?.value);

  return (
    <div className="menu-choice" ref={anchorRef}>
      <IconButton
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        selected={open || changed}
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        {icon}
      </IconButton>
      {open && (
        <AnchoredMenu anchorRef={anchorRef} onClose={() => setOpen(false)} label={label} align="end" className="menu-choice__menu">
          {sections.map((section, index) => (
            <div key={section.heading ?? index} className={index > 0 ? "menu-choice__group" : undefined}>
              {section.heading && <p className="cp-menu__heading">{section.heading}</p>}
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
                  <span className="menu-choice__check">
                    {section.value === option.value && <CheckIcon size={ICON_SIZE.sm} />}
                  </span>
                  <span className="menu-choice__label">{option.label}</span>
                </button>
              ))}
            </div>
          ))}
        </AnchoredMenu>
      )}
    </div>
  );
}
