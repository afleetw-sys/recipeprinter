"use client";

import { IconButton } from "@/components/Controls";
import { ICON_SIZE, SearchIcon, XIcon } from "@/components/icons";

/**
 * The app's search box: 32px, small type, its own clear button, Escape
 * clears. The organizer's toolbar on /print and the projects page share it,
 * so a list's search looks the same wherever there is one.
 */
export function SearchField({
  value,
  onChange,
  placeholder,
  label,
  className = "",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** For screen readers; the placeholder alone disappears once typed in. */
  label: string;
  className?: string;
}) {
  return (
    <div className={`search-field ${className}`.trim()}>
      <SearchIcon size={ICON_SIZE.sm} />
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
    </div>
  );
}
