import { describe, expect, it } from "vitest";
import { linkedOfferMessage } from "@/lib/linkedOfferMessage";
import type { QueueItem } from "@/types/recipe";

/* Which project the updates toast names. */

const items = ["Pie", "Bread"].map((title, index) => ({ id: `r${index}`, recipe: { title } }) as QueueItem);
const offer = (index: number, from: string | null) => ({ itemId: `r${index}`, fields: { servings: 6 }, from });
const names = { book: "Family Cookbook", cards: "Pie", several: "Pie + 2 more" };

describe("linkedOfferMessage", () => {
  it.each([
    ["a named project", [offer(0, "book")], "Family Cookbook"],
    ["cards that only have a recipe's name", [offer(0, "cards"), offer(1, "cards")], "your recipe cards"],
    ["several such cards", [offer(0, "several")], "your recipe cards"],
    ["a project with no name to give", [offer(0, null)], "another project"],
    ["more than one project", [offer(0, "book"), offer(1, "cards")], "other projects"],
  ])("says %s", (_name, offers, where) => {
    expect(linkedOfferMessage(offers, items, names)).toContain(` in ${where}.`);
  });

  it("says nothing with nothing to offer", () => {
    expect(linkedOfferMessage([], items, names)).toBeNull();
  });
});
