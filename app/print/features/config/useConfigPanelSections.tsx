"use client";

/**
 * What the print-setup panel shows besides the book-wide settings (the `config`
 * feature, docs/print-architecture.md; roadmap Initiative 1, A-3): the recipe
 * card print fields (two per sheet, cut lines) and the selected page's own
 * settings (its look, photo, fields and Delete). Moved out of the page unchanged.
 */
import { PrintedExtrasFields } from "@/app/print/features/config/PrintedExtrasFields";
import { chapterSubtitleField } from "@/app/print/features/config/chapterSubtitleField";
import { contentsLineText } from "@/lib/book/contentsHeading";
import type { JSX } from "react";
import { recipeLinkOn } from "@/lib/recipeLink";
import { ImagePicker } from "@/components/ImagePicker";
import { Checkbox } from "@/components/Controls";
import { PROMO_CREDIT_TEXT } from "@/lib/promoCredit";
import { isRecipeEntry } from "@/lib/bookPages";
import { type PhotoChoice } from "@/components/print/photoStyle";
import { PageSettings, type PageField } from "@/components/print/PageSettings";
import { BOOK_PAGE_PHOTO_LAYOUTS, CHAPTER_LOOKS, COVER_LOOKS, RECIPE_LOOKS, removeLabelFor } from "./lookOptions";
import { photoDialogKey } from "@/lib/photoOpenGesture";
import type { RecipeCardEditTarget } from "@/lib/recipeCardLayout";
import { formatRecipeTime } from "@/lib/time";
import { formatOvenTemp } from "@/lib/ovenTemp";
import { composeNote } from "@/lib/recipeNote";
import { NOT_IN_A_CHAPTER_LABEL } from "@/components/print/PageRail";
import { sectionDisplayTitle, sectionHasArtPage, resolveCardPhotoMode, PhotoStyle } from "@/lib/project";
import { coverShowsPhoto, coverWithPhotoLayout } from "@/lib/photoChoices";
import { applyRecipeTargetEdit } from "@/lib/useRecipeInlineEditor";
import { ICON_SIZE, InfoIcon } from "@/components/icons";
import { collagePhotoElement, ownPageAddress } from "@/lib/pageLooks";
import { coverName, coverSidePlacement } from "@/app/print/features/photos";
import { FieldSwitchId, RECIPE_FIELDS, extraPrinted, fieldShown, fieldValue, usesHeadnote } from "@/lib/recipeFields";
import type { CoverConfig, SlotPhotoMode, BookPageContent, Section, QueueItem } from "@/types/recipe";
import { NavItem } from "@/lib/usePrintSheets";
import { PhotoCrop } from "@/components/PhotoCropEditor";
import { useBookSettingsStore, usePrintJobStore, useProjectMetaStore, useQueueStore } from "@/app/print/state/stores";
import { BookWordFields, RecipeDesignScope } from "@/components/print/RecipeDesignScope";
import {
  FOLLOW_BOOK_LAYOUT,
  FOLLOW_BOOK_LINK,
  FOLLOW_BOOK_PHOTO,
  hasRecipeOverrides,
  RECIPE_HEADING_KINDS,
  recipeOverrides,
  recipeWithBookHeadings,
} from "@/lib/book/recipeDesign";
import { layoutChoiceOf, ownLayoutChoice, recipeAutoLayoutOutcome } from "@/lib/recipeLayoutChoice";
import type { PageSheet } from "@/lib/usePrintSheets";
import { recipePageAddress } from "@/lib/pageLooks";
import { DEFAULT_PRINTED_WORDS, DEFAULT_RECIPE_HEADINGS, PRINTED_WORD_KINDS, recipeCardWords, storedRecipeHeading, type PrintedWordKind } from "@/lib/recipeHeadings";

export interface ConfigPanelSectionsDeps {
  twoPerSheetOffered: boolean;
  hasRecipeBackSide: boolean;
  activeNavItem: NavItem | null;
  coverSideFromNavItem: (navItem: NavItem) => "front" | "back" | "dedication";
  openPhotoDialog: (key: string) => void;
  requestDeleteNavItem: (navItem: NavItem) => void;
  coverForSide: (side: "front" | "back" | "dedication") => CoverConfig | undefined;
  setCoverForSide: (side: "front" | "back" | "dedication", cover: CoverConfig | undefined) => void;
  renderPageImagePicker: (
    key: string,
    page: string,
    current: string | undefined,
    onPick: (url: string | undefined) => void,
  ) => JSX.Element;
  coverPhotoCandidates: string[];
  elementPhotoCrop: (page: string, element: string, url: string, fallbackAspect: number) => { aspect: number; value: { focusX: number; focusY: number; zoom: number; }; onChange: (next: PhotoCrop) => void; };
  photoDialogSignal: (key: string) => number | undefined;
  clearPhotoDialogSignal: (key: string) => void;
  sections: Section[];
  photoStyle: PhotoStyle;
  bookSectionImages: (section: Section) => string[];
  setArtPhoto: (sectionId: string, mode: SlotPhotoMode, opts?: { photoUrl?: string; gridImages?: string[]; }) => void;
  setArtCaption: (sectionId: string, caption: string | undefined) => void;
  photoModeFor: (recipeId: string) => PhotoStyle;
  photoChoiceFor: (recipeId: string) => PhotoChoice;
  setRecipePhotoChoice: (recipeId: string, choice: PhotoChoice) => void;
  bookImageOf: (item: QueueItem) => string | undefined;
  fieldSwitches: Partial<Record<FieldSwitchId, boolean>> | undefined;
  cookbookMode: boolean;
  moveRecipeToSection: (recipeId: string, sectionId: string) => void;
  moveRecipeToNewSection: (recipeId: string) => void;
}

export function useConfigPanelSections({ twoPerSheetOffered, hasRecipeBackSide, activeNavItem, coverSideFromNavItem, openPhotoDialog, requestDeleteNavItem, coverForSide, setCoverForSide, renderPageImagePicker, coverPhotoCandidates, elementPhotoCrop, photoDialogSignal, clearPhotoDialogSignal, sections, photoStyle, bookSectionImages, setArtPhoto, setArtCaption, photoModeFor, photoChoiceFor, setRecipePhotoChoice, bookImageOf, fieldSwitches, cookbookMode, moveRecipeToSection, moveRecipeToNewSection }: ConfigPanelSectionsDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { twoPerSheet, setTwoPerSheet, setShowCutLines, cardSize, showCutLines, doubleSided, setDoubleSided, showDescription, showSourceUrl, promoCreditOffered, promoCreditSetting, setPromoCreditSetting, themeLook } = useBookSettingsStore();
  const projectMeta = useProjectMetaStore();
  const { items } = usePrintJobStore();
  const queue = useQueueStore();
  // Card-format print settings (behind the "Print settings" trigger). Cookbook
  // book settings are NOT here — they're inline in the panel (see
  // `renderBookSettings`), so a cookbook never opens this at all.
  function renderPrintSettingsFields() {
    return (
      <>
        {twoPerSheetOffered && (
          <Checkbox
              label="Print 2 cards per sheet"
              // One recipe fills both halves with itself (lib/twoUpPages.ts).
              hint={
                items?.filter(isRecipeEntry).length === 1
                  ? "Two of this card on each sheet. Uncheck for 4×6 card stock."
                  : "Uncheck for 4×6 card stock."
              }
              checked={twoPerSheet}
              onChange={(event) => {
                setTwoPerSheet(event.target.checked);
                // A sheet of two gets cut, so it starts with lines to cut
                // along (and the bleed that comes with them, TwoUpPrintPages).
                if (event.target.checked) setShowCutLines(true);
              }}
          />
        )}
        {promoCreditOffered && !projectMeta.meta.cookbookMode && (
          <Checkbox
              label={`"${PROMO_CREDIT_TEXT}"`}
              hint="On the back when the card has a link and a back, otherwise the front. Only your account sees this."
              checked={promoCreditSetting}
              onChange={(event) => setPromoCreditSetting(event.target.checked)}
          />
        )}
        {cardSize === "card-6x4" && (
          <Checkbox
              label="Cut lines"
              hint="Only shows when printed."
              checked={showCutLines}
              onChange={(event) => setShowCutLines(event.target.checked)}
          />
        )}
        {/* Two-sided is a plain-card concept only: a bound cookbook flows
            overflow onto the next page, not the back of a leaf (see
            `continueOnBack`), so the toggle would do nothing there. */}
        {hasRecipeBackSide && !projectMeta.meta.cookbookMode && (
          <Checkbox
              label={
                <span className="recipe-checkbox-label-row">
                  Two-sided
                  {/* Always here, on or off: the instruction is "how to set
                      this up once it's on," which is worth knowing while
                      deciding whether to turn it on at all, not only after.
                      It used to sit below as a permanent banner shown only
                      once the toggle was already on — this hint replaces
                      that, and doesn't wait for the same condition its
                      predecessor did. */}
                  <span className="recipe-hint">
                    <button
                      type="button"
                      className="recipe-hint__trigger"
                      aria-label="How to set up two-sided printing"
                      /* Empty on purpose: every actionable element gets a
                         native hover title for free from ActionTitles
                         (components/ActionTitles.tsx), built off aria-label
                         — which duplicated this button's own bubble right
                         beside it. `title=""` is the escape hatch that
                         component already checks for (an element that
                         already has a `title` attribute is left alone), so
                         this stays the only tooltip. */
                      title=""
                      /* Inside the checkbox's own <label>, so a plain click
                         would toggle the checkbox via the browser's normal
                         label-activates-control behavior — this is a hint,
                         not a second control, so it swallows the click
                         rather than fire that. */
                      onClick={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                      }}
                    >
                      <InfoIcon size={ICON_SIZE.sm} />
                    </button>
                    <span className="recipe-hint__bubble" role="tooltip">
                      {/* The period lives INSIDE the <strong>, not after it
                          — the closing tag is a break opportunity in this
                          narrow a box, and with the period on the outside
                          it would wrap onto its own line by itself. */}
                      Turn on two-sided printing in your printer&apos;s settings, flipped on the{" "}
                      <strong>long edge.</strong>
                    </span>
                  </span>
                </span>
              }
              hint="Longer recipes print on the back."
              checked={doubleSided}
              onChange={(event) => setDoubleSided(event.target.checked)}
          />
        )}
      </>
    );
  }
  /**
   * The panel's Page tab for the page the deck is on. Every kind of page is
   * laid out the same way (see components/print/PageSettings): its name, how
   * it looks as picture tiles, its words as fields, its switches, where it
   * lives, and removing it. Anything the page's toolbar or inline editing can
   * do is here too, through the same setters, so the two can't disagree.
   */
  function renderPageSettings() {
    const page = activeNavItem;
    if (!page) return <PageSettings page={null} name="" />;
    const photoKey = photoDialogKey(page, () => coverSideFromNavItem(page));
    const choosePhoto = photoKey ? () => openPhotoDialog(photoKey) : undefined;
    const remove = { label: removeLabelFor(page), onRemove: () => requestDeleteNavItem(page) };
    const photoButton = (label: string) =>
      choosePhoto ? (
        <button type="button" className="btn btn-secondary btn-compact" onClick={choosePhoto}>
          {label}
        </button>
      ) : null;

    // ── Covers and the dedication ──────────────────────────────────────────
    if (page.kind === "cover") {
      const side = coverSideFromNavItem(page);
      const cover = coverForSide(side);
      if (!cover) return <PageSettings page={page} name={coverName(side)} remove={remove} />;
      const set = (patch: Partial<CoverConfig>) => setCoverForSide(side, { ...cover, ...patch });
      const ownImage = cover.pageType === "image";
      const layout =
        cover.layout ?? (cover.gridImages?.length ? "collage" : cover.imageUrl ? "photo" : "typographic");
      // A collage is "Text on a photo" with more photos in it.
      const look = ownImage ? "own-image" : cover.pageType === "blank" ? null : layout === "typographic" ? "typographic" : "photo";
      const hasPhotos = Boolean(cover.imageUrl || cover.gridImages?.length);
      const imageKey = `page-image:${side}`;
      const fields: PageField[] =
        side === "front"
          ? [
              { id: "title", label: "Title", value: cover.title, onCommit: (v) => set({ title: v }) },
              { id: "subtitle", label: "Subtitle", value: cover.subtitle ?? "", onCommit: (v) => set({ subtitle: v }) },
              { id: "author", label: "Author", value: cover.author ?? "", onCommit: (v) => set({ author: v }) },
              { id: "edition", label: "Edition", value: cover.edition ?? "", onCommit: (v) => set({ edition: v }) },
            ]
          : side === "dedication"
            ? [
                { id: "heading", label: "Heading", value: cover.title, onCommit: (v) => set({ title: v }) },
                { id: "message", label: "Message", value: cover.blurb ?? "", multiline: true, onCommit: (v) => set({ blurb: v }) },
                { id: "signature", label: "Signature", value: cover.author ?? "", onCommit: (v) => set({ author: v }) },
              ]
            : [
                { id: "closing", label: "Closing line", value: cover.blurb ?? "", multiline: true, onCommit: (v) => set({ blurb: v }) },
                { id: "credit", label: "Credit", value: cover.author ?? "", onCommit: (v) => set({ author: v }) },
              ];
      return (
        <PageSettings
          page={page}
          name={coverName(side)}
          look={{
            label: "Look",
            value: look,
            // A front cover whose photo sits under the title isn't text on a photo.
            options:
              coverSidePlacement(side, cover, Boolean(projectMeta.meta.quietTheme)) === "card"
                ? COVER_LOOKS.map((option) =>
                    option.id === "photo" ? { ...option, label: "With a photo", preview: "text-with-photo" } : option,
                  )
                : COVER_LOOKS,
            onChange: (id) => {
              if (id === "own-image") {
                set({ pageType: "image" });
                if (!cover.pageImageUrl) openPhotoDialog(imageKey);
                return;
              }
              // Back to a photo page keeps the collage it had, if it had one.
              const nextLayout = id === "photo" ? (cover.gridImages?.length ? "collage" : "photo") : "typographic";
              set({ pageType: undefined, layout: nextLayout });
              // Nothing to show yet: go straight to choosing it.
              if (id === "photo" && !hasPhotos) openPhotoDialog(`cover:${side}`);
            },
          }}
          lookAction={
            ownImage
              ? renderPageImagePicker(
                  imageKey,
                  side === "front" ? "cover" : side === "back" ? "backCover" : "dedication",
                  cover.pageImageUrl,
                  (url) => set({ pageImageUrl: url }),
                )
              : look === "photo"
                ? photoButton(hasPhotos ? "Change photos" : "Choose photos")
                : null
          }
          // Your own image has no words on it; they are kept for going back.
          fields={ownImage ? undefined : fields.map((field) => ({ ...field, studioTool: "cover" as const }))}
          remove={remove}
        />
      );
    }

    // ── The book's own pages ───────────────────────────────────────────────
    // A themed page like the dedication: blank until the cook puts words or a
    // photo on it, or makes it their own image.
    if (page.kind === "blank") {
      const ownPage = items?.find((item) => item.id === page.recipeId);
      if (!ownPage) return null;
      const content: BookPageContent = ownPage.pageContent ?? {};
      const set = (patch: BookPageContent) =>
        queue.updateBookPage(ownPage.id, { pageContent: { ...content, ...patch } });
      const ownImage = content.pageType === "image";
      const hasPhotos = Boolean(content.imageUrl || content.gridImages?.length);
      const layout =
        content.layout ?? (content.gridImages?.length ? "collage" : content.imageUrl ? "photo" : "typographic");
      const look = ownImage ? "own-image" : layout === "typographic" ? "typographic" : "photo";
      const imageKey = `page-image:${ownPage.id}`;
      const photosKey = `page-photos:${ownPage.id}`;
      return (
        <PageSettings
          page={page}
          name="Page"
          title={content.title?.trim() || undefined}
          look={{
            label: "Look",
            value: look,
            options: COVER_LOOKS,
            onChange: (id) => {
              if (id === "own-image") {
                set({ pageType: "image" });
                if (!content.pageImageUrl) openPhotoDialog(imageKey);
                return;
              }
              set({ pageType: undefined, layout: id === "photo" ? (content.gridImages?.length ? "collage" : "photo") : "typographic" });
              if (id === "photo" && !hasPhotos) openPhotoDialog(photosKey);
            },
          }}
          lookAction={
            ownImage ? (
              renderPageImagePicker(imageKey, ownPageAddress(ownPage.id), content.pageImageUrl, (url) => set({ pageImageUrl: url }))
            ) : look === "photo" ? (
              <>
              <button type="button" className="btn btn-secondary btn-compact" onClick={() => openPhotoDialog(photosKey)}>
                {hasPhotos ? "Change photos" : "Choose photos"}
              </button>
              <ImagePicker
                hideTrigger
                title="Page photo"
                current={content.imageUrl}
                images={coverPhotoCandidates}
                gridImages={(content.gridImages ?? []).filter(Boolean)}
                // A collage picker: photos come and go through `onGridChange`.
                onSelect={() => {}}
                // The same row as every page's: None hides the photos and
                // keeps them (lib/photoChoices).
                layoutChoice={{
                  label: "Photo layout",
                  value: coverShowsPhoto(content) ? "background" : "none",
                  options: BOOK_PAGE_PHOTO_LAYOUTS,
                  onChange: (id) => set(coverWithPhotoLayout(content, id === "none" ? "none" : "shown")),
                }}
                onGridChange={(urls) =>
                  set({
                    gridImages: urls.length ? urls : undefined,
                    imageUrl: undefined,
                    layout: urls.length ? "collage" : "typographic",
                  })
                }
                gridCrop={(url, index) =>
                  elementPhotoCrop(ownPageAddress(ownPage.id), collagePhotoElement("photo", index), url, 1)
                }
                openSignal={photoDialogSignal(photosKey)}
                onOpenSignalConsumed={() => clearPhotoDialogSignal(photosKey)}
              />
              </>
            ) : null
          }
          fields={
            ownImage
              ? undefined
              : [
                  { id: "heading", label: "Heading", value: content.title ?? "", onCommit: (v) => set({ title: v || undefined }) },
                  { id: "message", label: "Message", value: content.blurb ?? "", multiline: true, onCommit: (v) => set({ blurb: v }) },
                  { id: "signature", label: "Signature", value: content.author ?? "", onCommit: (v) => set({ author: v }) },
                ]
          }
          remove={remove}
        />
      );
    }

    // ── Chapter openers ────────────────────────────────────────────────────
    if (page.kind === "divider") {
      const section = sections.find((candidate) => candidate.id === page.recipeId);
      if (!section) return null;
      const mode = resolveCardPhotoMode(section, photoStyle);
      return (
        <PageSettings
          page={page}
          name="Chapter"
          title={sectionDisplayTitle(section) || section.title}
          look={{
            label: "Look",
            // One photo or a collage: both are "With a photo".
            value: mode === "none" ? "none" : "photo",
            options: CHAPTER_LOOKS,
            onChange: (id) => {
              const next: SlotPhotoMode = id === "none" ? "none" : section.cardGridImages?.length ? "grid" : "photo";
              projectMeta.updateSection(section.id, { cardPhotoMode: next });
              if (next !== "none" && !section.cardPhotoUrl && bookSectionImages(section).length === 0) {
                openPhotoDialog(`card:${section.id}`);
              }
            },
          }}
          lookAction={mode === "none" ? null : photoButton("Change photos")}
          fields={[
            {
              id: "title",
              label: "Title",
              value: section.title ?? "",
              onCommit: (v) => projectMeta.updateSection(section.id, { title: v || undefined, titleOverride: undefined }),
              studioTool: "chapters",
            },
            chapterSubtitleField(section, projectMeta.meta.sampleLines, projectMeta.updateSection),
            {
              id: "intro",
              label: "Description",
              value: section.intro ?? "",
              multiline: true,
              onCommit: (v) => projectMeta.setSectionIntro(section.id, v),
            },
          ]}
          toggles={[
            {
              id: "numbered",
              label: "Number this chapter",
              checked: Boolean(section.numberAsChapter),
              onChange: (on) => projectMeta.updateSection(section.id, { numberAsChapter: on || undefined }),
            },
            {
              id: "facing",
              label: "Photo page beside it",
              checked: sectionHasArtPage(section, bookSectionImages(section), photoStyle),
              onChange: (on) => {
                if (on) {
                  projectMeta.setArtPhoto(section.id, "photo", {
                    photoUrl: section.artPhotoUrl ?? bookSectionImages(section)[0],
                  });
                } else {
                  setArtPhoto(section.id, "none");
                  setArtCaption(section.id, undefined);
                }
              },
            },
          ]}
          remove={remove}
        />
      );
    }

    // ── The contents ───────────────────────────────────────────────────────
    if (page.kind === "toc") {
      return (
        <PageSettings
          page={page}
          name="Contents"
          fields={
            page.continued
              ? undefined
              : [
                  { id: "kicker", label: "Label", value: contentsLineText("kicker", projectMeta.meta.tocKicker), onCommit: (v) => projectMeta.setTocKicker(v) },
                  { id: "heading", label: "Heading", value: contentsLineText("title", projectMeta.meta.tocTitle), onCommit: (v) => projectMeta.setTocTitle(v) },
                ]
          }
          note="The list is made from your chapters and recipes, so it updates as you change them."
          remove={remove}
        />
      );
    }

    // ── A chapter's photo page, or a recipe's full-page photo ──────────────
    if (page.kind === "section-photo" || page.kind === "image") {
      const section = page.kind === "section-photo" ? sections.find((candidate) => candidate.id === page.recipeId) : undefined;
      return (
        <PageSettings
          page={page}
          name="Photo page"
          title={page.label}
          look={null}
          fields={
            section
              ? [{ id: "caption", label: "Caption", value: section.artCaption ?? "", onCommit: (v) => setArtCaption(section.id, v || undefined) }]
              : undefined
          }
          note={page.kind === "image" ? "This photo faces its recipe. Removing the page puts the photo back on the recipe." : undefined}
          remove={remove}
        />
      );
    }

    // ── Recipes ────────────────────────────────────────────────────────────
    const recipeItem = items?.find((item) => item.id === page.recipeId && item.recipe);
    const recipe = recipeItem?.recipe;
    if (!recipeItem || !recipe) return <PageSettings page={page} name="Recipe" remove={remove} />;
    const placement = projectMeta.meta.itemPlacements?.[recipeItem.id];
    // Written through the page's own inline edit, so a field typed here is
    // stored exactly as the same field typed on the page would be.
    const edit = (target: RecipeCardEditTarget) => (value: string) =>
      queue.updateRecipe(recipeItem.id, applyRecipeTargetEdit(recipe, target, value, showDescription));
    const photoMode = photoModeFor(recipeItem.id);
    return (
      <PageSettings
        page={page}
        name="Recipe"
        title={recipe.title}
        look={{
          label: "Photo",
          value: photoChoiceFor(recipeItem.id),
          options: RECIPE_LOOKS,
          onChange: (id) => setRecipePhotoChoice(recipeItem.id, id as PhotoChoice),
        }}
        lookAction={photoMode === "none" ? null : photoButton(bookImageOf(recipeItem) ? "Change photo" : "Add photo")}
        fields={[
          { id: "title", label: "Title", value: recipe.title, onCommit: edit({ kind: "title" }) },
          { id: "time", label: "Time", value: formatRecipeTime(recipe.totalTime || recipe.cookTime || recipe.prepTime) ?? "", onCommit: edit({ kind: "cookTime" }) },
          { id: "servings", label: "Servings", value: String(recipe.servings ?? recipe.yield ?? ""), onCommit: edit({ kind: "servings" }) },
          { id: "oven", label: "Oven", value: formatOvenTemp(recipe.ovenTemp), onCommit: edit({ kind: "ovenTemp" }) },
          // Description and notes as one field while the theme prints them as
          // one paragraph; otherwise each its own, with Contributor, Source and
          // Category where the theme shows them (lib/recipeFields.ts).
          ...(usesHeadnote(fieldSwitches, cookbookMode)
            ? [{ id: "note", label: "Note", value: composeNote(recipe.description, recipe.note, showDescription), multiline: true, onCommit: edit({ kind: "description" }) }]
            : (["description", "contributedBy", "contributor", "category", "note"] as const)
                .filter((field) => fieldShown(fieldSwitches, field, cookbookMode))
                .map((field) => ({
                  id: field,
                  label: RECIPE_FIELDS[field].name,
                  value: fieldValue(recipe, field),
                  multiline: field === "description" || field === "note",
                  onCommit: edit({ kind: "field", field }),
                }))),
          { id: "link", label: "Link", value: recipe.sourceUrl ?? "", onCommit: edit({ kind: "sourceUrl" }) },
        ]}
        toggles={[
          {
            id: "link-shown",
            label: "Show the link on the page",
            checked: Boolean(recipe.sourceUrl) && recipeLinkOn(showSourceUrl, true, placement),
            needs: recipe.sourceUrl ? undefined : { fieldId: "link", message: "Add the recipe's link above, then it can show on the page." },
            // Choosing what the book already does drops the override, so the
            // recipe follows the book again (as the toolbar's toggle does).
            onChange: (shown) =>
              projectMeta.setItemPlacement(recipeItem.id, {
                showSourceUrl: shown === showSourceUrl ? undefined : shown,
              }),
          },
        ]}
        chapter={(() => {
          const options = projectMeta.meta.sections.map((section) => ({
            id: section.id,
            title: section.title?.trim() || NOT_IN_A_CHAPTER_LABEL,
          }));
          const currentId =
            projectMeta.meta.sections.find((section) => section.itemIds.includes(recipeItem.id))?.id ?? "";
          return {
            currentId,
            currentTitle: options.find((option) => option.id === currentId)?.title ?? NOT_IN_A_CHAPTER_LABEL,
            options,
            onMove: (sectionId: string) => moveRecipeToSection(recipeItem.id, sectionId),
            onNewChapter: () => moveRecipeToNewSection(recipeItem.id),
          };
        })()}
        remove={remove}
      />
    );
  }

  /**
   * Recipe design's Layout for the selected recipe alone (This recipe), or
   * null when there is no recipe selected or only one recipe, where the
   * book's settings already are its own. Written through the same setters as
   * the page's toolbar and Page settings, so the two can't disagree.
   */
  function renderRecipeDesign(proMarked: boolean, sheets: readonly PageSheet[]) {
    const page = activeNavItem;
    if (page?.kind !== "recipe") return null;
    const recipeItems = items?.filter(isRecipeEntry) ?? [];
    if (recipeItems.length < 2) return null;
    const recipeItem = items?.find((item) => item.id === page.recipeId && item.recipe);
    const recipe = recipeItem?.recipe;
    if (!recipeItem || !recipe) return null;
    const id = recipeItem.id;
    const placement = projectMeta.meta.itemPlacements?.[id];
    const overrides = recipeOverrides(id, recipe, placement, projectMeta.meta.pageLooks);
    const bookHeadings = projectMeta.meta.recipeHeadings;
    const words = recipeCardWords(recipe.language);
    const bookName = cookbookMode ? "the cookbook" : "all cards";
    const resetPhoto = () => projectMeta.setItemPlacement(id, FOLLOW_BOOK_PHOTO);
    const resetLink = () => projectMeta.setItemPlacement(id, FOLLOW_BOOK_LINK);
    const resetLayout = () => projectMeta.setItemPlacement(id, FOLLOW_BOOK_LAYOUT);
    const bookLayout = layoutChoiceOf(themeLook);
    const resetSizes = () => projectMeta.clearPageSizes(recipePageAddress(id));
    const resetHeadings = () => queue.updateRecipe(id, recipeWithBookHeadings(recipe));
    const photoMode = photoModeFor(id);
    return {
      title: recipe.title?.trim() || "Untitled recipe",
      customized: hasRecipeOverrides(overrides),
      content: (
        <RecipeDesignScope
          bookName={bookName}
          photo={
            cookbookMode
              ? {
                  value: photoChoiceFor(id),
                  options: RECIPE_LOOKS,
                  onChange: (choice) => setRecipePhotoChoice(id, choice as PhotoChoice),
                  changed: overrides.photo,
                  onReset: resetPhoto,
                  action:
                    photoMode === "none" ? null : (
                      <button type="button" className="btn btn-secondary btn-compact" onClick={() => { const key = photoDialogKey(page, () => coverSideFromNavItem(page)); if (key) openPhotoDialog(key); }}>
                        {bookImageOf(recipeItem) ? "Change photo" : "Add photo"}
                      </button>
                    ),
                }
              : null
          }
          link={
            recipe.sourceUrl
              ? {
                  checked: recipeLinkOn(showSourceUrl, true, placement),
                  // Choosing what the book does drops the override.
                  onChange: (shown) => projectMeta.setItemPlacement(id, { showSourceUrl: shown === showSourceUrl ? undefined : shown }),
                  changed: overrides.link,
                  onReset: resetLink,
                }
              : null
          }
          layout={{
            value: ownLayoutChoice(placement) ?? bookLayout,
            // Choosing what the book does drops the override, so the recipe
            // follows the book again, as its link does.
            onChange: (choice) => projectMeta.setItemPlacement(id, { layout: choice === bookLayout ? undefined : choice }),
            autoLayout: recipeAutoLayoutOutcome(sheets, id),
            proMarked,
            changed: overrides.layout,
            onReset: resetLayout,
          }}
          sizes={{
            pageLooks: projectMeta.meta.pageLooks,
            address: recipePageAddress(id),
            setSize: (part, size) => projectMeta.setElementStyle(recipePageAddress(id), part, { partScale: size, textSize: undefined }),
            changed: overrides.sizes.length > 0,
            onReset: resetSizes,
            proMarked,
          }}
          headings={{
            fields: RECIPE_HEADING_KINDS.map((kind) => ({
              kind,
              label: DEFAULT_RECIPE_HEADINGS[kind],
              // A removed heading reads as removed; emptying the field here
              // follows the book again (removing stays on the page).
              value: recipe[kind] ?? "",
              placeholder: recipe[kind] === "" ? "Removed" : (bookHeadings?.[kind] || words[kind]),
              onCommit: (typed: string) =>
                queue.updateRecipe(id, {
                  ...recipe,
                  [kind]: typed.trim() ? storedRecipeHeading(kind, typed, recipe.language, bookHeadings) : undefined,
                }),
            })),
            changed: overrides.headings.length > 0,
            onReset: resetHeadings,
          }}
          customized={hasRecipeOverrides(overrides)}
          onResetAll={() => {
            resetPhoto();
            resetLink();
            resetLayout();
            resetSizes();
            resetHeadings();
          }}
        />
      ),
    };
  }

  /** Recipe design's Layout, All recipes: every word the book prints that
      isn't a recipe's own, its section headings first. */
  function renderBookHeadings() {
    const bookHeadings = projectMeta.meta.recipeHeadings;
    const bookWords = projectMeta.meta.printedWords;
    // A cookbook runs on to the next page, cards on to their back.
    const wordKinds = PRINTED_WORD_KINDS.filter((kind) => kind !== (cookbookMode ? "onBack" : "nextPage"));
    const capital = (word: string) => word.charAt(0).toLocaleUpperCase() + word.slice(1);
    // Whether a recipe says where it runs on is the book's switch (#670,
    // lib/recipeFields "continued"). Its words' eyes are that switch, so
    // there's one control for it, not a checkbox as well (Amelia,
    // 2026-12-21): hiding one hides them all, as the book prints.
    const runOn: PrintedWordKind[] = ["continued", "onBack", "nextPage"];
    const runOnPrinted = extraPrinted(projectMeta.meta.fieldSwitches, "continued");
    return (
      <BookWordFields
        switches={cookbookMode ? <PrintedExtrasFields cookbook except={["continued"]} /> : undefined}
        headings={RECIPE_HEADING_KINDS.map((kind) => ({
            kind,
            label: DEFAULT_RECIPE_HEADINGS[kind],
            value: bookHeadings?.[kind] ?? "",
            placeholder: DEFAULT_RECIPE_HEADINGS[kind],
            hidden: bookHeadings?.[kind] === "",
            onCommit: (typed: string) => projectMeta.setBookHeading(kind, typed),
            onShownChange: (shown: boolean) => projectMeta.setBookHeadingShown(kind, shown),
          }))}
        words={wordKinds.map((kind) => ({
            kind,
            label: capital(DEFAULT_PRINTED_WORDS[kind]),
            value: bookWords?.[kind] ?? "",
            placeholder: DEFAULT_PRINTED_WORDS[kind],
            hidden: runOn.includes(kind) ? !runOnPrinted || bookWords?.[kind] === "" : bookWords?.[kind] === "",
            onCommit: (typed: string) => projectMeta.setBookWord(kind, typed),
            onShownChange: runOn.includes(kind)
              ? (shown: boolean) => {
                  projectMeta.setFieldShown("continued", shown, cookbookMode);
                  // A word emptied before the switch existed comes back too.
                  if (shown && bookWords?.[kind] === "") projectMeta.setBookWordShown(kind, true);
                }
              : (shown: boolean) => projectMeta.setBookWordShown(kind, shown),
          }))}
      />
    );
  }

  return { renderPrintSettingsFields, renderPageSettings, renderRecipeDesign, renderBookHeadings };
}
