import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cookbookExportFailure,
  cookbookPdfFileName,
  coverWrapProject,
  prepareCookbookCover,
  prepareCookbookPages,
  trimSizeLabel,
} from "@/lib/cookbookPdfExport";
import { getCookbookPreset } from "@/lib/cookbookPresets";

// Signed out unless a test signs someone in.
const session = vi.hoisted(() => ({ user: null as null | { getIdToken: () => Promise<string> } }));
vi.mock("@/lib/firebase/client", () => ({ getFirebaseAuth: () => ({ currentUser: session.user }) }));
const boughtHere = vi.hoisted(() => ({ recently: false }));
vi.mock("@/lib/cookbookUnlocks", () => ({ cookbookBoughtHereRecently: () => boughtHere.recently }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
  session.user = null;
  boughtHere.recently = false;
});

describe("trimSizeLabel", () => {
  it("names the physical page size, dropping a trailing .0", () => {
    expect(trimSizeLabel(getCookbookPreset("us-letter"))).toBe("8.5x11");
    expect(trimSizeLabel(getCookbookPreset("hardcover-8x10"))).toBe("8x10");
  });
});

describe("cookbookPdfFileName", () => {
  it("carries the trim size, so a print shop's size question is answerable", () => {
    expect(cookbookPdfFileName("Our Favorite Recipes", "us-letter")).toBe(
      "Our-Favorite-Recipes-Standard-8.5x11.pdf",
    );
    expect(cookbookPdfFileName("Our Favorite Recipes", "hardcover-8x10")).toBe(
      "Our-Favorite-Recipes-Hardcover-8x10.pdf",
    );
  });

  it("still distinguishes the two formats of the same book", () => {
    const a = cookbookPdfFileName("Family Table", "us-letter");
    const b = cookbookPdfFileName("Family Table", "hardcover-8x10");
    expect(a).not.toBe(b);
  });

  it("falls back to a usable name when the book is untitled", () => {
    expect(cookbookPdfFileName(undefined, "us-letter")).toBe("Cookbook-Standard-8.5x11.pdf");
    expect(cookbookPdfFileName("   ", "us-letter")).toBe("Cookbook-Standard-8.5x11.pdf");
    // Punctuation-only titles slug to nothing and must not yield "-Standard-8.5x11.pdf".
    expect(cookbookPdfFileName("!!!", "us-letter")).toBe("Cookbook-Standard-8.5x11.pdf");
  });
});

describe("coverWrapProject", () => {
  const book = {
    id: "book-1",
    kind: "cookbook",
    revision: 3,
    ownerUid: "user-1",
    title: "Family Favorites",
    cover: { title: "Family Favorites", blurb: "ours" },
    backCover: { title: "The End" },
    dedication: { title: "For Nan" },
    frontMatter: { tocTitle: "Contents" },
    settings: { template: "bistro", cookbookMode: true },
    sections: [
      { id: "s1", title: "Mains", items: [{ id: "r1", recipe: { title: "Soup", ingredients: [{ raw: "2 cups flour" }] } }] },
    ],
    itemPlacements: { r1: { pageLayout: "image-spread" } },
    stashedCookbook: { cover: { title: "Set aside" }, sections: [], itemPlacements: {} },
    createdAt: 1,
    updatedAt: 2,
  } as unknown as import("@/types/recipe").PrintProject;

  it("drops the recipes, which the wrap never draws", () => {
    const wrap = coverWrapProject(book);
    expect(wrap.sections).toEqual([]);
    expect(wrap.itemPlacements).toBeUndefined();
    expect(wrap.stashedCookbook).toBeUndefined();
    // The whole point: a hardcover stops uploading every recipe a second time.
    expect(JSON.stringify(wrap)).not.toContain("2 cups flour");
  });

  it("keeps everything the wrap actually reads", () => {
    const wrap = coverWrapProject(book);
    // CoverWrapDocument reads exactly these; the route reads `id`.
    expect(wrap.cover).toEqual(book.cover);
    expect(wrap.backCover).toEqual(book.backCover);
    expect(wrap.settings.template).toBe("bistro");
    expect(wrap.id).toBe("book-1");
  });

  it("is subtractive, so a field added to the wrap later still travels", () => {
    const wrap = coverWrapProject(book);
    // An allowlist would have dropped these the day someone used them.
    expect(wrap.dedication).toEqual(book.dedication);
    expect(wrap.frontMatter).toEqual(book.frontMatter);
    expect(wrap.title).toBe("Family Favorites");
  });

  it("leaves the original book untouched", () => {
    coverWrapProject(book);
    expect(book.sections).toHaveLength(1);
    expect(book.itemPlacements).toBeDefined();
  });
});

describe("cover-only retry", () => {
  it("requests only the cover from an already prepared interior", async () => {
    const requests: Array<Record<string, unknown>> = [];
    // The route hands back {downloadUrl, pageCount} JSON, not the PDF bytes
    // (a large hardcover interior can exceed what a single HTTP response may
    // carry) — the browser's own download manager fetches the file straight
    // from that URL later, via a real click, never through this code path.
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(
          JSON.stringify({ downloadUrl: "https://storage.example/cover.pdf", pageCount: 1 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    const project = {
      id: "book-1",
      cover: { title: "Family Table" },
      sections: [{ id: "s1", title: "Mains", items: [{ id: "r1", recipe: { title: "Soup" } }] }],
      settings: { template: "classic" },
    } as unknown as import("@/types/recipe").PrintProject;
    const cover = await prepareCookbookCover({
      project,
      preset: "hardcover-8x10",
      file: { name: "pages.pdf", downloadUrl: "https://storage.example/pages.pdf", role: "pages" },
      pageCount: 128,
    });

    expect(requests).toHaveLength(1);
    expect(requests[0]?.mode).toBe("cover-wrap");
    expect((requests[0]?.project as { sections: unknown[] }).sections).toEqual([]);
    expect(cover?.role).toBe("cover");
    expect(cover?.downloadUrl).toBe("https://storage.example/cover.pdf");
  });
});

describe("one-file export (no print service)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.doUnmock("@/lib/photoStorage");
  });
  // The photo sweep loads Firebase Storage; these books have no photos.
  vi.doMock("@/lib/photoStorage", () => ({
    materializeProjectPhotos: async (photos: unknown) => ({ photos }),
    collectProjectPhotoUrls: async () => [],
    dropDeadLocalPhotos: async (book: unknown) => book,
    mapProjectPhotoUrls: async (book: unknown) => book,
    localPhotoFailureReason: () => undefined,
    hasAccountSession: () => true,
  }));

  it("asks the renderer to keep the covers and makes no separate cover", async () => {
    const requests: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(
          JSON.stringify({ downloadUrl: "https://storage.example/book.pdf", pageCount: 40 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    const project = {
      id: "book-1",
      cover: { title: "Family Table" },
      sections: [],
      settings: { template: "classic" },
    } as unknown as import("@/types/recipe").PrintProject;

    const pages = await prepareCookbookPages(project, "hardcover-8x10", "book.pdf", undefined, "standard", true);
    expect(requests[0]?.coversInline).toBe(true);
    expect(pages.coversInline).toBe(true);
    expect(await prepareCookbookCover(pages)).toBeNull();
    expect(requests).toHaveLength(1);
  });

  it("never sends the flag for a format that already has its covers inside", async () => {
    const requests: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(
          JSON.stringify({ downloadUrl: "https://storage.example/book.pdf", pageCount: 40 }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );
    const project = { id: "b", sections: [], settings: {} } as unknown as import("@/types/recipe").PrintProject;
    const pages = await prepareCookbookPages(project, "us-letter", "book.pdf", undefined, "standard", true);
    expect(requests[0]?.coversInline).toBeUndefined();
    expect(pages.coversInline).toBe(false);
  });
});

describe("cookbook_export_failed classification", () => {
  const pages = {
    project: {
      id: "book-1",
      cover: { title: "Family Table" },
      sections: [],
      settings: { template: "classic" },
    } as unknown as import("@/types/recipe").PrintProject,
    preset: "hardcover-8x10" as const,
    file: { name: "pages.pdf", downloadUrl: "https://storage.example/pages.pdf", role: "pages" as const },
    pageCount: 128,
  };

  function routeAnswers(status: number, body: unknown) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })),
    );
  }

  async function failureOf(run: () => Promise<unknown>) {
    try {
      await run();
    } catch (error) {
      return cookbookExportFailure(error);
    }
    throw new Error("expected the export to fail");
  }

  it("a renderer failure behind the route is `server`, with the status", async () => {
    routeAnswers(502, { error: "The cookbook renderer didn't respond." });
    expect(await failureOf(() => prepareCookbookCover(pages))).toEqual({ stage: "server", status: 502 });
  });

  it("being asked to sign in is `sign_in`, which alerts can leave out", async () => {
    routeAnswers(401, { error: "Sign in to export.", needsAuth: true, needsAccount: true });
    expect(await failureOf(() => prepareCookbookCover(pages))).toEqual({ stage: "sign_in", status: 401 });
  });

  it("an OK answer with no download URL is `invalid_response`", async () => {
    routeAnswers(200, { pageCount: 1 });
    expect(await failureOf(() => prepareCookbookCover(pages))).toEqual({ stage: "invalid_response", status: 200 });
  });

  it("a request that never reaches the route is `unexpected`", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => {
      throw new TypeError("Failed to fetch");
    }));
    expect(await failureOf(() => prepareCookbookCover(pages))).toEqual({ stage: "unexpected", errorName: "TypeError" });
  });
});

// A customer bought a book and pressed Download 15 seconds later, before
// RevenueCat's webhook had written the unlock the route checks. The route said
// it couldn't find the book, with a Sign in button that opens nothing for
// someone already signed in; they pressed it eight times (PostHog replay,
// 2026-12-05). A retry 25 seconds later worked.
describe("export straight after buying", () => {
  const pages = {
    project: { id: "book-1", sections: [], settings: {} } as unknown as import("@/types/recipe").PrintProject,
    preset: "hardcover-8x10" as const,
    file: { name: "pages.pdf", downloadUrl: "https://storage.example/pages.pdf", role: "pages" as const },
    pageCount: 128,
  };
  const notFound = { error: "We couldn't find this cookbook on your account.", needsAuth: true, needsAccount: false };

  function routeRefusesThenServes(refusals: number) {
    let calls = 0;
    const fetchMock = vi.fn(async () => {
      calls += 1;
      return calls <= refusals
        ? new Response(JSON.stringify(notFound), { status: 403 })
        : new Response(JSON.stringify({ downloadUrl: "https://storage.example/cover.pdf", pageCount: 1 }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("waits for the unlock to land, and never offers a signed-in cook a sign-in", async () => {
    vi.useFakeTimers();
    session.user = { getIdToken: async () => "token" };

    // Bought on this device a moment ago: the refusal is the webhook still on its way.
    boughtHere.recently = true;
    const fetchMock = routeRefusesThenServes(3);
    const waited = prepareCookbookCover(pages);
    await vi.runAllTimersAsync();
    await expect(waited).resolves.toMatchObject({ downloadUrl: "https://storage.example/cover.pdf" });
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // Not bought here (another email, say): one ask, and no dead Sign in button.
    boughtHere.recently = false;
    routeRefusesThenServes(Infinity);
    const refused = prepareCookbookCover(pages).catch((error: unknown) => error);
    await vi.runAllTimersAsync();
    expect(await refused).toMatchObject({ needsAuth: false, status: 403 });
  });
});

// Maggie's 248-photo book took three minutes to render. Nine seconds out of
// Safari dropped the page's connection (iOS suspends a hidden page), so the
// page said the export failed while the renderer went on to finish the book,
// a file nobody was left to collect (PostHog replay + renderer logs,
// 2026-12-16). Whatever drops the wait, the page now asks after the export
// by its id and collects the finished file.
describe("a dropped connection while the book renders", () => {
  const pages = {
    project: { id: "book-1", sections: [], settings: {} } as unknown as import("@/types/recipe").PrintProject,
    preset: "hardcover-8x10" as const,
    file: { name: "pages.pdf", downloadUrl: "https://storage.example/pages.pdf", role: "pages" as const },
    pageCount: 128,
  };
  const done = { state: "done", downloadUrl: "https://storage.example/cover.pdf", pageCount: 1 };

  type Answer = "drop" | { status: number; body: unknown };
  /** The route as the page sees it: each POST and each status read answered in turn. */
  function route(posts: Answer[], statuses: Answer[]) {
    const sent = { posts: [] as string[], statuses: [] as string[] };
    const reply = (answer: Answer | undefined) => {
      if (!answer || answer === "drop") throw new TypeError("Load failed");
      return new Response(JSON.stringify(answer.body), { status: answer.status });
    };
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if ((init?.method ?? "GET") === "POST") {
          sent.posts.push(new Headers(init?.headers).get("x-export-id") ?? "");
          return reply(posts.shift());
        }
        sent.statuses.push(new URL(url, "https://app.example").searchParams.get("exportId") ?? "");
        return reply(statuses.shift());
      }),
    );
    return sent;
  }

  async function run() {
    const result = prepareCookbookCover(pages).then(
      (value) => ({ value }),
      (error: unknown) => ({ error }),
    );
    await vi.runAllTimersAsync();
    return result;
  }

  it("collects the finished book by its export id, whatever cut the wait short", async () => {
    vi.useFakeTimers();
    session.user = { getIdToken: async () => "token" };
    const rendering = { status: 200, body: { state: "rendering" } };

    // The connection drops (the page was hidden), and the book finishes later.
    let sent = route(["drop"], [rendering, "drop", { status: 200, body: done }]);
    expect(await run()).toMatchObject({ value: { downloadUrl: done.downloadUrl } });
    expect(sent.posts).toHaveLength(1);
    expect(sent.posts[0]).toMatch(/^[0-9a-f-]{36}$/);
    expect(new Set(sent.statuses)).toEqual(new Set([sent.posts[0]]));

    // The route gave up waiting (504) while the renderer carried on.
    sent = route([{ status: 504, body: { error: "Too long." } }], [rendering, { status: 200, body: done }]);
    expect(await run()).toMatchObject({ value: { downloadUrl: done.downloadUrl } });
    expect(sent.posts).toHaveLength(1);

    // The request never arrived: it is sent once more, under the same id.
    const missing = { status: 200, body: { state: "missing" } };
    sent = route(
      ["drop", { status: 200, body: { downloadUrl: done.downloadUrl, pageCount: 1 } }],
      Array.from({ length: 20 }, () => missing),
    );
    expect(await run()).toMatchObject({ value: { downloadUrl: done.downloadUrl } });
    expect(sent.posts).toHaveLength(2);
    expect(sent.posts[1]).toBe(sent.posts[0]);
  });

  it("says so when the render failed or the connection never comes back", async () => {
    vi.useFakeTimers();
    session.user = { getIdToken: async () => "token" };

    route(["drop"], [{ status: 200, body: { state: "failed", error: "The cookbook couldn't be rendered." } }]);
    const failed = await run();
    expect("error" in failed && cookbookExportFailure(failed.error)).toEqual({ stage: "server" });

    route(["drop"], []);
    const lost = await run();
    expect("error" in lost && cookbookExportFailure(lost.error)).toEqual({ stage: "connection" });
  });
});

// 2026-12-17: a cook's 248-photo book refused to export, on every press, with
// "We couldn't prepare 5 photos for export. Check your connection and try
// again." The same five photos failed to upload each time, so no press could
// ever work. A photo that cannot leave the browser now leaves the book instead:
// the cookbook downloads without it, and the cook is told which recipes lost
// one. Covers every place a photo sits (a recipe's photo, cover art, a
// collage), and both kinds of local photo (`blob:` and `data:`).
describe("photos that won't upload", () => {
  afterEach(() => {
    vi.doUnmock("@/lib/photoStorage");
    vi.doUnmock("@/lib/firebase/refreshCredentials");
  });

  it("are left out of the book rather than stopping the export, and named", async () => {
    const actual = await vi.importActual<typeof import("@/lib/photoStorage")>("@/lib/photoStorage");
    vi.doMock("@/lib/firebase/refreshCredentials", () => ({ refreshCredentials: async () => undefined }));
    // Every upload is refused: the sweep hands back what it was given, which
    // is what `materializeOrKeep` does when Storage says no.
    vi.doMock("@/lib/photoStorage", () => ({
      materializeProjectPhotos: async (photos: unknown) => ({ photos }),
      collectProjectPhotoUrls: actual.collectProjectPhotoUrls,
      mapProjectPhotoUrls: actual.mapProjectPhotoUrls,
      dropDeadLocalPhotos: async (book: unknown) => book,
      hasAccountSession: () => true,
      localPhotoFailureReason: () => "storage/unauthorized",
    }));
    const requests: Record<string, unknown>[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_url: string, init?: RequestInit) => {
        requests.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
        return new Response(JSON.stringify({ downloadUrl: "https://storage.example/book.pdf", pageCount: 40 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }),
    );
    const project = {
      id: "book-1",
      cover: { title: "Family Table", imageUrl: "data:image/jpeg;base64,AAAA", gridImages: ["blob:grid", "https://cdn.example/g.jpg"] },
      sections: [
        {
          id: "s1",
          title: "Mains",
          items: [
            { id: "r1", recipe: { title: "Pie", image: "blob:pie" } },
            { id: "r2", recipe: { title: "Soup", image: "https://cdn.example/soup.jpg" } },
            { id: "r3", recipe: { title: "Stew", image: "data:image/png;base64,BBBB" } },
          ],
        },
      ],
      settings: { template: "classic" },
    } as unknown as import("@/types/recipe").PrintProject;

    const pages = await prepareCookbookPages(project, "us-letter", "book.pdf");

    const sent = JSON.stringify(requests[0]?.project);
    expect(sent).not.toMatch(/blob:|data:/);
    expect(sent).toContain("https://cdn.example/soup.jpg");
    expect(sent).toContain("https://cdn.example/g.jpg");
    expect(pages.skippedPhotos).toEqual({ count: 4, recipeTitles: ["Pie", "Stew"], reasons: ["storage/unauthorized"] });
  });
});
