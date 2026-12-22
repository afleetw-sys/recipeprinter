"use client";

/**
 * The phone's bottom bar (the `mobile` feature, docs/print-architecture.md):
 * its tools, and Print under them.
 * Moved out of the print page's JSX unchanged (A-3); reads the stores it needs (app/print/state/stores.tsx) and runs no effects.
 */
import { ProBadge } from "@/components/ProBadge";
import type { JSX } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { PAGE_SETTINGS_TAB_ENABLED } from "@/app/print/features/config";
import { PrintDownloadMenu } from "@/components/print/PrintDownloadMenu";
import { useCopyRecipeText } from "@/app/print/features/print-button";
import type { Recipe } from "@/types/recipe";
import { phoneAddTileLabel } from "@/lib/bookCapAdd";
import { PagesIcon, SettingsIcon, CrownIcon, ICON_SIZE, ImageIcon, PlusIcon, PrintIcon, DownloadIcon, SizeIcon, SpinnerIcon, TemplateIcon } from "@/components/icons";
import { NavItem } from "@/lib/usePrintSheets";
import { MobileBookSheet } from "@/components/print/MobileStructureSheet";
import { Dispatch, SetStateAction } from "react";
import { PrintPrimaryAction } from "@/lib/printPrimaryAction";
import { ExportOutput } from "@/types/export";
import { usePrintOutputStore, useProjectMetaStore } from "@/app/print/state/stores";

export interface MobileToolbarProps {
  mobileBarRef: (bar: HTMLDivElement | null) => void;
  openAddRecipeBelow: (navItem?: NavItem | null) => void;
  multiRecipeAddLocked: boolean;
  cookbookMode: boolean;
  recipeCount: number;
  bookCapReached: boolean;
  hasGiftCredit: boolean;
  pagesPanelOpen: boolean;
  togglePagesPanel: () => void;
  activeNavItem: NavItem | null;
  bookSheet: MobileBookSheet;
  setSizeMenuOpen: Dispatch<SetStateAction<boolean>>;
  setBookSheet: Dispatch<SetStateAction<MobileBookSheet>>;
  sizeMenuOpen: boolean;
  mobileDrawer: "template" | null;
  setMobileDrawer: Dispatch<SetStateAction<"template" | null>>;
  cardPhotosSheet: boolean;
  printPrimary: PrintPrimaryAction;
  renderDownloadPrimary: (output: ExportOutput, className: string) => JSX.Element;
  printEmphasis: "btn-secondary" | "btn-primary";
  pressPrint: (event: ReactPointerEvent) => void;
  handleMobilePrint: () => void;
  /** A purchase is in flight. An empty deck no longer disables Print: the
      press opens Add recipe (docs/design-system.md, Disabled controls). */
  printBusy: boolean;
  printSpinner: boolean;
  cookbookLocked: boolean;
  /** Download sells Studio (usePrintActions `downloadSellsStudio`): the
      button says Download with a Studio tag, not "Buy & download". */
  downloadSellsStudio?: boolean;
  /** A book started before Studio: Download offers it once or Studio,
      so the button just says Download (lib/access/plans downloadOffer). */
  bookOrStudio?: boolean;
  handleDownloadCards: (output: ExportOutput) => Promise<void>;
  /** The recipe that's open, for "Copy recipe text"; absent on a page that isn't one. */
  openRecipe?: Recipe;
}

export function MobileToolbar({ mobileBarRef, openAddRecipeBelow, multiRecipeAddLocked, cookbookMode, recipeCount, bookCapReached, hasGiftCredit, pagesPanelOpen, togglePagesPanel, activeNavItem, bookSheet, setSizeMenuOpen, setBookSheet, sizeMenuOpen, mobileDrawer, setMobileDrawer, cardPhotosSheet, printPrimary, renderDownloadPrimary, printEmphasis, pressPrint, handleMobilePrint, printBusy, printSpinner, cookbookLocked, downloadSellsStudio = false, bookOrStudio = false, handleDownloadCards, openRecipe }: MobileToolbarProps) {
  const copyRecipeText = useCopyRecipeText(openRecipe);
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { cardDownloadBusy } = usePrintOutputStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  return (
    <div ref={mobileBarRef} className="recipe-mobile-actions no-print">
      {/* No tip line above the tools (Amelia, 2026-11-10): the bar is the
          tools and Print. "Pinch the page to zoom in" and its siblings
          used to sit here. */}
      <div className="recipe-mobile-toolbar">
        <button
          type="button"
          // In a cookbook, adding recipes is the main thing to do, so the tile
          // is the primary fill rather than grey (Amelia, 2026-12-16).
          className={`recipe-mobile-toolbar__btn${cookbookMode ? " recipe-mobile-toolbar__btn--primary" : ""}`}
          // Straight to adding a recipe, in a cookbook too (Amelia,
          // 2026-11-29). A chapter or a blank page is added from Pages.
          onClick={() => openAddRecipeBelow()}
        >
          {/* The crown REPLACES the plus rather than sitting in a corner
              over it — a corner badge needs room to hang off, which
              a 92px-wide scrolling tile row doesn't reliably have (see
              the clipping this fixed vs. reintroduced). Swapping the
              glyph itself says the same thing — this action needs Pro —
              without needing any of that room. */}
          <span className="recipe-mobile-toolbar__btn-icon">
            {multiRecipeAddLocked ? (
              <CrownIcon size={ICON_SIZE.lg} className="text-[var(--cp-premium-bright)]" />
            ) : (
              <PlusIcon size={ICON_SIZE.lg} />
            )}
          </span>
          {/* "Add recipe" for a blank project, "Add more" once there is
              one — the desktop rail's same rule, read off the same count
              (an import still parsing counts), so the two never disagree.
              A full free preview says "Buy & add", as the rail does: this
              tile goes to the same checkout. */}
          {phoneAddTileLabel({ cookbookMode, recipeCount, bookCapReached, gift: hasGiftCredit })}
        </button>
        {/* Pages: the same overview the page count's caret opens, a strip of
            every page under the top bar (MobilePagesPanel), with Organize
            in it. One toggle, two ways to reach it. */}
        {cookbookMode && (
          <button
            type="button"
            className={`recipe-mobile-toolbar__btn ${pagesPanelOpen ? "is-active" : ""}`}
            aria-expanded={pagesPanelOpen}
            onClick={togglePagesPanel}
          >
            <span className="recipe-mobile-toolbar__btn-icon">
              <PagesIcon size={ICON_SIZE.lg} />
            </span>
            Pages
          </button>
        )}
        {/* The page in front of the cook, as the desktop panel's Page tab
            has it: a phone has no panel, so without this a page's look
            and words could only be reached from its toolbar. Hidden with
            that tab, so a phone and a desktop offer the same settings. */}
        {PAGE_SETTINGS_TAB_ENABLED && cookbookMode && activeNavItem && (
          <button
            type="button"
            className={`recipe-mobile-toolbar__btn ${bookSheet === "page" ? "is-active" : ""}`}
            aria-pressed={bookSheet === "page"}
            aria-haspopup="dialog"
            onClick={() => {
              setSizeMenuOpen(false);
              setBookSheet((open) => (open === "page" ? null : "page"));
            }}
          >
            <span className="recipe-mobile-toolbar__btn-icon">
              <SettingsIcon size={ICON_SIZE.lg} />
            </span>
            This page
          </button>
        )}
        {/* Size is a recipe-card concept only — hidden in cookbook mode,
            where every page is a bound letter page. */}
        {!projectMeta.meta.cookbookMode && (
          <button
            type="button"
            className={`recipe-mobile-toolbar__btn ${sizeMenuOpen ? "is-active" : ""}`}
            aria-haspopup="dialog"
            aria-expanded={sizeMenuOpen}
            onClick={() => setSizeMenuOpen((open) => !open)}
          >
            <span className="recipe-mobile-toolbar__btn-icon">
              <SizeIcon size={ICON_SIZE.lg} />
            </span>
            Size
          </button>
        )}
        <button
          type="button"
          className={`recipe-mobile-toolbar__btn ${mobileDrawer === "template" ? "is-active" : ""}`}
          aria-pressed={mobileDrawer === "template"}
          onClick={() => {
            setSizeMenuOpen(false);
            setMobileDrawer((drawer) => (drawer === "template" ? null : "template"));
          }}
        >
          <span className="recipe-mobile-toolbar__btn-icon">
            <TemplateIcon size={ICON_SIZE.lg} />
          </span>
          Themes
        </button>
        {/* What every recipe in the book carries: its link and its photo
            layout, one sheet, as the desktop panel's "Every recipe" group
            holds them. Cookbook mode only; recipe cards keep their own
            Show Photo and Links toggles below. */}
        {/* One button for what applies to every recipe, in cards as in a
            cookbook. Cards had two loose tiles here, Show Photo and Links,
            which read as acting on the page in view and crowded the bar;
            they now sit in this sheet, as they sit under "Every recipe" in
            the desktop panel. With exactly one recipe possible there is no
            "every" (`singleRecipeOnly`): that page's own toolbar covers it. */}
        {/* Recipe cards have no "Every recipe" (Amelia, 2026-11-04): a link
            a card doesn't want is deleted on the page, and the one choice
            left for every card is its Photos, so the button says that. */}
        {(cookbookMode || cardPhotosSheet) && (
          <button
            type="button"
            className={`recipe-mobile-toolbar__btn ${bookSheet === "recipes" ? "is-active" : ""}`}
            aria-pressed={bookSheet === "recipes"}
            aria-haspopup="dialog"
            onClick={() => {
              setSizeMenuOpen(false);
              setBookSheet((open) => (open === "recipes" ? null : "recipes"));
            }}
          >
            <span className="recipe-mobile-toolbar__btn-icon">
              <ImageIcon size={ICON_SIZE.lg} />
            </span>
            Photos
          </button>
        )}
      </div>
      {/* Print sits DOWN here, under the tools, not up in the top bar.
          It is the thing this page is for and the last thing you do, and
          on a phone the bottom of the screen is where your thumb already
          is. Save stays at the top: it is housekeeping, not the finish. */}
      <div className="recipe-print-split recipe-print-split--wide">
      {printPrimary !== "print" ? (
        renderDownloadPrimary(printPrimary, "btn btn-primary recipe-mobile-actions__print")
      ) : (
      <button
        type="button"
        /* The SAME button the desktop header uses, widened — not a
           hand-rolled one that happens to look similar. The custom class
           only carries the full-width shape now; every colour, radius and
           weight comes from the same `.btn` emphasis class
           (`printEmphasis`), so the two can never drift. */
        className={`btn ${printEmphasis} recipe-mobile-actions__print`}
        onPointerDown={pressPrint}
        onClick={handleMobilePrint}
        disabled={printBusy}
      >
        {printSpinner ? (
          <SpinnerIcon size={ICON_SIZE.md} />
        ) : cookbookMode ? (
          <DownloadIcon size={ICON_SIZE.md} />
        ) : (
          <PrintIcon size={ICON_SIZE.md} />
        )}
        {cookbookLocked && downloadSellsStudio ? (
          <>
            Download <ProBadge variant="inline" plan="studio" tooltip="Downloading a cookbook is part of Studio" />
          </>
        ) : cookbookLocked && !bookOrStudio ? (hasGiftCredit ? "Unlock & download" : "Buy & download") : cookbookMode ? "Download" : "Print"}
      </button>
      )}
      {!cookbookMode && (
        <PrintDownloadMenu
          primary={printPrimary}
          disabled={printBusy || cardDownloadBusy}
          onPrint={handleMobilePrint}
          onDownload={(output) => void handleDownloadCards(output)}
          onCopyText={copyRecipeText}
        />
      )}
      </div>
    </div>
  );
}
