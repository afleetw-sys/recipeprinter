import { describe, expect, it } from "vitest";
import { checkBundle, routeSizes } from "./bundle-budget-rules.mjs";

const rules = {
  ceilings: { "/print/page": 535, "/projects/page": 310 },
  defaultCeiling: 260,
  jumpKb: 3,
  allowedJumps: {},
};
const failing = (result) => result.failures.map((f) => `${f.route} ${f.kind}`);

describe("checkBundle", () => {
  it("lets ordinary growth through, however close production was to a round number", () => {
    // PR 664: production /projects at 284.36, the fix added 0.24. The old
    // budget (measured + 1 kB, rounded) failed it; growth this size passes.
    const result = checkBundle({
      sizes: { "/projects/page": 284.6, "/print/page": 509.9 },
      baseline: { "/projects/page": 284.36, "/print/page": 508.2 },
      ...rules,
    });
    expect(failing(result)).toEqual([]);
    expect(result.rows.find((r) => r.route === "/projects/page").delta).toBeCloseTo(0.24);
  });

  it("fails a pull request that adds more than the jump limit to one page, and only that page", () => {
    const result = checkBundle({
      sizes: { "/print/page": 512, "/projects/page": 285 },
      baseline: { "/print/page": 508.9, "/projects/page": 284.5 },
      ...rules,
    });
    expect(failing(result)).toEqual(["/print/page jump"]);
  });

  it("allows a jump only for the branch it was granted to", () => {
    const input = {
      sizes: { "/print/page": 515 },
      baseline: { "/print/page": 508 },
      ...rules,
      allowedJumps: { "claude/big-feature": "the reason" },
    };
    expect(failing(checkBundle({ ...input, branch: "claude/big-feature" }))).toEqual([]);
    expect(failing(checkBundle({ ...input, branch: "claude/other" }))).toEqual(["/print/page jump"]);
  });

  it("holds every page to its ceiling, with or without production's sizes to compare", () => {
    for (const baseline of [null, { "/print/page": 534, "/terms/page": 258 }]) {
      const result = checkBundle({
        sizes: { "/print/page": 535.4, "/terms/page": 261, "/projects/page": 300 },
        baseline,
        ...rules,
      });
      expect(failing(result).sort(), JSON.stringify(baseline)).toEqual(["/print/page ceiling", "/terms/page ceiling"]);
    }
  });

  it("does not hold a new page, or one production lacks, to the jump limit", () => {
    const result = checkBundle({
      sizes: { "/brand-new/page": 250 },
      baseline: { "/print/page": 508 },
      ...rules,
    });
    expect(failing(result)).toEqual([]);
    expect(result.rows[0].delta).toBeNull();
  });

  it("never fails a page for getting smaller", () => {
    const result = checkBundle({
      sizes: { "/print/page": 470 },
      baseline: { "/print/page": 508 },
      ...rules,
    });
    expect(failing(result)).toEqual([]);
  });
});

describe("routeSizes", () => {
  it("counts each page's scripts plus the shared layout's, once each, in kB", () => {
    const pages = {
      "/layout": ["shared.js", "shared.css"],
      "/print/page": ["shared.js", "print.js"],
      "/_not-a-page": ["x.js"],
    };
    const bytes = { "shared.js": 2048, "print.js": 1024 };
    expect(routeSizes(pages, (file) => bytes[file])).toEqual({ "/print/page": 3 });
  });
});
