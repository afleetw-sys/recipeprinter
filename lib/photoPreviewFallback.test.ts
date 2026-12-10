// @vitest-environment jsdom
/* A miniature may ask for a photo's small preview (lib/photoPreview), but a
 * preview that's missing or fails must never cost the cook the photo: the
 * image goes back to the original. And with the backfill switch off (every
 * build before it, and any rollback), an older photo is never sent to a
 * preview at all. Amelia asked for this to be covered permanently (2026-12-09). */
import { afterEach, describe, expect, it, vi } from "vitest";

const url = (path: string) =>
  `https://firebasestorage.googleapis.com/v0/b/cookpilot-bbecb.firebasestorage.app/o/${encodeURIComponent(path)}?alt=media&token=t`;
const OLD = url("recipeprinter/photos/users/u1/1700000000000-ab.jpg");
const NEW = url("recipeprinter/photos/users/u1/1765000000000-cd.p.jpg");
const ADOPTED = url("recipeprinter/photos/users/u1/adopted/p1/xyz.jpg");
const ANON = url("recipeprinter/photos/anonymous/a1/1-ab.jpg");
const PNG = url("recipeprinter/photos/users/u1/odd.png");

async function load(flag: string | undefined) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_PHOTO_PREVIEWS_BACKFILLED", flag ?? "");
  return import("@/lib/photoPreview");
}
afterEach(() => vi.unstubAllEnvs());

describe("photo preview fallback", () => {
  it("flag off (production today, and every older build): an old photo is never sent to a preview", async () => {
    const m = await load(undefined);
    for (const u of [OLD, ADOPTED, ANON, PNG]) expect(m.previewSrc("preview", u)).toBeUndefined();
    expect(m.previewSrc("preview", NEW)).toContain(encodeURIComponent(".p.preview.jpg"));
  });

  it("flag on: old photo asks for its preview; a failed preview falls back to the original, once per visit", async () => {
    const m = await load("1");
    for (const original of [OLD, ADOPTED, NEW]) {
      const preview = m.previewSrc("preview", original)!;
      expect(preview).toContain(encodeURIComponent(".preview.jpg"));
      const img = document.createElement("img");
      img.setAttribute("src", preview);
      expect(m.fallBackFromPreview(img, original)).toBe(true); // the image's onError, on the preview
      expect(img.getAttribute("src")).toBe(original);
      expect(m.previewSrc("preview", original)).toBeUndefined(); // not asked again this visit
      expect(m.fallBackFromPreview(img, original)).toBe(false); // an error on the ORIGINAL is a real failure
    }
    // Never a preview for anonymous, non-jpg, or full-size pages.
    expect(m.previewSrc("preview", ANON)).toBeUndefined();
    expect(m.previewSrc("preview", PNG)).toBeUndefined();
    expect(m.previewSrc(false, OLD)).toBeUndefined();
  });
});
