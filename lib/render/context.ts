/**
 * What a book looks like when it's drawn: one answer for every renderer
 * (docs/print-architecture.md, `lib/render/`; roadmap A-4).
 *
 * The print page draws from live state and `/export` (cookbook PDFs, the
 * cover wrap, card downloads through `/api/card-export`) draws from a saved
 * project. Each used to derive the same fifteen values by hand: the theme's
 * text and photo size, its fonts, accent and art, which recipe fields show,
 * the pages' own looks, and whether photos, links and blurbs are on. They
 * drifted. N2 was one; on 2026-12-01 the page stopped turning photos on for
 * a book of the cook's own photos with none added yet and `/export` didn't.
 * Both now ask `renderContext`, so a rule changed here changes the screen and
 * the paper together.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import { bookRecipeImage } from "@/lib/bookPhotos";
import { normalizePageLooks } from "@/lib/pageLookRules";
import type { PhotoStyle } from "@/lib/project";
import { normalizeFieldSwitches, type FieldSwitches } from "@/lib/recipeFields";
import { normalizeBookHeadings, normalizeBookWords, type BookHeadings, type BookWords } from "@/lib/recipeHeadings";
import { isPrintCardSize, isRecipePrintTemplate } from "@/lib/printSettings";
import { lookFor, normalizeThemeLooks, showsBackground, type ResolvedThemeLook, type ThemeLooks } from "@/lib/themeLooks";
import type { PageLooks } from "@/types/recipe";
import type {
  PrintCardSize,
  PrintProjectSettings,
  QueueItem,
  RecipePagePlacement,
  RecipePrintTemplate,
} from "@/types/recipe";

/** A book's settings, as either renderer holds them. */
export interface RenderSettings {
  cardSize: PrintCardSize;
  template: RecipePrintTemplate;
  cookbookMode: boolean;
  doubleSided: boolean;
  /** Card mode's photo switch. A cookbook uses `photoStyle` instead. */
  showPhoto: boolean;
  showSourceUrl: boolean;
  showDescription: boolean;
  themeLooks: ThemeLooks;
  photoStyle?: PhotoStyle;
  photoAbove?: boolean;
  ownPhotosOnly?: boolean;
  websitePhotos?: boolean;
  fieldSwitches?: unknown;
  recipeHeadings?: unknown;
  printedWords?: unknown;
  pageLooks?: unknown;
  quietTheme?: boolean;
  tableOfContents?: boolean;
}

export interface RenderContext {
  cardSize: PrintCardSize;
  template: RecipePrintTemplate;
  cookbookMode: boolean;
  doubleSided: boolean;
  /** This theme's customization: text and photo size, accent, fonts, art. */
  look: ResolvedThemeLook;
  /** The theme's paper color is drawn. */
  background: boolean;
  /** A book in the theme's quiet form (less art). */
  quiet: boolean;
  fieldSwitches: FieldSwitches | undefined;
  /** The book's own section headings (lib/recipeHeadings.ts). */
  recipeHeadings: BookHeadings | undefined;
  /** The book's own printed words (lib/recipeHeadings.ts `BookWords`). */
  printedWords: BookWords | undefined;
  pageLooks: PageLooks | undefined;
  /** The book-wide Photos choice; "card" outside a cookbook. */
  photoStyle: PhotoStyle;
  /** Recipes open as full-page photo spreads unless placed otherwise. */
  defaultFullPage: boolean;
  /** A cookbook shows only photos the cook added. */
  ownPhotosOnly: boolean;
  websitePhotos: boolean;
  /** Some recipe has a photo this book shows, and some has a source link. */
  anyRecipeHasImage: boolean;
  anyRecipeHasSourceUrl: boolean;
  /** Each switch, honoured only when the content can: the layout is measured
      for photos and links that are actually there. */
  photosOn: boolean;
  sourceUrlOn: boolean;
  descriptionOn: boolean;
  photoAbove: boolean;
  tableOfContents: boolean;
}

export function renderContext(
  settings: RenderSettings,
  items: readonly QueueItem[],
  itemPlacements?: Record<string, RecipePagePlacement>,
): RenderContext {
  const { cardSize, template, cookbookMode } = settings;
  const look = lookFor(settings.themeLooks, template);
  const ownPhotosOnly = cookbookMode && Boolean(settings.ownPhotosOnly);
  const websitePhotos = Boolean(settings.websitePhotos);
  const anyRecipeHasImage = items.some((item) =>
    Boolean(bookRecipeImage(item, itemPlacements?.[item.id], ownPhotosOnly, websitePhotos)),
  );
  const anyRecipeHasSourceUrl = items.some((item) => Boolean(item.recipe?.sourceUrl));
  const photoStyle = settings.photoStyle ?? "card";
  const headerPhotosOn = cookbookMode ? photoStyle === "card" : settings.showPhoto;
  return {
    cardSize,
    template,
    cookbookMode,
    doubleSided: settings.doubleSided,
    look,
    background: showsBackground(look, template, cookbookMode),
    quiet: cookbookMode && Boolean(settings.quietTheme),
    fieldSwitches: normalizeFieldSwitches(settings.fieldSwitches),
    recipeHeadings: normalizeBookHeadings(settings.recipeHeadings),
    printedWords: normalizeBookWords(settings.printedWords),
    pageLooks: normalizePageLooks(settings.pageLooks),
    photoStyle,
    defaultFullPage: cookbookMode && photoStyle === "full",
    ownPhotosOnly,
    websitePhotos,
    anyRecipeHasImage,
    anyRecipeHasSourceUrl,
    photosOn: headerPhotosOn && anyRecipeHasImage,
    sourceUrlOn: settings.showSourceUrl && anyRecipeHasSourceUrl,
    descriptionOn: settings.showDescription,
    photoAbove: Boolean(settings.photoAbove),
    tableOfContents: cookbookMode && Boolean(settings.tableOfContents),
  };
}

/** A saved project's settings as the renderer reads them: anything a stored
    document could get wrong is replaced by its default. */
export function renderSettingsFromSaved(settings: PrintProjectSettings): RenderSettings {
  const cardSize = isPrintCardSize(settings.cardSize) ? settings.cardSize : "letter";
  const template = isRecipePrintTemplate(settings.template) ? settings.template : "document";
  return {
    cardSize,
    template,
    cookbookMode: Boolean(settings.cookbookMode),
    doubleSided: settings.doubleSided,
    showPhoto: settings.showPhoto,
    showSourceUrl: settings.showSourceUrl,
    showDescription: settings.showDescription ?? true,
    themeLooks: normalizeThemeLooks(settings.themeLooks, settings),
    photoStyle: settings.photoStyle,
    photoAbove: settings.photoAbove,
    ownPhotosOnly: settings.ownPhotosOnly,
    websitePhotos: settings.websitePhotos,
    fieldSwitches: settings.fieldSwitches,
    recipeHeadings: settings.recipeHeadings,
    printedWords: settings.printedWords,
    pageLooks: settings.pageLooks,
    quietTheme: settings.quietTheme,
    tableOfContents: settings.tableOfContents,
  };
}
