// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CoverFace, DividerFace } from "@/components/RecipeCardPrint";
import { PHOTO_SURFACES } from "@/lib/photoOpenGesture";
import type { CoverConfig } from "@/types/recipe";

/**
 * Every photo on a page opens the photo dialog when clicked (PrintDeck's
 * `openPhotoOnClick`, which only listens on `PHOTO_SURFACES`). A cover's In
 * page photo was missing from the list, so it was the one photo a click did
 * nothing on (2026-12-19).
 */
function photosOutsideSurfaces(markup: string): string[] {
  const host = document.createElement("div");
  host.innerHTML = markup;
  return [...host.querySelectorAll("img")]
    .filter((img) => !img.closest(PHOTO_SURFACES))
    .map((img) => img.className);
}

describe("every photo on a page is one a click opens", () => {
  const photos: Partial<CoverConfig>[] = [
    { layout: "photo", imageUrl: "a.jpg" },
    { layout: "collage", gridImages: ["a.jpg", "b.jpg"] },
  ];

  it("on the cover, back cover and opening page, behind the words or in the page, with words or without", () => {
    for (const side of ["front", "back", "dedication"] as const) {
      for (const photo of photos) {
        for (const photoPlacement of ["background", "card"] as const) {
          for (const words of [{ title: "Ours", blurb: "Hi", author: "Us" }, { title: "", blurb: "", author: "" }]) {
            const markup = renderToStaticMarkup(
              <CoverFace
                cover={{ template: "bistro", ...words, ...photo, photoPlacement }}
                side={side}
                template="bistro"
                showDecoration={false}
              />,
            );
            expect(markup, `${side} ${photo.layout} ${photoPlacement}`).toContain("<img");
            expect(photosOutsideSurfaces(markup), `${side} ${photo.layout} ${photoPlacement}`).toEqual([]);
          }
        }
      }
    }
  });

  it("on a page that is the cook's own image", () => {
    const markup = renderToStaticMarkup(
      <CoverFace cover={{ title: "", template: "bistro", pageType: "image", pageImageUrl: "a.jpg" }} side="front" template="bistro" showDecoration={false} />,
    );
    expect(photosOutsideSurfaces(markup)).toEqual([]);
  });

  it("on a chapter opener, in the page or behind the words", () => {
    for (const cardPhotoPlacement of ["background", "card"] as const) {
      for (const mode of [
        { cardPhotoMode: "photo" as const, cardPhotoUrl: "a.jpg" },
        { cardPhotoMode: "grid" as const, cardGridImages: ["a.jpg", "b.jpg"] },
      ]) {
        const markup = renderToStaticMarkup(
          <DividerFace title="Soups" template="bistro" cardPhotoPlacement={cardPhotoPlacement} {...mode} />,
        );
        expect(markup).toContain("<img");
        expect(photosOutsideSurfaces(markup), `${cardPhotoPlacement} ${mode.cardPhotoMode}`).toEqual([]);
      }
    }
  });
});
