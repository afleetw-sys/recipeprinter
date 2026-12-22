"use client";

/**
 * Making a cookbook (the `cookbook` feature, docs/print-architecture.md; roadmap
 * Initiative 1, A-3): the default cover, the scaffold a new book starts from
 * (chapters, cover, contents), and the build that waits for the book to
 * settle before it shows. Moved out of the page unchanged.
 */
import { isRecipeEntry } from "@/lib/bookPages";
import { buildSections, namedSectionCount, type ProjectMeta } from "@/lib/project";
import { type CookbookScaffoldPatch } from "@/lib/projectCopy";
import { DEFAULT_COOKBOOK_PRESET_ID } from "@/lib/cookbookPresets";
import { track } from "@/lib/analytics";
import { reportCookbookCreated } from "@/lib/adTags";
import { DEFAULT_COOKBOOK_TEMPLATE } from "@/lib/premiumTemplates";
import type { CookbookFrontMatter, CoverConfig, QueueItem } from "@/types/recipe";
import { Dispatch, MutableRefObject, SetStateAction } from "react";
import { useBookSettingsStore, useDeckFocusStore, usePageDialogsStore, usePrintJobStore, useProjectMetaStore } from "@/app/print/state/stores";

export interface CookbookBuildDeps {
  coverPhotoCandidates: string[];
  setCookbookBuilding: Dispatch<SetStateAction<boolean>>;
  activeNavIndexResetRef: MutableRefObject<((index: number) => void) | null>;
  setBookHiddenUntilBuilt: Dispatch<SetStateAction<boolean>>;
  arrivalAddSource: MutableRefObject<"paprika" | null>;
  cookbookPrice: string;
}

export function useCookbookBuild({ coverPhotoCandidates, setCookbookBuilding, activeNavIndexResetRef, setBookHiddenUntilBuilt, arrivalAddSource, cookbookPrice }: CookbookBuildDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setShowCookbookOfferDialog, setWelcomeAddSource } = usePageDialogsStore();
  const { followImportAfterScaffoldRef, setFollowImportTick, setPendingFocusNavId } = useDeckFocusStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { template, cardSize, setCardSize, setShowPhoto, setTemplate, setThemeLooks } = useBookSettingsStore();
  const projectMeta = useProjectMetaStore();
  const { items } = usePrintJobStore();
  function defaultCover(): CoverConfig {
    // Lead with a confident, giftable title instead of exposing an empty-state
    // implementation detail such as "Untitled Cookbook".
    const images = coverPhotoCandidates;
    const gridCount = images.length >= 6 ? 6 : images.length >= 4 ? 4 : images.length >= 2 ? 2 : 0;
    return {
      title: "Our Favorite Recipes",
      subtitle: "Recipes worth making again and again",
      template,
      style: "photo",
      creditLabel: "compiled-by",
      layout: gridCount > 0 ? "collage" : images.length === 1 ? "photo" : "typographic",
      ...(gridCount > 0
        ? { gridImages: images.slice(0, gridCount) }
        : images.length === 1
          ? { imageUrl: images[0] }
          : {}),
    };
  }
  /**
   * The defaults that turn a stack of recipes into a book: a cover, a table
   * of contents, and chapters when there's enough to group. Pure — reads
   * `meta`/`scaffoldItems`, returns a patch rather than
   * committing one — which is what lets `scaffoldCookbook` below apply it in
   * place for a legacy document. Anything already set up (a cover, named
   * sections) is respected, not overwritten — each field is only returned
   * when the source doesn't already have one.
   */
  function buildCookbookScaffoldPatch(
    meta: ProjectMeta,
    scaffoldItems: QueueItem[],
  ): CookbookScaffoldPatch {
    const joinedSections = buildSections(scaffoldItems, meta);
    // Open a fresh book on a premium theme so the first view looks designed.
    // Never the recipe cards' theme: cards and books keep their own (Amelia,
    // 2026-12-04), so a theme picked for cards stays with cards.
    const bookTemplate = DEFAULT_COOKBOOK_TEMPLATE;
    // Lead with a confident, giftable title instead of exposing an empty-state
    // implementation detail such as "Untitled Cookbook". The cover starts
    // typographic: a new book never borrows the recipes' imported photos (see
    // `ownPhotosOnly`), so there is nothing to make a collage from yet.
    const cover: CoverConfig | undefined = meta.cover
      ? undefined
      : {
          title: "Our Favorite Recipes",
          subtitle: "Recipes worth making again and again",
          template: bookTemplate,
          style: "photo",
          creditLabel: "compiled-by",
          layout: "typographic",
        };
    // A minimal closing page (template band on the theme's paper); the cook
    // can add a blurb / "from the kitchen of" line by editing it.
    const backCover: CoverConfig | undefined = meta.backCover
      ? undefined
      : { title: "", template: bookTemplate };
    const frontMatter: CookbookFrontMatter | undefined =
      namedSectionCount(joinedSections) === 0 && !meta.frontMatter && !meta.dedication
        ? // No body: an unwritten message shows its prompt on the page,
          // where `""` would be one the cook had removed.
          { kind: "dedication", heading: "Dedication" }
        : undefined;
    return {
      template: bookTemplate,
      // Give the book a default print format (US Letter) so export geometry is
      // set from the start; a returning book keeps whatever it chose.
      cookbookPreset: meta.cookbookPreset ? undefined : DEFAULT_COOKBOOK_PRESET_ID,
      // No photos until the cook adds them: a new book does not use the
      // recipes' imported images (see `ownPhotosOnly`).
      photoStyle: meta.photoStyle ? undefined : "none",
      cover,
      backCover,
      tableOfContents: true,
      sectionDividers: false,
      frontMatter,
    };
  }
  // Turning a print job into a cookbook shouldn't drop the cook into an empty
  // shell — scaffold the book they'd have built by hand. Reached from the
  // pending-import effect above, for a fresh project born from the homepage's
  // Cookbook tab.
  //
  // Becoming a cookbook is one-way. Imports into a book never use the free
  // card import allowance (lib/importMeter), which is only sound while no path
  // moves a book's recipes back into card mode. Any future path that does
  // (a cards switch, "copy to a new project", a cards export of a book) must
  // charge those recipes as card imports first. See
  // docs/import-meter-plan.md, section 1.3.
  function scaffoldCookbook() {
    // A cookbook is a bound book, never a 4×6 card, and it wants its photos.
    // These are component-level (not meta), so they apply whether we restore a
    // stashed book or scaffold a fresh one.
    if (cardSize === "card-6x4") setCardSize("letter");
    setShowPhoto(true);
    // Coming back from a switch-to-recipe-cards? Restore the exact book the cook
    // left — cover, chapters, layouts, and settings — in one commit, and skip
    // the fresh-scaffold defaults below (which would clobber it, since they read
    // the pre-restore meta snapshot).
    if (projectMeta.restoreCookbook()) return undefined;
    projectMeta.setCookbookMode(true);
    // Every book scaffolded from here on shows only photos the cook adds.
    projectMeta.setOwnPhotosOnly();
    // A book made from here on keeps its theme quiet on recipe pages, even
    // one made from older recipe cards (lib/bookTheme.tsx).
    projectMeta.setQuietTheme();
    // And prints the description under the title and the notes after the
    // steps, as a card does (Amelia, 2026-12-06). Books made before keep the
    // two stacked under the title until the cook switches either (see
    // `usesHeadnote`): an intro a cook typed there was saved as the note, and
    // moving it to the foot would change a book they had already finished.
    projectMeta.setFieldShown("description", true, true);
    projectMeta.setFieldShown("note", true, true);
    const patch = buildCookbookScaffoldPatch(projectMeta.meta, items ?? []);
    if (patch.template !== template) setTemplate(patch.template);
    // A theme's look (fonts, colour, sizes, layout) belongs to the book it
    // was set in. The page holds the device's last looks, so without this a
    // new book wore whatever the last book or the cards had done to its
    // theme (Amelia, 2026-12-20). A saved book brings its own back
    // (lib/book/settings.ts).
    setThemeLooks({});
    // The recipe link is on by default here, the same as on cards:
    // the book prints someone else's recipe, so it says where it came from.
    if (patch.cookbookPreset) projectMeta.setCookbookPreset(patch.cookbookPreset);
    if (patch.photoStyle) projectMeta.setPhotoStyle(patch.photoStyle);
    if (patch.cover) projectMeta.setCover(patch.cover);
    if (patch.backCover) projectMeta.setBackCover(patch.backCover);
    projectMeta.setTableOfContents(patch.tableOfContents);
    projectMeta.setSectionDividers(patch.sectionDividers);
    if (patch.frontMatter) projectMeta.setFrontMatter(patch.frontMatter);
    projectMeta.setCookbookWelcomeCompleted(true);
    // Every recipe gets its own full page — no auto-pairing. The cook can turn
    // an individual recipe into a full-page photo spread from the page controls.
    return patch.template;
  }
  /** The scaffolded book's fonts and photos, so it is shown finished rather
      than filling in. Capped: a slow photo is not worth holding the book for. */
  function untilBookSettled(): Promise<void> {
    const images = Array.from(
      document.querySelectorAll<HTMLImageElement>(".recipe-page-deck img"),
    ).filter((img) => !img.complete);
    const settled = Promise.all([
      document.fonts?.ready,
      ...images.map((img) => img.decode().catch(() => undefined)),
    ]).then(() => undefined);
    return Promise.race([settled, new Promise<void>((resolve) => window.setTimeout(resolve, 700))]);
  }
  function beginCookbookBuild({
    offerAfter = false,
    followImport = false,
  }: { offerAfter?: boolean; followImport?: boolean } = {}) {
    setShowCookbookOfferDialog(false);
    setCookbookBuilding(true);
    window.setTimeout(() => {
      const bookTemplate = scaffoldCookbook();
      if (followImport) {
        // The homepage's Cookbook tab with a recipe on the way: land on that
        // recipe, not the cover. The scaffold just put the cover, contents and
        // dividers in FRONT of the placeholder the deck was already parked on,
        // so the index it held now names a front-matter page. Ask the
        // follow-the-import effect to park again against the new layout.
        followImportAfterScaffoldRef.current = true;
        setFollowImportTick((tick) => tick + 1);
      } else {
        // Otherwise reveal a new cookbook from its cover, regardless of where
        // the user had scrolled in Recipe Cards.
        activeNavIndexResetRef.current?.(0);
        setPendingFocusNavId("cover-front");
      }
      track("cookbook_workspace_entered", {
        recipeCount: items?.filter(isRecipeEntry).length ?? 0,
        template: bookTemplate ?? template,
      });
      // A restored book (undefined from the scaffold) was created before.
      if (bookTemplate !== undefined) reportCookbookCreated();
      // Every new book gets the welcome, each time one is started (Amelia,
      // 2026-11-17), the homepage's Cookbook tab included. That tab used to
      // count as the welcome and skip this, so a book started there opened
      // with no onboarding at all. Reopening a book never shows it: only a
      // new one passes `offerAfter`.
      if (!offerAfter) {
        setBookHiddenUntilBuilt(false);
        return;
      }
      // The offer lands on top of the finished book, not in front of an idea of
      // one: someone should see a book before being asked to pay for one. A
      // beat is enough for the scaffold to paint behind the scrim. It used to
      // wait out the full 1650ms build window below, which read as the page
      // hanging for a second and a half before anything happened.
      window.setTimeout(() => {
        void untilBookSettled().then(() => {
          // A Paprika arrival gets the same welcome as everyone (Amelia,
          // 2026-12-18; it used to skip it and open Add). It shows on the
          // last step, which opens on the Paprika import. Spent by this
          // book: a later one on the visit gets the usual import tabs.
          setWelcomeAddSource(arrivalAddSource.current);
          arrivalAddSource.current = null;
          track("cookbook_welcome_shown", { price: cookbookPrice, recipeCount: items?.filter(isRecipeEntry).length ?? 0 });
          setBookHiddenUntilBuilt(false);
          setShowCookbookOfferDialog(true);
        });
      }, 120);
    }, 180);
    window.setTimeout(() => setCookbookBuilding(false), 1650);
  }

  return { defaultCover, beginCookbookBuild };
}
