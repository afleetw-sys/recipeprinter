"use client";

/**
 * A cookbook's cover-like pages and the pages a book can add (the `cookbook`
 * feature, docs/print-architecture.md; roadmap Initiative 1, A-3): reading and
 * writing the front cover, back cover and dedication, adding them, and adding
 * a contents page or a page of the cook's own. Moved out of the page
 * unchanged; no effects.
 */
import { coverSideOf } from "@/lib/pageDeletion";
import { type BookPageSlot } from "@/components/print/PageRail";
import { type NavItem } from "@/lib/usePrintSheets";
import { track } from "@/lib/analytics";
import type { CoverConfig } from "@/types/recipe";
import { useBookSettingsStore, useDeckFocusStore, useProjectMetaStore } from "@/app/print/state/stores";


// A ready-made dedication seeded when the page is turned on — real, editable
// content (not a hidden placeholder), so a cook who likes it can just keep it
// and it prints as-is.
const DEFAULT_DEDICATION_BODY = "For the ones who taught us to cook, and who made every table feel like home.";

export interface CoverPagesDeps {
  defaultCover: () => CoverConfig;
  /** Studio's gate for the cover and the book's own pages
      (features/upgrade/studioGate.ts): false means the Studio dialog opened
      instead and nothing changes. Taking a page out never asks. */
  allowCover?: () => boolean;
}

export function useCoverPages({ defaultCover, allowCover = () => true }: CoverPagesDeps) {
  // Read from the print page's stores (app/print/state/stores.tsx).
  const { setPendingFocusNavId } = useDeckFocusStore();
  // Read from the print page's stores (app/print/state/stores.tsx).
  const projectMeta = useProjectMetaStore();
  const { template } = useBookSettingsStore();
  function coverSideFromNavItem(navItem: NavItem): "front" | "back" | "dedication" {
    return coverSideOf(navItem);
  }
  function coverForSide(side: "front" | "back" | "dedication"): CoverConfig | undefined {
    if (side === "back") return projectMeta.meta.backCover;
    if (side === "dedication") {
      const frontMatter = projectMeta.meta.frontMatter;
      if (frontMatter) {
        return {
          // No "Dedication"/"Introduction" fallback here: toggleDedication()
          // already seeds real heading text on a fresh page, so an empty
          // string only ever means the cook cleared it on purpose. Forcing a
          // name back in was the bug — clearing the heading looked like it
          // worked and then un-did itself the next render.
          title: frontMatter.heading ?? "",
          blurb: frontMatter.body,
          author: frontMatter.signature,
          imageUrl: frontMatter.imageUrl,
          gridImages: frontMatter.gridImages,
          layout: frontMatter.layout,
          photoPlacement: frontMatter.photoPlacement,
          pageType: frontMatter.pageType,
          pageImageUrl: frontMatter.pageImageUrl,
          template,
        };
      }
      return projectMeta.meta.dedication;
    }
    return projectMeta.meta.cover;
  }
  function setCoverForSide(
    side: "front" | "back" | "dedication",
    cover: CoverConfig | undefined,
  ) {
    if (cover && !allowCover()) return;
    if (side === "back") projectMeta.setBackCover(cover);
    else if (side === "dedication") {
      projectMeta.setFrontMatter(
        cover
          ? {
              kind: projectMeta.meta.frontMatter?.kind ?? "dedication",
              heading: cover.title || undefined,
              body: cover.blurb,
              // `""` kept: a signature taken off the page stays off.
              signature: cover.author,
              imageUrl: cover.imageUrl,
              gridImages: cover.gridImages,
              layout: cover.layout,
              photoPlacement: cover.photoPlacement,
              pageType: cover.pageType,
              pageImageUrl: cover.pageImageUrl,
            }
          : undefined,
      );
    }
    else {
      if (cover?.layout && cover.layout !== projectMeta.meta.cover?.layout) {
        track("cookbook_cover_layout_selected", { layout: cover.layout });
      }
      projectMeta.setCover(cover);
    }
  }
  function addCover() {
    const cover = projectMeta.meta.cover ?? defaultCover();
    projectMeta.setCover(cover);
    setPendingFocusNavId("cover-front");
  }
  /** Mirrors the scaffold's own minimal closer (see `buildCookbookScaffoldPatch`):
      a template band on the theme's paper, no title — the cook adds a blurb or
      "from the kitchen of" line by editing it once it exists. */
  function defaultBackCover(): CoverConfig {
    return { title: "", template };
  }
  function addBackCover() {
    const cover = projectMeta.meta.backCover ?? defaultBackCover();
    projectMeta.setBackCover(cover);
    setPendingFocusNavId("cover-back");
  }
  /**
   * Puts back one of the book's optional pages (front cover, dedication,
   * contents, back cover) and goes to it. Called from the rail's short "Add …"
   * buttons, which stand where a deleted page used to be. These replaced the
   * settings panel's Pages checkboxes: a page is taken out with its own Delete,
   * like every other page, and comes back from the spot it left.
   */
  const missingBookPages: BookPageSlot[] = [
    !projectMeta.meta.cover && "cover",
    !(projectMeta.meta.frontMatter || projectMeta.meta.dedication) && "dedication",
    !projectMeta.meta.tableOfContents && "toc",
    !projectMeta.meta.backCover && "back-cover",
  ].filter((page): page is BookPageSlot => Boolean(page));
  function addBookPage(page: BookPageSlot) {
    if (!allowCover()) return;
    if (page === "cover") addCover();
    else if (page === "back-cover") addBackCover();
    else if (page === "toc") {
      projectMeta.setTableOfContents(true);
      setPendingFocusNavId("toc");
    } else {
      projectMeta.setFrontMatter({ kind: "dedication", heading: "Dedication", body: DEFAULT_DEDICATION_BODY });
      track("cookbook_front_matter_enabled", { kind: "dedication" });
      setPendingFocusNavId("cover-dedication");
    }
  }

  return { coverForSide, setCoverForSide, coverSideFromNavItem, missingBookPages, addBookPage };
}
