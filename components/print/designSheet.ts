/**
 * Which of Recipe design's phone sheets is open (the print page owns it).
 * A cookbook's phone opens Basics or Layout; a card's opens Size and Theme
 * as sheets of their own, Basics split in two (Amelia, 2026-12-22).
 */
export type DesignSheet = "basics" | "size" | "theme" | "customize";

/** What a sheet is called in its header and on its button. */
export const DESIGN_SHEET_TITLES: Record<DesignSheet, string> = {
  basics: "Basics",
  size: "Size",
  theme: "Theme",
  customize: "Layout",
};
