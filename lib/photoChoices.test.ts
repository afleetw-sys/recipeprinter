import { describe, expect, it } from "vitest";
import type { CoverConfig, RecipePagePlacement, SectionMeta } from "@/types/recipe";
import { coverWithPhotoLayout, placementWithPhotoMode, sectionWithSlotPhoto, slotPickerPhoto } from "@/lib/photoChoices";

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

// A chapter's photo page in a collage: unticking its first photo took it off
// the page but left it ticked in the picker, and it could never be unticked
// (Amelia, 2026-12-04). The slot still held the single photo from before it
// was a collage, and the picker showed that photo as chosen whatever the
// collage held. The rule: while a slot shows its collage, the picker's chosen
// photos are the collage's, on the chapter opener and its photo page alike.
describe("a chapter collage's picker", () => {
  it("ticks exactly the photos the collage shows, before and after one is unticked", () => {
    for (const slot of ["card", "art"] as const) {
      const keys = slot === "card"
        ? ({ url: "cardPhotoUrl", grid: "cardGridImages" } as const)
        : ({ url: "artPhotoUrl", grid: "artGridImages" } as const);
      const before = sectionWithSlotPhoto(
        { id: "s1", title: "Dinners", itemIds: [], [keys.url]: "first.jpg" } as SectionMeta,
        slot,
        "grid",
        { gridImages: ["first.jpg", "second.jpg"] },
      );
      const ticked = (section: SectionMeta) =>
        Array.from(new Set([slotPickerPhoto(section, slot, "grid"), ...(section[keys.grid] ?? [])].filter(Boolean)));
      expect(ticked(before), slot).toEqual(["first.jpg", "second.jpg"]);
      const after = sectionWithSlotPhoto(before, slot, "grid", { gridImages: ["second.jpg"] });
      expect(ticked(after), slot).toEqual(["second.jpg"]);
      // Still a single photo (no collage yet), the picker shows it chosen.
      expect(slotPickerPhoto(after, slot, "photo"), slot).toBe("first.jpg");
    }
  });
});
