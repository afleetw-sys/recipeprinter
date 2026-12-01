import { describe, expect, it } from "vitest";
import { openingPageFor } from "@/lib/frontMatterPage";

const template = "classic" as const;

describe("the book's opening page", () => {
  it("takes the page from the opening-page editor", () => {
    // The bug this exists to prevent: the export read `dedication` alone, so a
    // page written here appeared in the preview and was absent from the PDF.
    const page = openingPageFor({
      frontMatter: { kind: "dedication", heading: "For Grandma", body: "Who taught us all." },
      template,
    });
    expect(page?.title).toBe("For Grandma");
    expect(page?.blurb).toBe("Who taught us all.");
  });

  it("falls back to the older dedication field", () => {
    const dedication = { title: "For Grandma", template };
    expect(openingPageFor({ dedication, template })).toBe(dedication);
  });

  it("prefers the newer field when both are set", () => {
    const page = openingPageFor({
      frontMatter: { kind: "introduction", heading: "Introduction", body: "A note." },
      dedication: { title: "Stale", template },
      template,
    });
    expect(page?.title).toBe("Introduction");
  });

  it("does not invent a heading when one was cleared on purpose", () => {
    // toggleDedication() is the only thing that creates this page, and it
    // always seeds real heading text — an empty one here can only mean the
    // cook deleted it, not "never got a chance to type one". Forcing
    // "Dedication"/"Introduction" back in was the bug: clearing the heading
    // in the editor looked like it worked and then silently reappeared,
    // because this function and coverForSide (app/print/page.tsx) both used
    // to reintroduce it independently.
    expect(
      openingPageFor({ frontMatter: { kind: "dedication", body: "No heading." }, template })?.title,
    ).toBe("");
    expect(
      openingPageFor({ frontMatter: { kind: "introduction", body: "No heading." }, template })
        ?.title,
    ).toBe("");
  });

  it("is absent when the book has none", () => {
    expect(openingPageFor({ template })).toBeUndefined();
  });

  it("stays in the book when every line on it is cleared or removed", () => {
    // Clearing the dedication's last line used to take the whole page with
    // it, and the Pages list, which still counted the page as on, offered no
    // way back. Taking a line off is not deleting the page: its trash button
    // and the Pages list do that. Every combination of emptied lines, so a
    // page with just one line left and one with none are both covered.
    const empties = [undefined, "", "  "];
    for (const heading of empties) {
      for (const body of empties) {
        for (const signature of empties) {
          const page = openingPageFor({
            frontMatter: { kind: "dedication", heading, body, signature },
            template,
          });
          expect(page, JSON.stringify({ heading, body, signature })).toBeDefined();
        }
      }
    }
  });

  it("carries the signature through, which the preview already showed", () => {
    // coverForSide (app/print/page.tsx) maps signature -> author for the live
    // preview; this function used to drop it, so the exported PDF was quietly
    // missing the closing line the cook saw on screen.
    const page = openingPageFor({
      frontMatter: { kind: "dedication", heading: "For Grandma", signature: "— The Smiths" },
      template,
    });
    expect(page?.author).toBe("— The Smiths");
  });

  it("is present for a photo alone, with no heading or body typed", () => {
    // A full-page photo replaces the words rather than needing one first —
    // see CoverFace's dedication branch.
    const page = openingPageFor({
      frontMatter: { kind: "dedication", layout: "photo", imageUrl: "https://example.com/a.jpg" },
      template,
    });
    expect(page).toBeDefined();
    expect(page?.imageUrl).toBe("https://example.com/a.jpg");
    expect(page?.layout).toBe("photo");
  });

  it("carries a collage through the same way", () => {
    const page = openingPageFor({
      frontMatter: {
        kind: "dedication",
        layout: "collage",
        gridImages: ["a.jpg", "b.jpg"],
      },
      template,
    });
    expect(page?.gridImages).toEqual(["a.jpg", "b.jpg"]);
    expect(page?.layout).toBe("collage");
  });

  // Everything the page editor stores on the opening page reaches the page the
  // deck and the export draw. "Your own image" (pageType + pageImageUrl) was
  // dropped here, so a dedication made from the cook's own image printed as
  // the theme's design instead (2026-11-29).
  it("carries every field the page editor writes", () => {
    const frontMatter = {
      kind: "dedication" as const,
      heading: "For Grandma",
      body: "Who taught us all.",
      signature: "Love, us",
      imageUrl: "a.jpg",
      gridImages: ["a.jpg", "b.jpg"],
      layout: "collage" as const,
      photoPlacement: "card" as const,
      pageType: "image" as const,
      pageImageUrl: "mine.jpg",
    };
    expect(openingPageFor({ frontMatter, template })).toMatchObject({
      title: "For Grandma",
      blurb: "Who taught us all.",
      author: "Love, us",
      imageUrl: "a.jpg",
      gridImages: ["a.jpg", "b.jpg"],
      layout: "collage",
      photoPlacement: "card",
      pageType: "image",
      pageImageUrl: "mine.jpg",
    });
  });
});
