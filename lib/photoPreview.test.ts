import { describe, expect, it } from "vitest";
import { photoObjectsToDelete, previewPathFor, previewUrlFor } from "@/lib/photoPreview";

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
        `${host}/v0/b/rp.appspot.com/o/${encodeURIComponent("recipeprinter/photos/users/u1/123-ab.p.preview.jpg")}?alt=media&token=abc`,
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

  // Production Storage enforces App Check, so a tokenless `?alt=media` read is
  // refused (401) and every preview fell back to its original (2026-12-09). A
  // preview must be asked for with a download token that grants it, and only
  // with a secret that already lives beside the original: the preview's own
  // token recorded in the original's link at upload (`previewToken`), or else the
  // original's token, which the backfill gives the preview as well.
  it("carry a download token that grants the preview, never one of their own making, and go with their original", () => {
    const original = "recipeprinter/photos/users/u1/123-ab.p.jpg";
    const preview = "recipeprinter/photos/users/u1/123-ab.p.preview.jpg";
    const link = (query: string) => `https://firebasestorage.googleapis.com/v0/b/rp.appspot.com/o/${encodeURIComponent(original)}?${query}`;
    const parsed = (url: string | null) => {
      const u = new URL(url!);
      return { path: decodeURIComponent(u.pathname.split("/o/")[1]), token: u.searchParams.get("token"), params: [...u.searchParams.keys()].sort() };
    };

    // Recorded at upload: the preview's own token.
    expect(parsed(previewUrlFor(link("alt=media&token=orig-1&previewToken=prev-1")))).toEqual({ path: preview, token: "prev-1", params: ["alt", "token"] });
    // Uploaded before that, or backfilled: the original's token, which the preview now carries too.
    expect(parsed(previewUrlFor(link("alt=media&token=orig-1")))).toEqual({ path: preview, token: "orig-1", params: ["alt", "token"] });
    // No token on the original (the emulator, a local copy): none invented for the preview.
    expect(parsed(previewUrlFor(link("alt=media")))).toEqual({ path: preview, token: null, params: ["alt"] });

    // And it goes when its original goes: a preview left behind would still open
    // with the deleted photo's token. That includes an older photo's backfilled
    // preview while the client switch is off (as in production today).
    const older = `https://firebasestorage.googleapis.com/v0/b/rp.appspot.com/o/${encodeURIComponent("recipeprinter/photos/users/u1/99-zz.jpg")}?alt=media&token=orig-2`;
    const paths = (urls: string[]) => urls.map((url) => parsed(url).path);
    expect(paths(photoObjectsToDelete(link("alt=media&token=orig-1&previewToken=prev-1")))).toEqual([original, preview]);
    expect(paths(photoObjectsToDelete(older))).toEqual(["recipeprinter/photos/users/u1/99-zz.jpg", "recipeprinter/photos/users/u1/99-zz.preview.jpg"]);
    expect(photoObjectsToDelete("https://www.example.com/a.jpg")).toEqual(["https://www.example.com/a.jpg"]);
  });
});

