import { describe, expect, it } from "vitest";
import type { CoverConfig, RecipePagePlacement, SectionMeta } from "@/types/recipe";
import { coverWithPhotoLayout, placementWithPhotoMode, sectionWithSlotPhoto } from "@/lib/photoChoices";

// Choosing None hides a page's photo. It never deletes it: choosing a photo
// layout again shows the same photos, with the same crop. The front cover's
// photo dialog deleted the cover's photos on None (Amelia, 2026-11-29), and so
// did a chapter's, its facing photo page's, and a book page's; a recipe's lost
// its full-page photo's crop and zoom.
describe("photo layouts", () => {
  it("None hides a photo and keeps it, on every kind of page", () => {
    // A recipe page: In page and None both keep the full-page photo's crop.
    const placement: RecipePagePlacement = {
      pageLayout: "image-spread",
      heroImageUrl: "hero.jpg",
      heroFocusX: 20,
      heroFocusY: 70,
      heroZoom: 1.6,
      photoUrl: "mine.jpg",
      photoHistory: ["old.jpg"],
      showSourceUrl: true,
    };
    for (const hidden of ["none", "card"] as const) {
      const back = placementWithPhotoMode(placementWithPhotoMode(placement, hidden), "full");
      expect(back, hidden).toEqual(placement);
    }

    // A chapter opener and its facing photo page.
    for (const slot of ["card", "art"] as const) {
      const section: SectionMeta = {
        id: "s1",
        title: "Soups",
        itemIds: [],
        [`${slot}PhotoMode`]: "grid",
        [`${slot}PhotoUrl`]: "one.jpg",
        [`${slot}GridImages`]: ["a.jpg", "b.jpg"],
      };
      const hidden = sectionWithSlotPhoto(section, slot, "none");
      expect(hidden[`${slot}PhotoMode`], slot).toBe("none");
      expect(sectionWithSlotPhoto(hidden, slot, "grid"), slot).toEqual(section);
      expect(sectionWithSlotPhoto(hidden, slot, "photo")[`${slot}PhotoUrl`], slot).toBe("one.jpg");
    }

    // A cover, the dedication and a book page, one photo or a collage.
    const pages: Array<Pick<CoverConfig, "imageUrl" | "gridImages" | "layout">> = [
      { imageUrl: "cover.jpg", layout: "photo" },
      { gridImages: ["a.jpg", "b.jpg"], layout: "collage" },
    ];
    for (const page of pages) {
      const hidden = coverWithPhotoLayout(page, "none");
      expect(hidden.layout).toBe("typographic");
      expect(coverWithPhotoLayout(hidden, "shown")).toEqual(page);
    }
  });
});
