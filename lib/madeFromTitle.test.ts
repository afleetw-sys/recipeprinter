import { describe, expect, it } from "vitest";
import { madeFromTitle } from "@/lib/project";

/* What cards made from a cookbook, and a cookbook made from cards, start out
   called: after the source's own name, and only when it has one. */

const cover = { title: "Our Favorite Recipes", template: "classic" as const };

describe("madeFromTitle", () => {
  it.each([
    ["a renamed cookbook, over its cover", { cookbookMode: true, projectTitle: "Family Cookbook", cover }, "Family Cookbook"],
    ["a cookbook by its cover", { cookbookMode: true, cover }, "Our Favorite Recipes"],
    ["named cards", { projectTitle: "Holiday Baking" }, "Holiday Baking"],
    ["a cookbook with no name", { cookbookMode: true }, null],
    ["cards nobody named", {}, null],
  ])("%s", (_name, source, name) => {
    const title = madeFromTitle(source);
    if (name === null) expect(title).toBeUndefined();
    else expect(title).toContain(name);
  });

  it("fits the longest name a project can have", () => {
    expect(madeFromTitle({ projectTitle: "x".repeat(120) })!.length).toBeLessThanOrEqual(120);
  });
});
