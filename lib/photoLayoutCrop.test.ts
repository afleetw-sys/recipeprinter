import { describe, expect, it } from "vitest";
import { layoutPhotoElement, photoCropElements, photoCropFor, withElementStyle } from "@/lib/pageLooks";
import type { PageElementStyles, PageLooks } from "@/lib/pageLooks";

const CENTRED = { focusX: 50, focusY: 50, zoom: 1 };

describe("each photo layout reads its own crop, falling back to the page's one crop", () => {
  it("old books, with one crop for every layout, read it in every layout", () => {
    const old: PageElementStyles = { photo: { focusX: 20, focusY: 70, zoom: 1.5, focusFor: "a.jpg" } };
    for (const layout of [undefined, "background", "card"]) {
      expect(photoCropFor(old, "photo", "a.jpg", layout)).toEqual({ focusX: 20, focusY: 70, zoom: 1.5 });
    }
    // Made on another photo: centred, as before.
    expect(photoCropFor(old, "photo", "b.jpg", "card")).toEqual(CENTRED);
    // No focusFor (the oldest crops): any photo.
    expect(photoCropFor({ photo: { focusX: 10, focusY: 10 } }, "photo", "b.jpg", "card")).toEqual({
      focusX: 10,
      focusY: 10,
      zoom: 1,
    });
    expect(photoCropFor(undefined, "photo", "a.jpg", "card")).toEqual(CENTRED);
  });

  it("a layout's own crop wins in that layout only, and only for its own photo", () => {
    const elements: PageElementStyles = {
      photo: { focusX: 20, focusY: 70, focusFor: "a.jpg" },
      [layoutPhotoElement("photo", "card")]: { focusX: 80, focusY: 30, zoom: 2, focusFor: "a.jpg" },
      [layoutPhotoElement("photo2", "background")]: { focusX: 5, focusY: 5, focusFor: "old.jpg" },
      photo2: { focusX: 60, focusY: 60, focusFor: "b.jpg" },
    };
    expect(photoCropFor(elements, "photo", "a.jpg", "card")).toEqual({ focusX: 80, focusY: 30, zoom: 2 });
    expect(photoCropFor(elements, "photo", "a.jpg", "background")).toEqual({ focusX: 20, focusY: 70, zoom: 1 });
    expect(photoCropFor(elements, "photo", "a.jpg", undefined)).toEqual({ focusX: 20, focusY: 70, zoom: 1 });
    // The layout's crop was made on another photo: the shared crop, if it's this photo's.
    expect(photoCropFor(elements, "photo2", "b.jpg", "background")).toEqual({ focusX: 60, focusY: 60, zoom: 1 });
    // Neither is this photo's: centred.
    expect(photoCropFor(elements, "photo", "c.jpg", "card")).toEqual(CENTRED);
  });

  it("a layout key is a name no part of a page has", () => {
    expect(layoutPhotoElement("photo", "card")).not.toBe("photo");
    expect(layoutPhotoElement("photo", "card")).not.toBe(layoutPhotoElement("photo", "background"));
    expect(layoutPhotoElement("photo2", "card")).not.toBe(layoutPhotoElement("photo", "card"));
  });
});

describe("cropping in one layout leaves the other layout's crop as it was", () => {
  // What the page's drag and Edit photo do with a new crop.
  function crop(looks: PageLooks | undefined, layout: string, focusX: number, focusY: number, zoom?: number) {
    let next = looks;
    for (const element of photoCropElements("photo", layout)) {
      next = withElementStyle(next, "cover", element, { focusX, focusY, zoom, focusFor: "a.jpg" });
    }
    return next;
  }
  const read = (looks: PageLooks | undefined, layout: string | undefined) =>
    photoCropFor(looks?.cover?.elements, "photo", "a.jpg", layout);

  it("each layout remembers its own crop", () => {
    let looks = crop(undefined, "card", 80, 30, 2);
    looks = crop(looks, "background", 10, 90);
    expect(read(looks, "card")).toEqual({ focusX: 80, focusY: 30, zoom: 2 });
    expect(read(looks, "background")).toEqual({ focusX: 10, focusY: 90, zoom: 1 });
    // Back to In page and crop again: Background keeps its own.
    looks = crop(looks, "card", 55, 45);
    expect(read(looks, "background")).toEqual({ focusX: 10, focusY: 90, zoom: 1 });
    expect(read(looks, "card")).toEqual({ focusX: 55, focusY: 45, zoom: 1 });
  });

  it("the page's one crop is always the latest, so a release from before reads what the cook last made", () => {
    let looks = crop(undefined, "card", 80, 30, 2);
    expect(read(looks, undefined)).toEqual({ focusX: 80, focusY: 30, zoom: 2 });
    looks = crop(looks, "background", 10, 90);
    expect(read(looks, undefined)).toEqual({ focusX: 10, focusY: 90, zoom: 1 });
    // And a layout never cropped starts from it.
    expect(photoCropFor(crop(undefined, "card", 70, 20)?.cover?.elements, "photo", "a.jpg", "background")).toEqual({
      focusX: 70,
      focusY: 20,
      zoom: 1,
    });
  });

  it("a photo with no layout keeps one crop, as before", () => {
    expect(photoCropElements("photo", undefined)).toEqual(["photo"]);
  });
});
