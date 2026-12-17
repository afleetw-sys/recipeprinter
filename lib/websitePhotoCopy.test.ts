// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import {
  copiedRecipePhotos,
  copyWebsitePhotosPass,
  isWebsitePhotoUrl,
  WEBSITE_PHOTOS_PER_PASS,
  websitePhotosToCopy,
} from "@/lib/websitePhotoCopy";
import type { QueueItem } from "@/types/recipe";

afterEach(() => localStorage.clear());

const item = (id: string, image?: string) => ({ id, recipe: { title: id, image } }) as unknown as QueueItem;

describe("isWebsitePhotoUrl", () => {
  it.each([
    ["https://www.example-recipes.com/pie.jpg", true],
    ["http://images.site.example/a.png", true],
    ["https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg", false],
    ["https://storage.googleapis.com/x/a.jpg", false],
    ["https://x.firebasestorage.app/a.jpg", false],
    ["https://www.recipeprinter.com/images/a.jpg", false],
    ["/images/a.jpg", false],
    ["blob:https://www.recipeprinter.com/1", false],
    ["data:image/jpeg;base64,AAAA", false],
    [undefined, false],
  ])("%s → %s", (url, expected) => {
    expect(isWebsitePhotoUrl(url)).toBe(expected);
  });
});

describe("copying a book's website photos", () => {
  /** A site that hands over `good`, refuses `blocked`, and a server that is busy for `busy`. */
  function server(): typeof fetch {
    return (async (_input: RequestInfo | URL, init?: RequestInit) => {
      const { url } = JSON.parse(String(init?.body)) as { url: string };
      if (url.includes("blocked")) return new Response("{}", { status: 502 });
      if (url.includes("busy")) return new Response("{}", { status: 429 });
      return new Response(new Blob(["jpeg"], { type: "image/jpeg" }));
    }) as typeof fetch;
  }
  const deps = () => ({
    idToken: async () => "token",
    fetch: server(),
    store: async () => `https://firebasestorage.googleapis.com/copy-${Math.random().toString(36).slice(2)}`,
  });

  it("copies each distinct photo once, points every recipe using it at the copy, and stops asking for refused ones", async () => {
    const items = [
      item("a", "https://site.example/pie.jpg"),
      item("b", "https://site.example/pie.jpg"),
      item("c", "https://site.example/blocked.jpg"),
      item("d", "https://site.example/busy.jpg"),
      item("e", "https://firebasestorage.googleapis.com/v0/b/x/o/mine.jpg"),
      item("f"),
    ];
    const pass = await copyWebsitePhotosPass(items, deps());
    expect(Array.from(pass.copied.keys())).toEqual(["https://site.example/pie.jpg"]);
    expect(pass.refused).toEqual(["https://site.example/blocked.jpg"]);

    const byItem = copiedRecipePhotos(items, pass.copied);
    expect(Array.from(byItem.keys())).toEqual(["a", "b"]);
    expect(byItem.get("a")).toBe(byItem.get("b"));

    // The site's refusal is remembered; our own busy answer is tried again.
    expect(websitePhotosToCopy(items)).toEqual(["https://site.example/pie.jpg", "https://site.example/busy.jpg"]);
    // A week later the refused one is tried again.
    expect(websitePhotosToCopy(items, Date.now() + 8 * 24 * 60 * 60 * 1000)).toContain("https://site.example/blocked.jpg");
  });

  it("copies at most one pass's worth at a time, and nothing without a sign-in", async () => {
    const items = Array.from({ length: WEBSITE_PHOTOS_PER_PASS + 5 }, (_, i) => item(`r${i}`, `https://site.example/${i}.jpg`));
    expect((await copyWebsitePhotosPass(items, deps())).copied.size).toBe(WEBSITE_PHOTOS_PER_PASS);
    const signedOut = await copyWebsitePhotosPass(items, { ...deps(), idToken: async () => null });
    expect(signedOut.copied.size).toBe(0);
    expect(signedOut.refused).toEqual([]);
  });
});
