import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";
import { MAX_WEBSITE_PHOTO_BYTES } from "@/lib/imageSniff";
import { __resetRateLimitsForTest } from "@/lib/server/rateLimit";

/* The server half of copying a website's photo into the cook's own Storage.
 * It fetches any address a signed-in cook's book holds, so what it refuses is
 * the point: no sign-in, a private address (even by redirect), anything that
 * isn't a raster image, and anything over the cap. */

const access = vi.hoisted(() => ({ signedIn: true }));
vi.mock("@/lib/server/cookbookAccess", () => ({
  bearerToken: (request: Request) => request.headers.get("authorization")?.replace(/^Bearer /, "") || null,
  checkIdToken: async () => (access.signedIn ? { ok: true, uid: "cook" } : { ok: false, kind: "invalid" }),
}));
vi.mock("@/lib/server/publicUrl", () => ({
  publicHttpUrlProblem: async (url: URL) => (url.hostname.endsWith(".internal") ? "private" : null),
}));

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 2, 3]);
type Answer = { status: number; body?: BodyInit; headers?: Record<string, string> };

function site(answers: Record<string, Answer>) {
  const fetched: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string | URL) => {
      fetched.push(String(url));
      const answer = answers[String(url)] ?? { status: 404 };
      return new Response(answer.body ?? null, { status: answer.status, headers: answer.headers });
    }),
  );
  return fetched;
}

const ask = (url: string, token: string | null = "token") =>
  POST(
    new Request("http://localhost/api/website-photo", {
      method: "POST",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ url }),
    }),
  );

beforeEach(() => {
  access.signedIn = true;
  __resetRateLimitsForTest();
});
afterEach(() => vi.unstubAllGlobals());

describe("/api/website-photo", () => {
  it("hands back a public image, through a redirect, typed from its bytes", async () => {
    site({
      "https://site.example/pie.jpg": { status: 301, headers: { location: "https://cdn.example/pie" } },
      "https://cdn.example/pie": { status: 200, body: JPEG, headers: { "content-type": "application/octet-stream" } },
    });
    const response = await ask("https://site.example/pie.jpg");
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/jpeg");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(JPEG);
  });

  it("refuses without a sign-in, a private address, a page, an SVG, and an oversized file", async () => {
    const fetched = site({
      "https://site.example/page": { status: 200, body: "<!doctype html><html>" },
      "https://site.example/a.svg": { status: 200, body: '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>' },
      "https://site.example/huge.jpg": {
        status: 200,
        body: JPEG,
        headers: { "content-length": String(MAX_WEBSITE_PHOTO_BYTES + 1) },
      },
      "https://site.example/hop": { status: 302, headers: { location: "http://metadata.internal/secret" } },
    });

    expect((await ask("https://site.example/pie.jpg", null)).status).toBe(401);
    access.signedIn = false;
    expect((await ask("https://site.example/pie.jpg")).status).toBe(401);
    access.signedIn = true;
    expect(fetched).toEqual([]);

    expect((await ask("http://metadata.internal/secret")).status).toBe(422);
    expect((await ask("https://site.example/hop")).status).toBe(422);
    expect(fetched).not.toContain("http://metadata.internal/secret");

    expect((await ask("https://site.example/page")).status).toBe(422);
    expect((await ask("https://site.example/a.svg")).status).toBe(422);
    expect((await ask("https://site.example/huge.jpg")).status).toBe(413);
    expect((await ask("not a url")).status).toBe(400);
  });
});
