import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST as parse } from "@/app/api/parse/route";
import { POST as cardExport } from "@/app/api/card-export/route";
import { __resetRateLimitsForTest } from "@/lib/server/rateLimit";

/**
 * The routes that spend money upstream (CookPilot's scraper, the PDF
 * renderer) are called only by the site's own pages. Another website must not
 * be able to make its visitors' browsers call them: each visitor would bring
 * their own IP, so the per-IP limit never binds, and the bill is ours.
 */
const fetchSpy = vi.fn();

beforeEach(() => {
  __resetRateLimitsForTest();
  fetchSpy.mockReset();
  vi.stubGlobal("fetch", fetchSpy);
  vi.stubEnv("COOKPILOT_RECIPE_PARSER_URL", "https://parser.invalid/parse");
  vi.stubEnv("RECIPEPRINTER_PARSER_SECRET", "test-secret");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const ROUTES = [
  { name: "/api/parse", handler: parse, body: { url: "not a link" } },
  { name: "/api/card-export", handler: cardExport, body: { output: "pdf" } },
];

function request(path: string, origin: string | null, body: unknown, contentType = "application/json") {
  return new Request(`http://localhost${path}`, {
    method: "POST",
    headers: {
      "content-type": contentType,
      "x-forwarded-for": "203.0.113.60",
      ...(origin === null ? {} : { origin }),
    },
    body: JSON.stringify(body),
  });
}

describe("paid routes refuse other websites", () => {
  for (const route of ROUTES) {
    it(`${route.name} answers 403 to another site and reaches nothing upstream`, async () => {
      for (const origin of ["https://evil.example", "null", "http://localhost.evil.example"]) {
        // text/plain is what a cross-site form or no-preflight fetch can send.
        const response = await route.handler(request(route.name, origin, route.body, "text/plain"));
        expect(response.status, `${route.name} from ${origin}`).toBe(403);
      }
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it(`${route.name} still serves the site itself, and callers that send no Origin`, async () => {
      for (const origin of ["http://localhost", null]) {
        const response = await route.handler(request(route.name, origin, route.body));
        expect(response.status, `${route.name} from ${origin ?? "no origin"}`).not.toBe(403);
      }
    });
  }
});
