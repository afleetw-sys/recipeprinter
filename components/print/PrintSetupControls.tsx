"use client";

import type { Dispatch, ReactNode, SetStateAction } from "react";
import { CheckboxGroup, SelectTile } from "@/components/Controls";
import { MenuSelect } from "@/components/MenuSelect";
import { DesignRow } from "@/components/print/ThemeCustomizePanel";
import { PrintFormatToggle } from "@/components/print/PrintFormatToggle";
import type { PrintCardSize } from "@/components/RecipeCardPrint";
import { BOOK_PHOTO_OPTIONS, PHOTO_STYLE_OPTIONS, PhotoStylePreview, type PhotoChoice } from "@/components/print/photoStyle";
import { PhotoStyleTip, type PhotoStyleTipState } from "@/components/print/PhotoStyleTip";
import type { Access } from "@/lib/access/plans";
import { StudioCrown } from "@/components/print/StudioFieldGate";

interface PrintSetupControlsProps {
  cookbookMode: boolean;
  cardSize: PrintCardSize;
  setCardSize: Dispatch<SetStateAction<PrintCardSize>>;
  /** The live entitlement state, purely to mark a Pro-only size with the
      shared badge (see `canUse` in lib/access/plans.ts) —
      a size stays fully selectable and previewable either way; only
      Print/Export enforces the gate. */
  /** What the cook may use where they are (lib/access/plans.ts). */
  access: Access;
  anyRecipeHasImage: boolean;
  anyRecipeHasSourceUrl: boolean;
  /** How many recipes still carry the blurb their website came with. Zero
      hides the clear action: there is nothing left for it to take. */
  bookPhotoStyle: PhotoChoice | null;
  applyBookPhotoStyle: (mode: PhotoChoice) => void;
  /** Set when the cook has been choosing the same photo layout recipe by
      recipe; see components/print/PhotoStyleTip.tsx. */
  photoStyleTip?: PhotoStyleTipState | null;
  onDismissPhotoStyleTip?: () => void;
  /** The cookbook's "Use website photos" switch, pre-rendered by the page
      only when the book has website photos to use (WebsitePhotosOption). */
  websitePhotosField?: ReactNode;
  showPhoto: boolean;
  setShowPhoto: Dispatch<SetStateAction<boolean>>;
  showSourceUrl: boolean;
  setShowSourceUrl: Dispatch<SetStateAction<boolean>>;
  /** Whether there's a card-format setting to offer at all — see
      `hasPrintSettingsFields` in app/print/page.tsx. Gates the "Card
      settings" section so it never shows empty (a cookbook, or a recipe
      short enough to need neither cut lines nor a back side). */
  hasPrintSettingsFields: boolean;
  /** Cut lines / two-sided, pre-rendered by the page — see
      `renderPrintSettingsFields`. */
  cardSettingsFields: ReactNode;
  /** Recipe design splits these: "print" is the card Size and Card settings
      (how it prints, kept apart from the design), "photos" is Photos (the
      recipes' layout, under Layout). Absent: both. */
  part?: "print" | "photos";
}

/**
 * The top of the Print-setup / Book-settings panel: card Size (recipe-cards
 * only), the book-wide Photos style (cookbook), the page-owned book-design
 * settings slot, and the plain-cards Include toggles (photo / link). The theme
 * grid and the Print button live alongside this in the panel.
 */
export function PrintSetupControls({
  cookbookMode,
  cardSize,
  setCardSize,
  access,
  anyRecipeHasImage,
  anyRecipeHasSourceUrl,
  bookPhotoStyle,
  applyBookPhotoStyle,
  photoStyleTip,
  onDismissPhotoStyleTip,
  websitePhotosField,
  showPhoto,
  setShowPhoto,
  showSourceUrl,
  setShowSourceUrl,
  hasPrintSettingsFields,
  cardSettingsFields,
  part,
}: PrintSetupControlsProps) {
  const showPrint = part !== "photos";
  const showPhotos = part !== "print";
  return (
    <>
      {/* Print format is a recipe-card concept only. A cookbook is always
          bound letter pages, so this control is hidden in cookbook mode. */}
      {showPrint && !cookbookMode && (
        <div className="recipe-config-section recipe-config-section--size">
          <span className="recipe-config-label">Size</span>
          <PrintFormatToggle
            cardSize={cardSize}
            setCardSize={setCardSize}
            access={access}
          />
          {/* The toggle's own preview is a small illustration, not a scale
              drawing — worth saying so once Card is actually picked, since
              "is this really 4x6 or just a thumbnail of one" is a fair thing
              to wonder before loading cardstock. Cut lines sit in their own
              section right below, not repeated here. */}
        </div>
      )}

      {/* Cut lines and the two-sided toggle, right under Size — this used to
          be a dialog behind a gear icon in the panel header, reachable but
          not really discoverable: nothing on screen said it existed until you
          went looking. Both fields are card-format concerns (cut lines only
          ever apply to the 4x6 card; two-sided only matters once a recipe is
          long enough to spill onto a second page), so they live right where
          that format gets chosen instead of in a separate dialog for a
          different kind of "settings". Gated on `hasPrintSettingsFields`
          rather than `cardSize === "card-6x4"`: a long recipe printed at
          Full Page can still need its back-side toggle, and hiding the
          section only because Card isn't selected would have taken that
          away. */}
      {showPrint && !cookbookMode && hasPrintSettingsFields && (
        <CheckboxGroup
          label="Card settings"
          className="recipe-config-section recipe-config-section--card-settings"
        >
          {cardSettingsFields}
        </CheckboxGroup>
      )}

      {/* The words a book prints on its own, each the cook's to switch off,
          are in Recipe design's Recipe headings & fields, beside the words
          themselves (renderBookHeadings). */}

      {/* The book's optional pages (covers, dedication, contents) are not
          settings: each has its own Delete on the page, and a deleted one is
          put back from the "Add …" button the rail shows in its place. */}

      {/* Shown whether or not anything has a photo yet. This is where the book
          says how photos are laid out, so gating it on `anyRecipeHasImage`
          meant the setting vanished from the panel for a new book and came
          back later on its own — which reads as a control that was removed,
          not one that is waiting. It also has to be settable BEFORE the photos
          arrive, since it is what every photo added afterwards inherits. */}
      {showPhotos && cookbookMode && (
        <div className="recipe-config-section recipe-config-section--photos">
          {/* No book-wide Description switch. Imports no longer bring a
              website's description (see `withoutWebsiteDescription` in
              lib/cookpilot.ts), so every note is one the cook wrote, and
              there is no reason to hide them all at once. A book saved with
              the old switch off keeps that setting (`showDescription`), so
              no blurb it hid comes back. */}
          {/* No "Recipe link" switch (Amelia, 2026-11-03). A recipe that has a
              link shows it, and a cook who doesn't want it deletes it from the
              page. A book saved with the old switch off keeps its links off
              (`showSourceUrl`), and the page toolbar's link button still shows
              or hides one recipe's link. */}
          {/* The same section label as Themes below it. It was plain text while
              an "Every recipe" eyebrow headed this group; with the Book tab
              saying what these apply to, Photos is a section like Themes. */}
          {/* Where each recipe's photo goes, a row with its dropdown
              (Amelia's mockup, 2026-12-21; tiles before). */}
          <div
            data-photo-style-section
            className={`recipe-photo-style-group ${photoStyleTip ? "is-highlighted" : ""}`}
          >
            <DesignRow label="Photo placement">
              <MenuSelect<PhotoChoice>
                label="Photo placement"
                labelHidden
                // Recipes set apart from one another: none is the book's.
                placeholder="Mixed"
                value={bookPhotoStyle}
                options={BOOK_PHOTO_OPTIONS.map((option) => ({
                  value: option.id,
                  label: option.short,
                  badge:
                    option.id === "full" || option.id === "above" ? (
                      <StudioCrown
                        tool="layout"
                        tooltip={option.id === "full" ? "Full-page photos are part of Studio" : "Photos above the recipe are part of Studio"}
                      />
                    ) : undefined,
                }))}
                onChange={(value) => value && applyBookPhotoStyle(value)}
              />
            </DesignRow>
            {photoStyleTip && onDismissPhotoStyleTip && (
              <PhotoStyleTip onDismiss={onDismissPhotoStyleTip} />
            )}
          </div>
          {websitePhotosField}
        </div>
      )}

      {/* Recipe cards: no "Every recipe" group (Amelia, 2026-11-04). A link a
          card doesn't want is deleted on the page; whether the cards show
          their photos is the same Photos choice a cookbook has, None or In
          card. Shown for one card too, and before it has a photo (Amelia,
          2026-12-21): a setting that comes and goes reads as one removed,
          the way a cookbook's Photos did (above). */}
      {showPhotos && !cookbookMode && (
        <DesignRow label="Photo placement">
          <MenuSelect<"none" | "card">
            label="Photo placement"
            labelHidden
            placeholder="Mixed"
            value={bookPhotoStyle === null ? null : bookPhotoStyle === "card" ? "card" : "none"}
            options={[
              { value: "none", label: "None" },
              { value: "card", label: "In card" },
            ]}
            onChange={(value) => value && setShowPhoto(value === "card")}
          />
        </DesignRow>
      )}
    </>
  );
}

/**
 * Recipe cards' Photos: None or In card, as tiles like a cookbook's Photos, so
 * the two read as the same choice. Shared by the desktop panel and the phone's
 * Photos sheet. A card can still be set apart from the rest from its own photo
 * picker.
 */
export function CardPhotosTiles({
  showPhoto,
  setShowPhoto,
  idPrefix = "recipe-card-photos",
}: {
  /** null when the cards differ: no tile is shown as chosen. */
  showPhoto: boolean | null;
  setShowPhoto: (value: boolean) => void;
  idPrefix?: string;
}) {
  const options = PHOTO_STYLE_OPTIONS.filter((option) => option.id !== "full");
  return (
    <div className="recipe-config-section recipe-config-section--photos">
      <div className="recipe-photo-style-group">
        <span className="recipe-config-label" id={`${idPrefix}-label`}>
          Photos
        </span>
        <div className="recipe-photo-style" role="radiogroup" aria-labelledby={`${idPrefix}-label`}>
          {options.map((option) => {
            const selected = showPhoto !== null && (option.id === "card") === showPhoto;
            return (
              <SelectTile key={option.id} selected={selected} className="recipe-photo-style__tile">
                <input
                  type="radio"
                  name={idPrefix}
                  className="sr-only"
                  checked={selected}
                  onChange={() => setShowPhoto(option.id === "card")}
                />
                <PhotoStylePreview id={option.id} />
                <span className="recipe-photo-style__tile-label">
                  {option.id === "card" ? "In card" : option.short}
                </span>
              </SelectTile>
            );
          })}
        </div>
      </div>
    </div>
  );
}
