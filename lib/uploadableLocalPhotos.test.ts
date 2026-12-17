import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/firebase/client", () => ({ firebaseConfigured: () => true, getFirebaseAuth: () => ({ currentUser: null }) }));

afterEach(() => vi.unstubAllGlobals());

// What the photo retry (lib/photoUploadRetry) waits on: photos this page can
// upload. A link another device made reads as nothing here, and counting it
// would retry saves that can never succeed.
describe("uploadableLocalPhotosIn", () => {
  it("counts readable phone-only and inline photos, not dead links or Storage photos", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.includes("live")) return new Response(new Blob(["jpeg"]));
        throw new TypeError("Load failed");
      }),
    );
    const { uploadableLocalPhotosIn } = await import("@/lib/photoStorage");
    const book = {
      items: [
        { recipe: { image: "blob:https://www.recipeprinter.com/live-1" } },
        { recipe: { image: "blob:https://www.recipeprinter.com/dead-from-phone" } },
        { recipe: { image: "https://firebasestorage.googleapis.com/v0/b/x/o/a.jpg" } },
        { recipe: { image: "data:image/jpeg;base64,AAAA" } },
      ],
      meta: { cover: { imageUrl: "blob:https://www.recipeprinter.com/live-1", gridImages: ["blob:https://www.recipeprinter.com/live-2"] } },
    };
    expect(await uploadableLocalPhotosIn(book)).toBe(3);
    expect(await uploadableLocalPhotosIn({ items: [{ recipe: { image: "https://site.example/a.jpg" } }] })).toBe(0);
  });
});
