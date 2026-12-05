"use client";

import type { ReactNode } from "react";
import { IconButton } from "@/components/Controls";
import { ICON_SIZE, SearchIcon, XIcon } from "@/components/icons";

/**
 * The app's search box: its own clear button, Escape clears. The organizer's toolbar on /print and the projects page share it,
 * so a list's search looks the same wherever there is one.
 */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  size = "default",
  className = "",
  trailing,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** For screen readers; the placeholder alone disappears once typed in. */
  label: string;
  /** "compact" is the 32px of the organizer's toolbar; the default is 40px,
      level with an icon button. */
  size?: "default" | "compact";
  className?: string;
  /** A control that belongs to this search, after the clear button: the
      organizer's search options. */
  trailing?: ReactNode;
}) {
  return (
    <div className={`search-field ${size === "compact" ? "search-field--compact" : ""} ${className}`.trim()}>
      <SearchIcon size={size === "compact" ? ICON_SIZE.sm : ICON_SIZE.md} />
      <input
        type="search"
        className="search-field__input"
        placeholder={placeholder}
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
      />
      {value && (
        <IconButton className="icon-button--bare" aria-label="Clear search" title="Clear search" onClick={() => onChange("")}>
          <XIcon size={ICON_SIZE.sm} />
        </IconButton>
      )}
      {trailing}
    </div>
  );
}
