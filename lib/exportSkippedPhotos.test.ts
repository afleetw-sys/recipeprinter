import { describe, expect, it } from "vitest";
import { cardPhotoUrls, skippedPhotosMessage, withoutUnavailablePhotos } from "@/lib/exportSkippedPhotos";
import type { PrintProject, QueueItem } from "@/types/recipe";

function card(id: string, title: string, image?: string): QueueItem {
  return { id, recipe: { title, image } } as unknown as QueueItem;
}

function deck(...items: QueueItem[]): PrintProject {
  return {
    id: "card-export",
    kind: "printProject",
    createdAt: 0,
    updatedAt: 0,
    sections: [{ id: "cards", title: "", items }],
    settings: {},
  } as unknown as PrintProject;
}

const blocked = "https://blocked.example/taco.webp";
const fine = "https://fine.example/soup.jpg";

describe("withoutUnavailablePhotos", () => {
  it("takes only the unloadable photos off, and names those recipes", () => {
    const { project, skippedTitles } = withoutUnavailablePhotos(
      deck(card("a", "Potato Taco Bowl", blocked), card("b", "Soup", fine), card("c", "Toast")),
      new Set([blocked]),
    );
    const images = project.sections[0].items.map((item) => item.recipe?.image);
    expect(images).toEqual([undefined, fine, undefined]);
    expect(skippedTitles).toEqual(["Potato Taco Bowl"]);
  });

  it("names every recipe sharing a blocked photo", () => {
    const { skippedTitles } = withoutUnavailablePhotos(
      deck(card("a", "One", blocked), card("b", "  ", blocked)),
      new Set([blocked]),
    );
    expect(skippedTitles).toEqual(["One", "Untitled recipe"]);
  });

  it("leaves the deck it was given untouched", () => {
    const original = deck(card("a", "One", blocked));
    withoutUnavailablePhotos(original, new Set([blocked]));
    expect(original.sections[0].items[0].recipe?.image).toBe(blocked);
  });
});

describe("cardPhotoUrls", () => {
  it("lists each drawn photo once", () => {
    expect(cardPhotoUrls(deck(card("a", "A", fine), card("b", "B", fine), card("c", "C")))).toEqual([fine]);
  });
});

describe("skippedPhotosMessage", () => {
  it("says nothing when every photo loaded", () => {
    expect(skippedPhotosMessage([])).toBeNull();
  });

  it("names one recipe, and never blames the connection", () => {
    const message = skippedPhotosMessage(["Potato Taco Bowl"]);
    expect(message).toContain("Potato Taco Bowl");
    expect(message).not.toMatch(/connection/i);
  });

  it("names three and counts the rest", () => {
    expect(skippedPhotosMessage(["A", "B", "C", "D", "E"])).toBe(
      "5 cards downloaded without their photos because their websites wouldn't let us load them: A, B, C and 2 more. Replace those photos to include them.",
    );
  });
});
