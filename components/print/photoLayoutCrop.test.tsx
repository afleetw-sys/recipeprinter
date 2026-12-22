// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverFace, DividerFace } from "@/components/RecipeCardPrint";
import { ElementPageProvider, layoutPhotoElement, sectionPageAddress } from "@/lib/pageLooks";
import type { CoverConfig, PageLooks } from "@/types/recipe";

/**
 * In page and Background frame a cover's or chapter's photo in different
 * shapes, so each keeps its own crop (Amelia, 2026-12-21). Every page draws
 * its photos with the crop of the layout it is in.
 */
const CROPS = { background: { focusX: 11, focusY: 12 }, card: { focusX: 81, focusY: 82 } } as const;

function looksFor(page: string): PageLooks {
  const elements: Record<string, object> = {};
  for (const name of ["photo", "photo2"]) {
    const url = name === "photo" ? "a.jpg" : "b.jpg";
    elements[name] = { focusX: 44, focusY: 44, focusFor: url };
    for (const layout of ["background", "card"] as const) {
      elements[layoutPhotoElement(name, layout)] = { ...CROPS[layout], focusFor: url };
    }
  }
  return { [page]: { elements } };
}

function positions(markup: string): string[] {
  const host = document.createElement("div");
  host.innerHTML = markup;
  return [...host.querySelectorAll("img")].map((img) => img.style.objectPosition);
}

const photos: Partial<CoverConfig>[] = [
  { layout: "photo", imageUrl: "a.jpg" },
  { layout: "collage", gridImages: ["a.jpg", "b.jpg"] },
];

describe("a photo is drawn with its own layout's crop", () => {
  it("on the cover, back cover and opening page", () => {
    for (const [side, page] of [
      ["front", "cover"],
      ["back", "backCover"],
      ["dedication", "dedication"],
    ] as const) {
      for (const photo of photos) {
        for (const photoPlacement of ["background", "card"] as const) {
          const markup = renderToStaticMarkup(
            <ElementPageProvider page={page} looks={looksFor(page)}>
              <CoverFace
                cover={{ template: "bistro", title: "Ours", blurb: "Hi", author: "Us", ...photo, photoPlacement }}
                side={side}
                template="bistro"
                showDecoration={false}
              />
            </ElementPageProvider>,
          );
          const want = `${CROPS[photoPlacement].focusX}% ${CROPS[photoPlacement].focusY}%`;
          const got = positions(markup);
          expect(got.length, `${side} ${photo.layout} ${photoPlacement}`).toBeGreaterThan(0);
          expect(new Set(got), `${side} ${photo.layout} ${photoPlacement}`).toEqual(new Set([want]));
        }
      }
    }
  });

  it("on a chapter opener", () => {
    const page = sectionPageAddress("s1");
    for (const cardPhotoPlacement of ["background", "card"] as const) {
      for (const mode of [
        { cardPhotoMode: "photo" as const, cardPhotoUrl: "a.jpg" },
        { cardPhotoMode: "grid" as const, cardGridImages: ["a.jpg", "b.jpg"] },
      ]) {
        const markup = renderToStaticMarkup(
          <ElementPageProvider page={page} looks={looksFor(page)}>
            <DividerFace title="Soups" template="bistro" cardPhotoPlacement={cardPhotoPlacement} {...mode} />
          </ElementPageProvider>,
        );
        const want = `${CROPS[cardPhotoPlacement].focusX}% ${CROPS[cardPhotoPlacement].focusY}%`;
        expect(new Set(positions(markup)), `${cardPhotoPlacement} ${mode.cardPhotoMode}`).toEqual(new Set([want]));
      }
    }
  });
});
