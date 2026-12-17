import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";
import { __resetRateLimitsForTest } from "@/lib/server/rateLimit";

/**
 * The status read behind a cookbook export whose wait was cut short (a phone
 * page hidden mid-render, 2026-12-16), and the id that ties the two together.
 */

const access = vi.hoisted(() => ({ signedIn: true }));
vi.mock("@/lib/server/cookbookAccess", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/server/cookbookAccess")>()),
  cookbookAccessConfigured: () => true,
  checkIdToken: async () => (access.signedIn ? { ok: true, uid: "cook" } : { ok: false, kind: "invalid" }),
  mayDownloadCookbook: async () => true,
}));

const EXPORT_ID = "0b6f7c1e-3d0a-4c55-9a51-2f3c4b5d6e7f";

function renderer(answer: { status: number; body?: unknown }) {
  const calls: { url: string; headers: Headers }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL, init?: RequestInit) => {
      calls.push({ url: String(url), headers: new Headers(init?.headers) });
      return new Response(answer.body === undefined ? "" : JSON.stringify(answer.body), { status: answer.status });
    }),
  );
  return calls;
}

function statusRequest(exportId = EXPORT_ID) {
  return new Request(`http://localhost/api/cookbook-pdf?exportId=${exportId}`, {
    headers: { authorization: "Bearer token" },
  });
}

beforeEach(() => {
  vi.stubEnv("RECIPEPRINTER_PDF_URL", "https://renderer.example/render");
  vi.stubEnv("RECIPEPRINTER_PDF_AUTH", "secret");
  __resetRateLimitsForTest();
  access.signedIn = true;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("reading back an export by its id", () => {
  it("passes on each state the renderer records, and nothing else", async () => {
    const cases: [{ status: number; body?: unknown }, unknown][] = [
      [{ status: 404 }, { state: "missing" }],
      [{ status: 200, body: { state: "rendering" } }, { state: "rendering" }],
      [
        { status: 200, body: { state: "done", downloadUrl: "https://storage.example/a.pdf", pageCount: 359, extra: 1 } },
        { state: "done", downloadUrl: "https://storage.example/a.pdf", pageCount: 359 },
      ],
      [{ status: 200, body: { state: "failed", status: 500, detail: "Chromium text" } }, { state: "failed" }],
    ];
    for (const [answer, expected] of cases) {
      const calls = renderer(answer);
      const response = await GET(statusRequest());
      expect(response.status).toBe(200);
      const body = (await response.json()) as Record<string, unknown>;
      expect(body).toMatchObject(expected as Record<string, unknown>);
      expect(body).not.toHaveProperty("detail");
      expect(new URL(calls[0].url).searchParams.get("status")).toBe(EXPORT_ID);
      expect(calls[0].headers.get("authorization")).toBe("secret");
    }

    // A failed render's copy is ours, chosen by the renderer's status.
    renderer({ status: 200, body: { state: "failed", status: 422 } });
    const photos = (await (await GET(statusRequest())).json()) as { error: string };
    renderer({ status: 200, body: { state: "failed", status: 500 } });
    const other = (await (await GET(statusRequest())).json()) as { error: string };
    expect(photos.error).not.toBe(other.error);

    // A renderer that can't answer is not "missing": the page keeps asking.
    renderer({ status: 405 });
    expect((await GET(statusRequest())).status).toBe(502);
  });

  it("answers only a signed-in caller with a well-formed id, before asking the renderer", async () => {
    const calls = renderer({ status: 200, body: { state: "rendering" } });
    expect((await GET(statusRequest("not-an-id"))).status).toBe(400);
    access.signedIn = false;
    expect((await GET(statusRequest())).status).toBe(401);
    expect(calls).toHaveLength(0);
  });

  it("renders under the page's export id, so that id can be read back", async () => {
    const calls = renderer({ status: 200, body: { downloadUrl: "https://storage.example/a.pdf", pageCount: 2 } });
    const post = (exportId: string) =>
      POST(
        new Request("http://localhost/api/cookbook-pdf", {
          method: "POST",
          headers: { authorization: "Bearer token", "x-export-id": exportId },
          body: JSON.stringify({ project: { id: "book-1" }, preset: "us-letter" }),
        }),
      );
    expect((await post(EXPORT_ID)).status).toBe(200);
    expect(calls[0].headers.get("x-recipeprinter-request-id")).toBe(EXPORT_ID);
    // Anything else never reaches the renderer as an id.
    await post("../../photos");
    expect(calls[1].headers.get("x-recipeprinter-request-id")).toMatch(/^[0-9a-f-]{36}$/);
    expect(calls[1].headers.get("x-recipeprinter-request-id")).not.toBe(EXPORT_ID);
  });
});
