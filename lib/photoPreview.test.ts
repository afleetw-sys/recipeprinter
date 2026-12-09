import { describe, expect, it } from "vitest";
import { previewPathFor, previewUrlFor } from "@/lib/photoPreview";

/* Only miniatures ever draw a preview, and only of a photo stored with one.
 * Anything else (a recipe site's photo, an upload from before previews, a
 * non-photo file) must keep its original, or a page could show a photo that
 * doesn't exist. */

const storage = (path: string, host = "https://firebasestorage.googleapis.com") =>
  `${host}/v0/b/rp.appspot.com/o/${encodeURIComponent(path)}?alt=media&token=abc`;

describe("photo previews", () => {
  it("are found beside an upload that was stored with one, in production and the emulator", () => {
    for (const host of ["https://firebasestorage.googleapis.com", "http://127.0.0.1:9299"]) {
      const url = storage("recipeprinter/photos/users/u1/123-ab.p.jpg", host);
      expect(previewUrlFor(url)).toBe(
        `${host}/v0/b/rp.appspot.com/o/${encodeURIComponent("recipeprinter/photos/users/u1/123-ab.p.preview.jpg")}?alt=media`,
      );
    }
    expect(previewPathFor("recipeprinter/photos/users/u1/1-a.p.jpg")).toBe("recipeprinter/photos/users/u1/1-a.p.preview.jpg");
  });

  it("are never invented for anything else", () => {
    for (const url of [
      storage("recipeprinter/photos/users/u1/123-ab.jpg"),
      storage("recipeprinter/exports/x.p.jpg"),
      "https://www.example.com/photos/123-ab.p.jpg",
      "data:image/jpeg;base64,AAAA",
      "blob:https://recipeprinter.com/1",
      "",
      undefined,
    ]) {
      expect(previewUrlFor(url)).toBeNull();
    }
  });
});
