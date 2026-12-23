import { describe, expect, it } from "vitest";
import { changedUrls } from "@/lib/server/indexNow";

const at = (path: string) => `https://www.recipeprinter.com${path}`;

describe("the pages a deploy submits to IndexNow", () => {
  it("submits new, edited and removed pages, and leaves the rest alone", () => {
    const previous = {
      [at("/same")]: "2026-12-21T10:00:00Z",
      [at("/edited-twice-in-a-day")]: "2026-12-21T10:00:00Z",
      [at("/folded-into-another")]: "2026-12-01T10:00:00Z",
    };
    const current = [
      { url: at("/same"), lastModified: "2026-12-21T10:00:00Z" },
      { url: at("/edited-twice-in-a-day"), lastModified: "2026-12-21T18:30:00Z" },
      { url: at("/new"), lastModified: "2026-12-21T18:30:00Z" },
    ];
    expect(changedUrls(previous, current).sort()).toEqual(
      [at("/edited-twice-in-a-day"), at("/folded-into-another"), at("/new")].sort(),
    );
  });
});
