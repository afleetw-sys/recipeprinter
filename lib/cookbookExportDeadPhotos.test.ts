import { afterEach, describe, expect, it, vi } from "vitest";
import { prepareCookbookPages } from "@/lib/cookbookPdfExport";
import type { PrintProject } from "@/types/recipe";

/* A cook's cookbook would not export at all (PostHog replay, 2026-12-16):
 * "We couldn't prepare 5 photos for export", on every press, across reloads.
 * Her saved book held five `blob:` URLs minted by an earlier visit. A `blob:`
 * URL dies with the document that made it, so reading one fails ("TypeError:
 * Load failed" on iPhone Safari), the upload keeps the local copy, and the
 * export refused the whole book over photos that no longer exist anywhere.
 * Retrying can never fix that. A dead link is a photo already gone: the
 * export leaves it out, wherever in the book it sits. A photo this page CAN
 * read but could not upload once refused the book instead; the same cook then
 * had five of those refused on every press (2026-12-17), so it is left out
 * and counted too (see lib/cookbookPdfExport.test.ts "photos that won't upload"). */

vi.mock("@/lib/firebase/client", () => ({ getFirebaseAuth: () => ({ currentUser: null }) }));
vi.mock("@/lib/cookbookUnlocks", () => ({ cookbookBoughtHereRecently: () => false }));
vi.mock("@/lib/firebase/refreshCredentials", () => ({ refreshCredentials: async () => {} }));
vi.mock("@/lib/photoStorage", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/photoStorage")>()),
  hasAccountSession: () => true,
  // Every upload fails, as it did for her: the sweep keeps each local copy.
  materializeProjectPhotos: async (photos: unknown) => ({ photos }),
}));

afterEach(() => {
  vi.unstubAllGlobals();
});

const REMOTE = "https://firebasestorage.example/kept.jpg";
const LIVE = "blob:https://www.recipeprinter.com/live-photo";
const dead = (name: string) => `blob:https://www.recipeprinter.com/dead-${name}`;

/** A dead `blob:` URL fails to read; a live one reads; the route renders. */
function stubNetwork(requests: string[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      if (url.startsWith("blob:")) {
        if (url === LIVE) return new Response(new Blob(["jpeg"], { type: "image/jpeg" }));
        throw new TypeError("Load failed");
      }
      requests.push(String(init?.body));
      return new Response(JSON.stringify({ downloadUrl: "https://storage.example/book.pdf", pageCount: 40 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
}

function book(extra: string[] = []): PrintProject {
  return {
    id: "book-1",
    kind: "cookbook",
    settings: {},
    cover: { title: "Family Table", imageUrl: dead("cover"), gridImages: [REMOTE, dead("cover-grid"), ...extra] },
    dedication: { pageImageUrl: dead("dedication") },
    sections: [
      {
        id: "s1",
        name: "Soups",
        cardGridImages: [dead("chapter-collage"), REMOTE],
        items: [{ id: "i1", status: "done", recipe: { title: "Soup", image: dead("recipe") } }],
      },
    ],
    itemPlacements: { i1: { photoHistory: [dead("history"), REMOTE] } },
    stashedCookbook: { sections: [], cover: { imageUrl: dead("stash-cover") } },
  } as unknown as PrintProject;
}

describe("exporting a book that holds photo links from an earlier visit", () => {
  it("leaves the dead links out wherever they are, and a readable photo it could not upload", async () => {
    const requests: string[] = [];
    stubNetwork(requests);

    const pages = await prepareCookbookPages(book(), "us-letter", "book.pdf");
    expect(requests).toHaveLength(1);
    expect(requests[0]).not.toContain("blob:");
    // Photos that were never local are all still there.
    expect(requests[0]!.split(REMOTE).length - 1).toBe(3);
    expect(pages.project.sections[0]!.items[0]!.recipe?.image).toBeUndefined();

    const withLive = await prepareCookbookPages(book([LIVE]), "us-letter", "book.pdf");
    expect(requests).toHaveLength(2);
    expect(requests[1]).not.toContain("blob:");
    expect(withLive.skippedPhotos?.count).toBe(1);
  });
});
