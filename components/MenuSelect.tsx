"use client";

import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import { CheckIcon, ChevronDownIcon, ICON_SIZE } from "@/components/icons";

/**
 * A pick-one dropdown drawn on the app's own popover surface.
 *
 * `Select` is the browser's control: our field box around a list the operating
 * system draws, which looks nothing like the menus the rest of the workspace
 * opens (sort, zoom, move to chapter). This is the same `cp-menu` those use,
 * behind a trigger that shows the current choice, closing the way they close.
 *
 * The list is an `AnchoredMenu`, so it is not confined to whatever holds the
 * trigger: it can hang past the edge of a dialog or a scrolling panel.
 */
export function MenuSelect<T extends string>({
  label,
  placeholder,
  value,
  options,
  onChange,
  clearLabel,
  disabled = false,
  labelHidden = false,
  onHighlight,
}: {
  /** Names the control for people and screen readers, e.g. "Fill in for". */
  label: string;
  /** Shown on the trigger while nothing is chosen. */
  placeholder: string;
  value: T | null;
  /** `badge` sits after an option's label, in the list and on the trigger
      while it is the choice (a Pro crown, say). `style` draws its label in
      the list only (a font's name in that font, say); the trigger stays in
      the app's own type, like every other control. */
  options: Array<{ value: T; label: string; badge?: ReactNode; style?: CSSProperties; short?: string }>;
  onChange: (value: T | null) => void;
  /** Adds a first row that clears the choice. Omit where there is always one. */
  clearLabel?: string;
  disabled?: boolean;
  /** Where a heading above already names the control: the label is still
      there for screen readers, just not drawn beside the trigger. */
  labelHidden?: boolean;
  /** The option under the pointer or the keyboard while the list is open, and
      null once none is: for showing a choice before it's made (a font on the
      page, say). Never a change: only `onChange` is. */
  onHighlight?: (value: T | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const labelId = useId();
  const triggerId = useId();
  const current = options.find((option) => option.value === value);

  // Moving from one row to the next leaves one before entering the other, so
  // letting go waits a moment: an entered row cancels it and the preview goes
  // straight from one option to the next, never back to the choice between.
  const onHighlightRef = useRef(onHighlight);
  onHighlightRef.current = onHighlight;
  const letGoTimer = useRef<number | undefined>(undefined);
  const highlight = (next: T) => {
    window.clearTimeout(letGoTimer.current);
    onHighlightRef.current?.(next);
  };
  const letGo = () => {
    window.clearTimeout(letGoTimer.current);
    letGoTimer.current = window.setTimeout(() => onHighlightRef.current?.(null), 80);
  };
  // Closed by any route (a pick, Escape, a click outside, the panel going
  // away), nothing stays previewed.
  useEffect(() => {
    if (!open) return;
    return () => {
      window.clearTimeout(letGoTimer.current);
      onHighlightRef.current?.(null);
    };
  }, [open]);

  const choose = (next: T | null) => {
    onChange(next);
    setOpen(false);
  };

  return (
    <div className="menu-select">
      <span id={labelId} className={labelHidden ? "sr-only" : "menu-select__label"}>
        {label}
      </span>
      <button
        id={triggerId}
        ref={triggerRef}
        type="button"
        className="menu-select__trigger"
        aria-labelledby={`${labelId} ${triggerId}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((isOpen) => !isOpen)}
      >
        {/* `short` names the choice once the list is closed, where the
            list's fuller label would say too much ("Manrope", not
            "Manrope (default)"). */}
        <span>{current ? current.short ?? current.label : placeholder}</span>
        {current?.badge}
        <ChevronDownIcon size={ICON_SIZE.sm} />
      </button>
      {open && (
        <AnchoredMenu
          anchorRef={triggerRef}
          onClose={() => setOpen(false)}
          label={label}
          align="end"
          className="menu-select__menu"
        >
          {clearLabel && (
            <MenuRow selected={value === null} onSelect={() => choose(null)}>
              {clearLabel}
            </MenuRow>
          )}
          {options.map((option) => (
            <MenuRow
              key={option.value}
              selected={option.value === value}
              onSelect={() => choose(option.value)}
              badge={option.badge}
              labelStyle={option.style}
              onHighlight={onHighlight ? () => highlight(option.value) : undefined}
              onLetGo={onHighlight ? letGo : undefined}
            >
              {option.label}
            </MenuRow>
          ))}
        </AnchoredMenu>
      )}
    </div>
  );
}

export function MenuRow({
  selected,
  onSelect,
  children,
  badge,
  labelStyle,
  onHighlight,
  onLetGo,
}: {
  selected: boolean;
  onSelect: () => void;
  children: string;
  badge?: ReactNode;
  labelStyle?: CSSProperties;
  onHighlight?: () => void;
  onLetGo?: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitemradio"
      aria-checked={selected}
      className={`cp-menu__item${selected ? " is-active" : ""}`}
      onClick={onSelect}
      onMouseEnter={onHighlight}
      onFocus={onHighlight}
      onMouseLeave={onLetGo}
      onBlur={onLetGo}
    >
      {labelStyle ? <span style={labelStyle}>{children}</span> : children}
      {badge}
      {/* On the right, in a slot that is always there, so the labels line up
          whether or not a row is the chosen one. */}
      <span className="menu-select__check">{selected && <CheckIcon size={ICON_SIZE.sm} />}</span>
    </button>
  );
}
