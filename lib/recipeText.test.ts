import { describe, expect, test } from "vitest";
import { recipeLinesToText, recipeToText } from "@/lib/recipeText";
import type { Recipe } from "@/types/recipe";

const enchiladas: Recipe = {
  title: "Ranch Chicken Enchiladas",
  totalTime: "45 minutes",
  servings: 6,
  ovenTemp: "350°F",
  sourceUrl: "https://www.example.com/enchiladas?utm_source=pinterest",
  ingredients: [
    { raw: "2 cups shredded chicken", section: "Filling" },
    { raw: "1 cup ranch dressing", section: "Filling" },
    { raw: "8 tortillas", section: "To assemble" },
  ],
  instructions: [
    { step: 1, text: "Heat the oven." },
    { step: 2, text: "   " },
    { step: 3, text: "Fill and roll the tortillas." },
    { step: 4, text: "Drizzle with ranch and enjoy!" },
  ],
  note: "# Make ahead\nAssemble the night before.",
};

describe("recipeToText", () => {
  test("writes the card's parts in order, with sections, numbered steps and the cleaned link", () => {
    const text = recipeToText(enchiladas);
    const lines = text.split("\n");
    expect(lines[0]).toBe("Ranch Chicken Enchiladas");
    // Facts on one line, each with its label.
    expect(lines[1]).toMatch(/45.*·.*6.*·.*350°F/);
    // Sections head their own rows; the emptied step takes no number.
    expect(text).toContain("Filling\n• 2 cups shredded chicken\n• 1 cup ranch dressing\n\nTo assemble\n• 8 tortillas");
    expect(text).toContain("1. Heat the oven.\n2. Fill and roll the tortillas.\n3. Drizzle with ranch and enjoy!");
    expect(text).toContain("Make ahead\nAssemble the night before.");
    expect(text).not.toContain("#");
    expect(text.endsWith("https://www.example.com/enchiladas")).toBe(true);
    // Ingredients, then steps, then notes.
    expect(text.indexOf("8 tortillas")).toBeLessThan(text.indexOf("Heat the oven"));
    expect(text.indexOf("enjoy!")).toBeLessThan(text.indexOf("Make ahead"));
  });

  test("follows each list's style, and a removed heading stays removed", () => {
    for (const [ingredientList, stepList, ingredientPrefix, stepPrefix] of [
      [undefined, undefined, "• ", "1. "],
      ["number", "bullet", "1. ", "• "],
      ["none", "none", "", ""],
    ] as const) {
      const text = recipeToText({ ...enchiladas, ingredientList, stepList, stepsHeading: "" });
      expect(text).toContain(`\n${ingredientPrefix}2 cups shredded chicken`);
      expect(text).toContain(`\n${stepPrefix}Heat the oven.`);
      expect(text).not.toMatch(/\n(Steps|Instructions|Directions|Method)\n/i);
    }
  });

  test("leaves out what the card leaves out: empty fields, write-in blanks, a non-web source", () => {
    const text = recipeToText({
      title: "",
      totalTime: " ",
      sourceUrl: "Grandma's card box",
      ingredients: [{ raw: "1 egg" }, { raw: "" }],
      instructions: [],
    });
    // A title-less recipe prints "Untitled recipe", and the blank time adds no line under it.
    expect(text.split("\n\n")[0]).toBe("Untitled recipe");
    expect(text).toContain("• 1 egg");
    expect(text).not.toContain("Grandma");
    expect(text).not.toMatch(/\n\s*\n\s*\n/);
    expect(text).not.toMatch(/•\s*$/m);
  });
});

describe("recipeLinesToText", () => {
  test("copies just the dragged lines, numbered as the card numbers them", () => {
    const text = recipeLinesToText(enchiladas, [
      { kind: "ingredientSection", index: 2 },
      { kind: "ingredient", index: 2 },
      { kind: "step", index: 2 },
      { kind: "step", index: 3 },
    ]);
    expect(text).toBe("To assemble\n• 8 tortillas\n\n2. Fill and roll the tortillas.\n3. Drizzle with ranch and enjoy!");
  });

  test("skips emptied rows rather than copying blanks", () => {
    expect(recipeLinesToText(enchiladas, [
      { kind: "step", index: 0 },
      { kind: "step", index: 1 },
      { kind: "step", index: 2 },
    ])).toBe("1. Heat the oven.\n2. Fill and roll the tortillas.");
  });
});
