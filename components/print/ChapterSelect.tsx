"use client";

import { useState } from "react";
import { ChevronDownIcon, ICON_SIZE } from "@/components/icons";
import { MoveToSectionMenu, type MoveToSectionOption } from "@/components/print/MoveToSectionMenu";

/**
 * A chapter, as a dropdown that opens the book's one Move menu
 * (`MoveToSectionMenu`): the same list the toolbar's Move button and the
 * rail's right-click open, "Add chapter" included.
 *
 * Every place that asks "which chapter?" uses this, so the choice looks and
 * behaves the same wherever it is made. The Add dialog's "Add recipes to"
 * used to be a generic select with no way to make a chapter, while a recipe's
 * own Chapter field could; one menu now serves both.
 */
export function ChapterSelect({
  label,
  heading,
  value,
  options,
  onSelect,
  onNewChapter,
  placeholder = "Choose a chapter",
  variant = "field",
}: {
  /** The trigger's accessible name, e.g. "Chapter" or "Adding to". */
  label: string;
  /** The menu's heading, naming what is being placed: `Move “Guacamole” to`. */
  heading: string;
  /** The chapter chosen now, or null before one is. */
  value: string | null;
  /** Every chapter, the current one included; the menu leaves it out. */
  options: MoveToSectionOption[];
  onSelect: (sectionId: string) => void;
  /** Omit to hide "Add chapter". */
  onNewChapter?: () => void;
  placeholder?: string;
  /** `field`: a full-width settings field. `inline`: a compact dropdown that
      sits in a line of text, like the Add dialog's title. */
  variant?: "field" | "inline";
}) {
  const [menuAt, setMenuAt] = useState<{ x: number; y: number } | null>(null);
  const current = options.find((option) => option.id === value);
  const currentTitle = current ? current.title?.trim() || "Untitled chapter" : placeholder;

  return (
    <>
      <button
        type="button"
        className={
          variant === "inline" ? "menu-select__trigger" : "field field--compact recipe-page-chapter"
        }
        aria-label={`${label}: ${currentTitle}`}
        aria-haspopup="menu"
        aria-expanded={Boolean(menuAt)}
        onClick={(event) => {
          if (menuAt) {
            setMenuAt(null);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setMenuAt({ x: rect.left, y: rect.bottom + 6 });
        }}
      >
        <span>{currentTitle}</span>
        <ChevronDownIcon size={ICON_SIZE.sm} />
      </button>
      {menuAt && (
        <MoveToSectionMenu
          anchor={menuAt}
          heading={heading}
          sections={options.filter((option) => option.id !== value)}
          onMove={onSelect}
          onNewSection={onNewChapter}
          onClose={() => setMenuAt(null)}
        />
      )}
    </>
  );
}
