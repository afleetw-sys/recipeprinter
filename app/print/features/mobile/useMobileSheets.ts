/**
 * The phone's sheets and menus (A-3, out of the print page): the book-wide
 * sheet, the pages panel and the chapter long-press menu. State and callbacks
 * only; the effect that answers the photo tip when the sheet closes stays in
 * the page, after the photo controls it reads.
 */
import { useCallback, useState } from "react";
import { type MobileBookSheet } from "@/components/print/MobileStructureSheet";

export function useMobileSheets() {
  // The bottom bar's Pages and Every recipe tiles: book-wide settings, one
  // sheet each, kept apart from the structure list above.
  const [bookSheet, setBookSheet] = useState<MobileBookSheet>(null);
  // The phone's page overview, from the page count in the top bar. Adding a
  // chapter or a blank page lives there; the toolbar's Add adds a recipe.
  const [pagesPanelOpen, setPagesPanelOpen] = useState(false);
  // A chapter's menu from a phone's long press (lib/useLongPress), the menu
  // right-click opens in the desktop rail. Recipes are moved in the Pages
  // view's Organize: tick them, then Move to chapter.
  const [phoneMenu, setPhoneMenu] = useState<{ kind: "chapter"; x: number; y: number; id: string } | null>(null);
  const openChapterPhoneMenu = useCallback(
    (point: { x: number; y: number }, id: string) => setPhoneMenu({ kind: "chapter", ...point, id }),
    [],
  );
  const closePagesPanel = useCallback(() => setPagesPanelOpen(false), []);
  const togglePagesPanel = () => {
    setSizeMenuOpen(false);
    setBookSheet(null);
    setPagesPanelOpen((open) => !open);
  };
  const [sizeMenuOpen, setSizeMenuOpen] = useState(false);

  return { bookSheet, setBookSheet, togglePagesPanel, pagesPanelOpen, closePagesPanel, openChapterPhoneMenu, setSizeMenuOpen, sizeMenuOpen, phoneMenu, setPhoneMenu, setPagesPanelOpen };
}
