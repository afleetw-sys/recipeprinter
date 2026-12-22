"use client";

/**
 * The book's print settings on the print page (the `BookStore`'s settings,
 * docs/print-architecture.md; roadmap Initiative 1, step 8). Moved out of the
 * page unchanged: the same values, the same defaults, the same setters, which
 * `usePrintSettingsPersistence` still stores under the same keys and the edit
 * history still restores. What a saved project's settings become is
 * lib/book/settings.ts.
 */
import { layoutChange, type RecipeLayoutChoice } from "@/lib/recipeLayoutChoice";
import { useCallback, useMemo, useState, type SetStateAction } from "react";
import { usePromoCreditSetting } from "@/lib/promoCredit";
import { settingsFromSaved, type BookSettings } from "@/lib/book/settings";
import { artScaleVars, type ArtScale } from "@/lib/artScale";
import type { FontScale } from "@/lib/fontScale";
import type { PhotoScale } from "@/lib/photoScale";
import { initialPrintCardSize, initialRecipePrintTemplate } from "@/lib/printSettings";
import type { AccentColor, SupperUtensil } from "@/lib/themeAccent";
import type { ThemeFont } from "@/lib/themeFonts";
import { carryLayout, DEFAULT_THEME_LOOK, lookFor, withLook, withoutAppearance, withoutLayout, type ResolvedThemeLook, type ThemeLooks } from "@/lib/themeLooks";
import type { PrintCardSize, PrintProjectSettings, RecipePrintTemplate } from "@/types/recipe";

export function useBookSettings(params: { get(name: string): string | null }) {
  const [cardSize, setCardSize] = useState<PrintCardSize>(() => initialPrintCardSize(params.get("size")));
  const [template, setTemplate] = useState<RecipePrintTemplate>(() => initialRecipePrintTemplate(params.get("template")));
  const [doubleSided, setDoubleSided] = useState(true);
  const [showCutLines, setShowCutLines] = useState(false);
  const [twoPerSheet, setTwoPerSheet] = useState(false);
  /* On by default: a recipe that came in with a photo should print with it
     until someone says otherwise. Off meant the common case — import, print —
     dropped the picture silently, and the only clue was a checkbox two panels
     away. A stored preference still wins on the next visit. */
  const [showPhoto, setShowPhoto] = useState(true);
  const [showSourceUrl, setShowSourceUrl] = useState(true);
  /** Whether the WEBSITE's blurb is included in each recipe's note. The cook's
      own words are never affected — see lib/recipeNote.ts. Defaults on, which
      is how books saved before this already read. */
  const [showDescription, setShowDescription] = useState(true);
  /** What the cook has customized about each theme: its text size and photo
      size (lib/themeLooks.ts). Each theme keeps its own, so the page shows
      the current theme's. Pro on recipe cards; included in a cookbook. */
  const [themeLooks, setThemeLooks] = useState<ThemeLooks>({});
  /** "Printed from recipeprinter.com" (lib/promoCredit.tsx): whether this
      account is offered it (set in useArrivalPass), and the box, per device. */
  const [promoCreditOffered, setPromoCreditOffered] = useState(false);
  const [promoCreditSetting, setPromoCreditSetting] = usePromoCreditSetting();
  const themeLook = useMemo(() => lookFor(themeLooks, template), [themeLooks, template]);

  /** One change to the current theme's look. */
  const setLook = useCallback(
    (change: Partial<ResolvedThemeLook>) => setThemeLooks((looks) => withLook(looks, template, change)),
    [template],
  );
  const setFontScale = useCallback((value: FontScale) => setLook({ fontScale: value }), [setLook]);
  const setArtScale = useCallback((value: ArtScale) => setLook({ artScale: value }), [setLook]);
  const setPhotoScale = useCallback((value: PhotoScale) => setLook({ photoScale: value }), [setLook]);
  const setAccent = useCallback((value: AccentColor | null) => setLook({ accent: value }), [setLook]);
  const setPosterColor = useCallback((value: number | null) => setLook({ posterColor: value }), [setLook]);
  const setUtensil = useCallback((value: SupperUtensil | null) => setLook({ utensil: value }), [setLook]);
  const setRecipeLayout = useCallback((choice: RecipeLayoutChoice) => setLook(layoutChange(choice)), [setLook]);
  const setBackground = useCallback((value: boolean) => setLook({ background: value }), [setLook]);
  const setTitleFont = useCallback((value: ThemeFont | null) => setLook({ titleFont: value }), [setLook]);
  const setTextFont = useCallback((value: ThemeFont | null) => setLook({ textFont: value }), [setLook]);
  const resetThemeLook = useCallback(() => setLook(DEFAULT_THEME_LOOK), [setLook]);
  /** Recipe design's two resets (lib/themeLooks.ts): the book's layout, or
      the current theme's appearance, each leaving the other alone. */
  const resetLayout = useCallback(() => setThemeLooks((looks) => withoutLayout(looks, template)), [template]);
  const resetAppearance = useCallback(() => setThemeLooks((looks) => withoutAppearance(looks, template)), [template]);
  /** The cook picks a theme: it brings its own appearance and takes the
      book's layout with it (`carryLayout`). Opening a saved book sets the
      theme and looks as saved instead (`applySaved`). */
  const chooseTemplate = useCallback(
    (value: SetStateAction<RecipePrintTemplate>) => {
      const next = typeof value === "function" ? value(template) : value;
      if (next === template) return;
      setThemeLooks((looks) => carryLayout(looks, template, next));
      setTemplate(next);
    },
    [template],
  );

  /** A saved project opened: its settings replace the working copy's
      (lib/book/settings.ts says how each one is read). */
  const applySaved = useCallback((saved: PrintProjectSettings) => {
    const current: BookSettings = { cardSize, template, doubleSided, showCutLines, twoPerSheet, showPhoto, showSourceUrl, showDescription, themeLooks };
    const next = settingsFromSaved(current, saved);
    setCardSize(next.cardSize);
    setTemplate(next.template);
    setDoubleSided(next.doubleSided);
    setShowPhoto(next.showPhoto);
    setShowSourceUrl(next.showSourceUrl);
    setShowDescription(next.showDescription);
    setShowCutLines(next.showCutLines);
    setThemeLooks(next.themeLooks);
  }, [cardSize, template, doubleSided, showCutLines, twoPerSheet, showPhoto, showSourceUrl, showDescription, themeLooks]);

  return {
    cardSize, setCardSize,
    template, setTemplate, chooseTemplate,
    doubleSided, setDoubleSided,
    showCutLines, setShowCutLines,
    twoPerSheet, setTwoPerSheet,
    showPhoto, setShowPhoto,
    showSourceUrl, setShowSourceUrl,
    showDescription, setShowDescription,
    themeLooks, setThemeLooks,
    themeLook,
    // The art size, drawn from the page root like the accent and fonts, so
    // the deck, rail, measurers and print all take it (lib/artScale.ts).
    artRootStyle: artScaleVars(themeLook.artScale),
    promoCreditOffered, setPromoCreditOffered, promoCreditSetting, setPromoCreditSetting,
    setFontScale, setArtScale, setPhotoScale, setAccent, setPosterColor, setUtensil, setRecipeLayout, setBackground, setTitleFont, setTextFont, resetThemeLook, resetLayout, resetAppearance,
    applySaved,
  };
}
