"use client";

/**
 * The print page's top bar (the `header` feature, docs/print-architecture.md).
 * Moved out of the print page's JSX unchanged (A-3); calls no hooks.
 */
import { ProBadge } from "@/components/ProBadge";
import type { JSX } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { ImportsUncountedHere } from "@/components/ImportUsageBadge";
import { PrintDownloadMenu } from "@/components/print/PrintDownloadMenu";
import { useCopyPrimary } from "@/app/print/features/print-button";
import type { Recipe } from "@/types/recipe";
import { CopyIcon, ICON_SIZE, PrintIcon, DownloadIcon, SpinnerIcon } from "@/components/icons";
import { PrintPrimaryAction } from "@/lib/printPrimaryAction";
import { ExportOutput } from "@/types/export";
import { usePrintOutputStore } from "@/app/print/state/stores";

export interface HeaderPaneProps {
  renderProUpgradeButton: (size?: "header" | "compact") => JSX.Element | null;
  cookbookMode: boolean;
  /** The project's name and save cloud, centred in the bar (useHeaderControls). */
  renderProjectCenter: () => JSX.Element;
  historyControls: (size: "header" | "compact") => JSX.Element;
  renderMoreMenu: (size: "header" | "compact", historyFolded?: boolean) => JSX.Element | null;
  printPrimary: PrintPrimaryAction;
  /** Makes an action the split button's main half (usePrintPrimary). */
  choosePrintPrimary: (action: PrintPrimaryAction) => void;
  renderDownloadPrimary: (output: ExportOutput, className: string) => JSX.Element;
  printEmphasis: "btn-secondary" | "btn-primary";
  /** A purchase is in flight. An empty deck no longer disables Print: the
      press opens Add recipe (docs/design-system.md, Disabled controls). */
  printBusy: boolean;
  pressPrint: (event: ReactPointerEvent) => void;
  warmPrint: () => void;
  handlePrint: (options?: { deferred?: boolean; }) => Promise<void>;
  printSpinner: boolean;
  cookbookLocked: boolean;
  /** Imports here don't count toward the free allowance (`ImportsUncountedHere`). */
  importsUncounted: boolean;
  /** Download sells Studio (usePrintActions `downloadSellsStudio`): the
      button says Download with a Studio tag, not "Buy & download". */
  downloadSellsStudio?: boolean;
  /** A book started before Studio: Download offers it once or Studio,
      so the button just says Download (lib/access/plans downloadOffer). */
  bookOrStudio?: boolean;
  hasGiftCredit: boolean;
  handleDownloadCards: (output: ExportOutput) => Promise<void>;
  handleNavigateHome: () => void;
  /** The recipe that's open, for "Copy recipe text"; absent on a page that isn't one. */
  openRecipe?: Recipe;
}

export function HeaderPane({ renderProUpgradeButton, cookbookMode, renderProjectCenter, historyControls, renderMoreMenu, printPrimary, choosePrintPrimary, renderDownloadPrimary, printEmphasis, printBusy, pressPrint, warmPrint, handlePrint, printSpinner, cookbookLocked, importsUncounted, downloadSellsStudio = false, bookOrStudio = false, hasGiftCredit, handleDownloadCards, handleNavigateHome, openRecipe }: HeaderPaneProps) {
  const { primary, copy: copyRecipeText } = useCopyPrimary(printPrimary, openRecipe, choosePrintPrimary);
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { coolPrint, cardDownloadBusy } = usePrintOutputStore();
  return (
    <ImportsUncountedHere.Provider value={importsUncounted}>
      {/* The header sits in its own wrapper so `.recipe-print-page` stays a
          two-row grid (topbar, then the deck's `1fr` row). Keep it to two
          children. A signed-out cook is asked to make an account when they
          press Save, not by a standing bar here. */}
      <div className="recipe-print-topbar">
        <SiteHeader
          sticky
          chrome
          /*
            The wordmark stays, for cookbooks too. A cookbook's own name lives
            on its cover; its recipe count sits beside the project's name in
            the middle. The right says how it stands and what you can DO to it, in
            the order you'd reach for them: how it stands, then the action that
            finishes it.
          */
          lead={renderProUpgradeButton("header")}
          // The project's name and its save cloud, in the middle of the bar
          // (Amelia, 2026-12-19). The cloud moved here from the right.
          center={renderProjectCenter()}
          actions={
              <>
                {historyControls("header")}
                {/* Make a cookbook and Print as recipe cards, when there is
                    one to offer. Saving is the cloud in the middle of the bar. */}
                {renderMoreMenu("header")}
      
                {/* Print is always here, as it is on a phone's bottom bar:
                    the page is for printing, and a button that appears only
                    once a recipe lands makes the header jump. With nothing to
                    print a press opens Add recipe; it is disabled only while a purchase is in flight. */}
      
                {/*
                  One button, not two. Buying and printing are not separate
                  actions here — if the book has not been paid for, printing IS
                  the purchase, and the label has always said so. Splitting them
                  would put a Purchase button beside a Print button that does the
                  same thing when pressed, and leave someone unsure which one had
                  just charged them.
                */}
                <span className="recipe-print-split">
                {primary === "copy" && copyRecipeText ? (
                  <button type="button" className="btn btn-primary btn-header" onClick={copyRecipeText}>
                    <CopyIcon size={ICON_SIZE.md} />
                    Copy recipe text
                  </button>
                ) : primary !== "print" && primary !== "copy" ? (
                  renderDownloadPrimary(primary, "btn btn-primary btn-header")
                ) : (
                <button
                  type="button"
                  className={`btn ${printEmphasis} btn-header`}
                  disabled={printBusy}
                  onPointerDown={pressPrint}
                  onPointerEnter={warmPrint}
                  onFocus={warmPrint}
                  onPointerLeave={coolPrint}
                  onBlur={coolPrint}
                  onClick={() => void handlePrint()}
                >
                  {printSpinner ? (
                    <SpinnerIcon size={ICON_SIZE.md} />
                  ) : cookbookMode ? (
                    <DownloadIcon size={ICON_SIZE.md} />
                  ) : (
                    <PrintIcon size={ICON_SIZE.md} />
                  )}
                  {/* A cookbook's button says Download, not Print: every
                      destination in its dialog ends in a PDF the cook prints
                      themselves; nothing calls print() (Amelia, 2026-11-12).
                      "Buy & download" still says money is involved for a cookbook
                      that hasn't been paid for — a button that charges has to
                      say so before it is pressed, however clearly the price
                      was stated on the way in: someone reopening a book days
                      later has not just read that dialog. RecipePrinter Pro is
                      different on purpose: the label never reveals whether the
                      current setup is Pro-locked. Pressing "Print" either
                      prints or opens the upgrade flow, decided by the same
                      gate this button's onClick already calls — see
                      `purchaseGate` in handlePrint. A locked setup is already
                      marked where the choice was made (the theme, the card
                      size, Add more recipes), not re-announced here.
      
                      The price is deliberately NOT in the label. `cookbookPrice`
                      is a hardcoded fallback, not the customer's price — see
                      `COOKBOOK_PRICE_FALLBACK`, which exists because loading the
                      live one would configure the purchase SDK for anyone who
                      merely opens a cookbook. Printing a number here would quote
                      the wrong currency and the wrong amount to anyone outside
                      the US, and would go stale the moment the product's price
                      changes. Checkout states the authoritative price. */}
                  {cookbookLocked && downloadSellsStudio ? (
          <>
            Download <ProBadge variant="inline" plan="studio" tooltip="Downloading a cookbook is part of Studio" />
          </>
        ) : cookbookLocked && !bookOrStudio ? (hasGiftCredit ? "Unlock & download" : "Buy & download") : cookbookMode ? "Download" : "Print"}
                </button>
                )}
                {/* The other ways out, whichever one the main half is not.
                    Cards only: a cookbook's Print already ends in its own
                    download. */}
                {!cookbookMode && (
                  <PrintDownloadMenu
                    compact
                    primary={primary}
                    disabled={printBusy || cardDownloadBusy}
                    onPrint={() => void handlePrint()}
                    onDownload={(output) => void handleDownloadCards(output)}
                    onCopyText={copyRecipeText}
                  />
                )}
                </span>
              </>
          }
          onNavigateHome={() => handleNavigateHome()}
        />
      </div>
    </ImportsUncountedHere.Provider>
  );
}
