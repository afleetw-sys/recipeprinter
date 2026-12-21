import { describe, expect, it } from "vitest";
import { layoutPhotoElement, photoCropFor } from "@/lib/pageLooks";
import type { PageElementStyles } from "@/lib/pageLooks";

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
