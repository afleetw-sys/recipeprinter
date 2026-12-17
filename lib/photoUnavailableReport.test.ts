import { afterEach, describe, expect, it, vi } from "vitest";

const tracked = vi.hoisted(() => [] as { name: string; props: unknown }[]);
vi.mock("@/lib/analytics", () => ({ track: (name: string, props: unknown) => tracked.push({ name, props }) }));

import { classifyPhotoUrl, reportUnavailablePhoto, resetUnavailablePhotoReports } from "@/lib/photoUnavailableReport";

afterEach(() => {
  tracked.length = 0;
  resetUnavailablePhotoReports();
  vi.unstubAllGlobals();
});

describe("classifyPhotoUrl", () => {
  it.each([
    ["blob:https://www.recipeprinter.com/1b2c", { kind: "phone_only" }],
    ["data:image/jpeg;base64,AAAA", { kind: "inline" }],
    [
      "https://firebasestorage.googleapis.com/v0/b/x.appspot.com/o/recipeprinter%2Fphotos%2Fusers%2Fu1%2Fa.jpg?alt=media&token=t",
      { kind: "our_storage" },
    ],
    ["https://storage.googleapis.com/x.appspot.com/recipeprinter/photos/a.jpg", { kind: "our_storage" }],
    ["https://x.firebasestorage.app/o/a.jpg", { kind: "our_storage" }],
    ["https://Images.Example-Recipes.com/2024/pie.jpg?w=800", { kind: "website", host: "images.example-recipes.com" }],
    ["/images/pie.jpg", { kind: "other" }],
    ["ftp://example.com/pie.jpg", { kind: "other" }],
  ])("%s", (url, expected) => {
    expect(classifyPhotoUrl(url)).toEqual(expected);
  });
});

describe("reportUnavailablePhoto", () => {
  it("reports each link once, never its path, caps a page, and stays quiet offline", () => {
    reportUnavailablePhoto("https://site.example/private/name.jpg");
    reportUnavailablePhoto("https://site.example/private/name.jpg");
    expect(tracked).toEqual([{ name: "photo_unavailable", props: { kind: "website", host: "site.example" } }]);

    for (let i = 0; i < 20; i += 1) reportUnavailablePhoto(`blob:https://www.recipeprinter.com/${i}`);
    expect(tracked).toHaveLength(10);

    resetUnavailablePhotoReports();
    tracked.length = 0;
    vi.stubGlobal("navigator", { onLine: false });
    reportUnavailablePhoto("blob:https://www.recipeprinter.com/x");
    expect(tracked).toHaveLength(0);
  });
});
