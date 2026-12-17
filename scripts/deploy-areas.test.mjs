import { describe, expect, it } from "vitest";
import { checksFor } from "./deploy-areas.mjs";

describe("checksFor: which monitor checks a deploy runs", () => {
  it.each([
    [["components/seo/PaprikaToCookbook.tsx", "app/[slug]/page.tsx", "docs/voice.md"], []],
    [["lib/marketingFacts.ts", "lib/seo.ts", "public/images/cookbook-hardcover.jpg"], []],
    [["components/RecipeCardPrint.tsx"], ["export"]],
    [["lib/recipeCardLayout.ts"], ["export"]],
    [["app/export/page.tsx"], ["export"]],
    [["app/api/cookbook-pdf/route.ts"], ["export"]],
    [["public/images/christmas-linen.svg"], ["export"]],
    [["next.config.mjs"], ["signin"]],
    [["lib/firebase/startAuth.ts"], ["export", "signin"]],
    [["package-lock.json"], ["export", "signin"]],
  ])("%j runs %j", (paths, checks) => {
    expect(checksFor(paths)).toEqual(checks);
  });

  it("runs every check when the changed files can't be listed", () => {
    expect(checksFor(null)).toEqual(["export", "signin"]);
  });
});
