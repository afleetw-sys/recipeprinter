import { describe, expect, it } from "vitest";
import {
  DEFAULT_PRINTED_WORDS,
  normalizeBookHeadings,
  recipeHeading,
  withBookHeading,
  withBookHeadingShown,
  PRINTED_WORD_KINDS,
  normalizeBookWords,
  recipeCardWords,
  recipeLabel,
  withBookWord,
  withBookWordShown,
  withRecipeLabel,
} from "@/lib/recipeHeadings";
import type { Recipe } from "@/types/recipe";

/* The book's printed words (lib/recipeHeadings.ts `BookWords`): stored on
 * the book as `printedWords`, absent on every book saved before 2026-12-21. */

const recipe = (extra: Partial<Recipe> = {}): Recipe =>
  ({ title: "Pea soup", ingredients: ["Peas"], instructions: ["Simmer"], ...extra }) as Recipe;

describe("stored printed words", () => {
  it("an older book, with none stored, prints every default as before", () => {
    expect(normalizeBookWords(undefined)).toBeUndefined();
    const words = recipeCardWords("en", normalizeBookWords(undefined));
    expect([words.onBack, words.nextPage, words.continued]).toEqual(["on back", "next page", "continued"]);
    // Still translated per recipe.
    expect(recipeCardWords("fr", undefined).onBack).toBe("au verso");
    for (const kind of ["time", "servings", "oven", "contributedBy", "contributor", "category"] as const) {
      expect(recipeLabel(recipe(), kind, undefined)).toBe(DEFAULT_PRINTED_WORDS[kind]);
    }
  });

  it("reads known words and removals, and drops anything else", () => {
    expect(
      normalizeBookWords({ onBack: "  over  ", continued: "", servings: "Makes", nope: "x", time: 4, category: null }),
    ).toEqual({ onBack: "over", continued: "", servings: "Makes" });
    expect(normalizeBookWords("on back")).toBeUndefined();
    expect(normalizeBookWords({ onBack: "   " })).toBeUndefined();
    expect(normalizeBookWords({ onBack: "x".repeat(200) })?.onBack).toHaveLength(60);
  });
});

describe("the book's words on a recipe", () => {
  it("replace the default in every language, and a removed word brackets nothing", () => {
    const book = { onBack: "over", continued: "" };
    for (const language of ["en", "fr", "ja", undefined]) {
      const words = recipeCardWords(language, book);
      expect(words.onBack).toBe("over");
      expect(words.note(words.continued)).toBe("");
    }
    // Words the book left alone stay translated.
    expect(recipeCardWords("fr", book).nextPage).toBe("page suivante");
  });

  it("a recipe's own label wins over the book's, and the book's over ours", () => {
    const book = { servings: "Makes", category: "" };
    expect(recipeLabel(recipe(), "servings", book)).toBe("Makes");
    expect(recipeLabel(recipe(), "category", book)).toBe("");
    expect(recipeLabel(recipe({ labels: { servings: "Feeds" } }), "servings", book)).toBe("Feeds");
    expect(recipeLabel(recipe({ labels: { category: "Course" } }), "category", book)).toBe("Course");
    expect(recipeLabel(recipe(), "oven", book)).toBe("Oven");
  });

  it("typing the book's label back on a recipe follows the book again", () => {
    const book = { servings: "Makes" };
    const own = withRecipeLabel(recipe(), "servings", "Feeds", book);
    expect(own.labels?.servings).toBe("Feeds");
    expect(withRecipeLabel(own, "servings", "makes", book).labels).toBeUndefined();
    // Our default typed under a book word is a choice of its own.
    expect(withRecipeLabel(own, "servings", "Serves", book).labels?.servings).toBe("Serves");
  });
});

describe("setting the book's words", () => {
  it("each word: typed, back to the default, removed and shown again", () => {
    for (const kind of PRINTED_WORD_KINDS) {
      const typed = withBookWord(undefined, kind, "Mine");
      expect(typed).toEqual({ [kind]: "Mine" });
      expect(withBookWord(typed, kind, DEFAULT_PRINTED_WORDS[kind].toUpperCase())).toBeUndefined();
      expect(withBookWord(typed, kind, "  ")).toBeUndefined();
      const removed = withBookWordShown(typed, kind, false);
      expect(removed).toEqual({ [kind]: "" });
      expect(withBookWordShown(removed, kind, true)).toBeUndefined();
    }
  });

  it("one word never changes another", () => {
    const words = withBookWord({ onBack: "over", servings: "" }, "continued", "cont.");
    expect(words).toEqual({ onBack: "over", servings: "", continued: "cont." });
  });
});

describe("the book's section headings, hidden", () => {
  it("hides a heading on every recipe that hasn't its own, and brings it back", () => {
    const hidden = withBookHeadingShown({ stepsHeading: "Method" }, "stepsHeading", false);
    expect(hidden).toEqual({ stepsHeading: "" });
    expect(recipeHeading(recipe(), "stepsHeading", hidden)).toBe("");
    expect(recipeHeading(recipe({ stepsHeading: "To make" }), "stepsHeading", hidden)).toBe("To make");
    expect(withBookHeadingShown(hidden, "stepsHeading", true)).toBeUndefined();
    // Typing into a hidden heading shows it as typed.
    expect(withBookHeading(hidden, "stepsHeading", "Method")).toEqual({ stepsHeading: "Method" });
  });

  it("older books' headings read as before", () => {
    expect(normalizeBookHeadings({ stepsHeading: "Method", notesHeading: 3 })).toEqual({ stepsHeading: "Method" });
    expect(normalizeBookHeadings(undefined)).toBeUndefined();
  });
});
