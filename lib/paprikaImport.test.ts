import { gzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  PaprikaImportError,
  adaptPaprikaRecipe,
  normalizeFractions,
  paprikaQueueItem,
  readPaprikaArchive,
} from "@/lib/paprikaImport";
import { bookRecipeImage } from "@/lib/bookPhotos";

/* Nobody on this project has a Paprika subscription, so these tests are the
   verification: they build REAL archives — actual ZIP containers holding
   actual gzip members — and read them back through the same path a dropped
   file takes. Every variant the format is known to appear in gets a case. */

const encoder = new TextEncoder();

interface PaprikaRecord {
  uid?: string;
  name?: string;
  ingredients?: string;
  directions?: string;
  [key: string]: unknown;
}

function record(overrides: PaprikaRecord = {}): PaprikaRecord {
  return {
    uid: "11111111-2222-3333-4444-555555555555",
    name: "Borscht",
    ingredients: "2 beets\n1 onion",
    directions: "Simmer the beets.\nAdd the onion.",
    ...overrides,
  };
}

function json(value: unknown): Uint8Array {
  return encoder.encode(JSON.stringify(value));
}

/** The normal case: a ZIP whose entries are each gzipped JSON. */
function gzippedArchive(...records: PaprikaRecord[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  records.forEach((entry, index) => {
    files[`${entry.name ?? index}.paprikarecipe`] = gzipSync(json(entry));
  });
  return zipSync(files);
}

/** The variant: a ZIP whose entries are plain, uncompressed JSON. */
function plainArchive(...records: PaprikaRecord[]): Uint8Array {
  const files: Record<string, Uint8Array> = {};
  records.forEach((entry, index) => {
    files[`${entry.name ?? index}.paprikarecipe`] = json(entry);
  });
  return zipSync(files);
}

describe("readPaprikaArchive", () => {
  it("reads a zip of gzipped entries, the format Paprika normally exports", async () => {
    const library = await readPaprikaArchive(
      gzippedArchive(record(), record({ uid: "b", name: "Kasha" })),
      "My Recipes.paprikarecipes",
    );
    expect(library.fileName).toBe("My Recipes.paprikarecipes");
    expect(library.entries.map((entry) => entry.recipe.title)).toEqual(["Borscht", "Kasha"]);
    expect(library.entries[0].queueId).toBe("paprika:11111111-2222-3333-4444-555555555555");
  });

  it("reads a zip whose entries were stored as plain JSON", async () => {
    const library = await readPaprikaArchive(plainArchive(record()), "export.paprikarecipes");
    expect(library.entries.map((entry) => entry.recipe.title)).toEqual(["Borscht"]);
  });

  it("reads a bare gzipped single recipe, which is what a one-recipe export can be", async () => {
    const library = await readPaprikaArchive(gzipSync(json(record())), "Borscht.paprikarecipe");
    expect(library.entries).toHaveLength(1);
    expect(library.entries[0].recipe.title).toBe("Borscht");
  });

  it("reads a bare JSON file", async () => {
    const library = await readPaprikaArchive(json(record()), "Borscht.json");
    expect(library.entries).toHaveLength(1);
  });

  it("reads a document holding an array of recipes", async () => {
    const library = await readPaprikaArchive(
      gzipSync(json([record(), record({ uid: "b", name: "Kasha" })])),
      "all.paprikarecipes",
    );
    expect(library.entries.map((entry) => entry.recipe.title)).toEqual(["Borscht", "Kasha"]);
  });

  it("skips the non-recipe entries an archive carries without sinking the import", async () => {
    const files: Record<string, Uint8Array> = {
      "recipe.paprikarecipe": gzipSync(json(record())),
      "categories.paprikarecipe": gzipSync(json({ uid: "c", name: "Weeknights" })),
      "junk.paprikarecipe": encoder.encode("not json at all"),
    };
    const library = await readPaprikaArchive(zipSync(files), "export.paprikarecipes");
    expect(library.entries).toHaveLength(1);
    expect(library.skipped).toBe(2);
  });

  it("ignores the metadata folder a Mac archiver adds", async () => {
    const files: Record<string, Uint8Array> = {
      "recipe.paprikarecipe": gzipSync(json(record())),
      "__MACOSX/._recipe.paprikarecipe": encoder.encode("resource fork"),
    };
    const library = await readPaprikaArchive(zipSync(files), "export.paprikarecipes");
    expect(library.entries).toHaveLength(1);
    expect(library.skipped).toBe(0);
  });

  it("refuses an entry that claims to decompress past the cap", async () => {
    // A gzip member whose ISIZE trailer claims ~4GB. The bytes are honest;
    // the claim is what a decompression bomb lies with, and it's what we check
    // before handing anything to the inflater.
    const bomb = gzipSync(json(record()));
    bomb.set([0xff, 0xff, 0xff, 0xff], bomb.length - 4);
    await expect(readPaprikaArchive(bomb, "bomb.paprikarecipes")).rejects.toMatchObject({
      code: "too_large",
    });
  });

  it("says so plainly when the file isn't an export we can read", async () => {
    await expect(
      readPaprikaArchive(encoder.encode("this is a PDF, really"), "notes.pdf"),
    ).rejects.toBeInstanceOf(PaprikaImportError);
    await expect(readPaprikaArchive(new Uint8Array(0), "empty")).rejects.toBeInstanceOf(
      PaprikaImportError,
    );
  });

  it("says something different when the file opened but held no recipes", async () => {
    const library = readPaprikaArchive(gzipSync(json({ uid: "c", name: "Weeknights" })), "x");
    await expect(library).rejects.toThrow(/didn't find any recipes/);
  });

  it("gives a recipe with no uid a stable id, so re-opening the file can't double-add it", async () => {
    const noUid = record({ uid: undefined });
    const first = await readPaprikaArchive(gzippedArchive(noUid), "a.paprikarecipes");
    const second = await readPaprikaArchive(gzippedArchive(noUid), "a.paprikarecipes");
    expect(first.entries[0].queueId).toBe(second.entries[0].queueId);
  });

  it("decodes an embedded photo to a blob, and survives one that's corrupt", async () => {
    const withPhoto = record({ photo_data: Buffer.from("jpeg-bytes").toString("base64") });
    const broken = record({ uid: "b", name: "Kasha", photo_data: "%%%not base64%%%" });
    const library = await readPaprikaArchive(
      gzippedArchive(withPhoto, broken),
      "export.paprikarecipes",
    );
    expect(library.entries[0].photo?.size).toBe("jpeg-bytes".length);
    expect(library.entries[1].photo).toBeUndefined();
    expect(library.entries[1].recipe.title).toBe("Kasha");
  });
});

describe("adaptPaprikaRecipe", () => {
  it("splits the free-text ingredient and direction blocks into lines", () => {
    const recipe = adaptPaprikaRecipe(record());
    expect(recipe?.ingredients.map((ingredient) => ingredient.raw)).toEqual(["2 beets", "1 onion"]);
    expect(recipe?.instructions).toEqual([
      { step: 1, text: "Simmer the beets.", section: undefined },
      { step: 2, text: "Add the onion.", section: undefined },
    ]);
  });

  it("turns a colon heading into the section label the card already groups by", () => {
    const recipe = adaptPaprikaRecipe(
      record({
        ingredients: "For the soup:\n2 beets\n\nFor the topping:\n1 cup sour cream",
        directions: "For the soup:\nSimmer the beets.",
      }),
    );
    expect(recipe?.ingredients.map((ingredient) => ingredient.section)).toEqual([
      "For the soup",
      "For the topping",
    ]);
    expect(recipe?.instructions[0].section).toBe("For the soup");
  });

  it("leaves a long line ending in a colon as content, not a heading", () => {
    const long = `Heat the oven and prepare every one of the following things at once:`;
    const recipe = adaptPaprikaRecipe(record({ directions: long }));
    expect(recipe?.instructions[0].text).toBe(long);
  });

  it("handles CRLF endings and blank lines", () => {
    const recipe = adaptPaprikaRecipe(record({ ingredients: "2 beets\r\n\r\n1 onion\r\n" }));
    expect(recipe?.ingredients.map((ingredient) => ingredient.raw)).toEqual(["2 beets", "1 onion"]);
  });

  it("normalizes vulgar fractions the way every other import does", () => {
    const recipe = adaptPaprikaRecipe(record({ ingredients: "½ cup dill\n1½ cups broth" }));
    expect(recipe?.ingredients.map((ingredient) => ingredient.raw)).toEqual([
      "1/2 cup dill",
      "1 1/2 cups broth",
    ]);
  });

  it("drops a hand-written step number so the card doesn't print it twice", () => {
    const recipe = adaptPaprikaRecipe(record({ directions: "1. Simmer.\n2) Serve.\nStep 3: Eat." }));
    expect(recipe?.instructions.map((instruction) => instruction.text)).toEqual([
      "Simmer.",
      "Serve.",
      "Eat.",
    ]);
  });

  // A Paprika recipe written as a list printed its dashes: "- Slice French
  // bread" (Amelia, 2026-11-29). Every list mark a cook might type, on steps
  // and ingredients alike; a minus that belongs to the text stays.
  it("drops a list bullet so the card doesn't print it", () => {
    const marks = ["-", "–", "—", "•", "*", "·", "+"];
    const recipe = adaptPaprikaRecipe(
      record({
        ingredients: marks.map((mark) => `${mark} 2 beets`).join("\n") + "\n-1 cup water",
        directions: marks.map((mark) => `${mark} Simmer.`).join("\n") + "\n  -  Serve.",
      }),
    );
    expect(recipe?.ingredients.map((ingredient) => ingredient.raw)).toEqual([...marks.map(() => "2 beets"), "-1 cup water"]);
    expect(recipe?.instructions.map((instruction) => instruction.text)).toEqual([...marks.map(() => "Simmer."), "Serve."]);
  });

  it("keeps category names as tags and drops category ids", () => {
    const named = adaptPaprikaRecipe(record({ categories: ["Soups", "Weeknight"] }));
    expect(named?.tags).toEqual(["Soups", "Weeknight"]);
    const ids = adaptPaprikaRecipe(
      record({ categories: ["8B4C2E5A-1111-2222-3333-444444444444"] }),
    );
    expect(ids?.tags).toBeUndefined();
  });

  it("accepts a recipe with only ingredients, and one with only directions", () => {
    expect(adaptPaprikaRecipe(record({ directions: "" }))?.ingredients).toHaveLength(2);
    expect(adaptPaprikaRecipe(record({ ingredients: "" }))?.instructions).toHaveLength(2);
    expect(adaptPaprikaRecipe(record({ ingredients: "", directions: "" }))).toBeNull();
  });

  it("carries the source through, and falls back to the hostname for its name", () => {
    const named = adaptPaprikaRecipe(record({ source: "Grandma", source_url: "https://x.example/r" }));
    expect(named?.sourceName).toBe("Grandma");
    const unnamed = adaptPaprikaRecipe(record({ source_url: "https://www.x.example/r" }));
    expect(unnamed?.sourceName).toBe("x.example");
  });

  it("keeps the cook's notes as their own note, never as the website description", () => {
    const recipe = adaptPaprikaRecipe(record({ notes: "Freezes well." }));
    expect(recipe?.note).toBe("Freezes well.");
    expect(recipe?.description).toBeUndefined();
  });

  it("drops a description saved from a website, and keeps one the cook wrote", () => {
    const fromSite = adaptPaprikaRecipe(
      record({ description: "The best borscht on the internet!", source_url: "https://x.example/r" }),
    );
    expect(fromSite?.description).toBeUndefined();
    expect(adaptPaprikaRecipe(record({ description: "A beet soup." }))?.description).toBe("A beet soup.");
  });

  it("titles an untitled recipe rather than dropping it", () => {
    expect(adaptPaprikaRecipe(record({ name: undefined }))?.title).toBe("Untitled recipe");
  });
});

// A customer's Paprika file (2026-12-05): its categories, contributor names,
// photos and Paprika's own text formatting didn't come through. Each test
// below is one of those.
describe("what a Paprika file holds reaches the printed recipe", () => {
  it("puts the categories in the printed Category field, and keeps them for search", () => {
    const one = adaptPaprikaRecipe(record({ categories: ["Soups"] }));
    expect(one?.category).toBe("Soups");
    const two = adaptPaprikaRecipe(record({ categories: ["Soups", "Weeknight"] }));
    expect(two?.category).toBe("Soups, Weeknight");
    expect(two?.tags).toEqual(["Soups", "Weeknight"]);
    const ids = adaptPaprikaRecipe(record({ categories: ["8B4C2E5A-1111-2222-3333-444444444444"] }));
    expect(ids?.category).toBeUndefined();
    expect(adaptPaprikaRecipe(record())?.category).toBeUndefined();
  });

  it("puts a typed source in the printed Source field, but not a website's name", () => {
    // Typed by the cook, no link: who the recipe came from.
    expect(adaptPaprikaRecipe(record({ source: "Aunt Ruth" }))?.contributor).toBe("Aunt Ruth");
    // Saved from a website: the source is the site, and the link prints instead.
    expect(adaptPaprikaRecipe(record({ source: "Allrecipes", source_url: "https://allrecipes.com/r" }))?.contributor).toBeUndefined();
    // A site's name with no link is still a site, not a person.
    for (const site of ["allrecipes.com", "www.bonappetit.com", "https://x.example/r"]) {
      expect(adaptPaprikaRecipe(record({ source: site }))?.contributor).toBeUndefined();
    }
  });

  it("finds a photo when the main one is missing: the photos list, then the website's photo", async () => {
    const jpeg = (text: string) => Buffer.from(text).toString("base64");
    const library = await readPaprikaArchive(
      gzippedArchive(
        record({ uid: "main", name: "Main", photo_data: jpeg("main"), photos: [{ name: "Step", data: jpeg("extra") }] }),
        record({ uid: "list", name: "List", photos: [{ name: "Empty" }, { name: "Batter", data: jpeg("batter") }] }),
        record({ uid: "web", name: "Web", image_url: "https://x.example/pie.jpg" }),
        record({ uid: "none", name: "None" }),
      ),
      "export.paprikarecipes",
    );
    const [main, list, web, none] = library.entries;
    expect(main.photo?.size).toBe("main".length);
    expect(list.photo?.size).toBe("batter".length);
    expect(web.photo).toBeUndefined();
    expect(web.recipe.image).toBe("https://x.example/pie.jpg");
    expect(none.photo).toBeUndefined();
    expect(none.recipe.image).toBeUndefined();

    // The website's photo is the website's: a book of the cook's own photos
    // holds it back until "Use website photos" is on. The file's own photo
    // shows either way.
    const webItem = paprikaQueueItem(web);
    expect(bookRecipeImage(webItem, undefined, true, false)).toBeUndefined();
    expect(bookRecipeImage(webItem, undefined, true, true)).toBe("https://x.example/pie.jpg");
    const ownItem = paprikaQueueItem(list, { id: "p1", url: "blob:own" });
    expect(bookRecipeImage(ownItem, undefined, true, false)).toBe("blob:own");
  });

  it("reads Paprika's formatting instead of printing it as typed", () => {
    const recipe = adaptPaprikaRecipe(
      record({
        ingredients: [
          "# Crust",
          "1 cup flour",
          "## Filling",
          "3 eggs, see [recipe:Lemon Curd]",
          "[photo:Eggs]",
          "Filling:",
          "__1 cup__ sugar",
        ].join("\n"),
        directions: [
          "# For the crust",
          "Mix the flour. [photo:Mixing the Batter]",
          "Bake as on [Smitten Kitchen](https://smittenkitchen.com/pie).",
          "Stir in the oat_milk and _gently_ fold.",
        ].join("\n"),
        notes: "# Storage\nKeeps [three days](https://x.example). [photo:Jar]",
      }),
    );
    expect(recipe?.ingredients.map((line) => [line.section, line.raw])).toEqual([
      ["Crust", "1 cup flour"],
      ["Filling", "3 eggs, see Lemon Curd"],
      ["Filling", "**1 cup** sugar"],
    ]);
    expect(recipe?.instructions.map((step) => [step.section, step.text])).toEqual([
      ["For the crust", "Mix the flour."],
      ["For the crust", "Bake as on Smitten Kitchen."],
      ["For the crust", "Stir in the oat_milk and *gently* fold."],
    ]);
    expect(recipe?.note).toBe("**Storage**\nKeeps three days.");
  });
});

// Cindy (2026-12-08) writes her own Paprika files with a `contributor` key and
// tested one recipe six ways, each of Contributor, Source, Description and URL
// filled or blank. No Contributor ever arrived, and whenever the URL was
// filled, Source and Description were dropped too: a hand-written record was
// read as a website save. Every combination of the four, each field she filled
// lands where she wrote it.
describe("a hand-written record keeps every field it fills, with or without a link", () => {
  it("Contributor, Source, Description and URL in every combination", () => {
    const filled = {
      contributor: "Grandma Jo",
      source: "Our church cookbook, 1987, page 42, the Wednesday supper section",
      description: "The one everybody asks for at Christmas.",
      source_url: "https://example.com/fudge",
    };
    const keys = Object.keys(filled) as Array<keyof typeof filled>;
    for (let mask = 0; mask < 1 << keys.length; mask++) {
      const fields = Object.fromEntries(keys.map((key, i) => [key, mask & (1 << i) ? filled[key] : ""]));
      const recipe = adaptPaprikaRecipe(record(fields));
      const label = keys.filter((_, i) => mask & (1 << i)).join("+") || "none";
      expect(recipe?.contributedBy, label).toBe(fields.contributor || undefined);
      expect(recipe?.contributor, label).toBe(fields.source || undefined);
      expect(recipe?.description, label).toBe(fields.description || undefined);
      expect(recipe?.sourceUrl, label).toBe(fields.source_url || undefined);
    }
  });
});

describe("normalizeFractions", () => {
  // The exact paste that lost three of its nine ingredients in production.
  it("rewrites the glyphs that were being discarded", () => {
    expect(normalizeFractions("¼ cup red wine or balsamic dressing")).toBe(
      "1/4 cup red wine or balsamic dressing",
    );
    expect(normalizeFractions("½ lemon juice")).toBe("1/2 lemon juice");
  });

  // Running these together would multiply the amount by more than twenty.
  it("keeps a whole number apart from its fraction", () => {
    expect(normalizeFractions("1½ cups flour")).toBe("1 1/2 cups flour");
    expect(normalizeFractions("2 ¾ tsp salt")).toBe("2 3/4 tsp salt");
  });

  it("never reaches across a line break for its whole number", () => {
    // "Serves 4" above "½ cup olive oil" came out as "Serves 4 1/2 cup olive
    // oil": one line, read as a yield, and the olive oil was gone from a card
    // that reported success.
    for (const lineBreak of ["\n", "\r\n", "\n\n", "\u2028"]) {
      for (const glyph of ["\u00bd", "\u2153", "\u00be", "\u215b"]) {
        const lines = normalizeFractions(`Serves 4${lineBreak}${glyph} cup olive oil`).split(lineBreak);
        expect(lines[0]).toBe("Serves 4");
        expect(lines[lines.length - 1]).toMatch(/^\d\/\d cup olive oil$/);
      }
    }
  });

  it("handles the fraction slash", () => {
    expect(normalizeFractions("1⁄2 cup sugar")).toBe("1/2 cup sugar");
  });

  it("leaves ASCII fractions and ordinary text alone", () => {
    expect(normalizeFractions("1/2 cup olive oil")).toBe("1/2 cup olive oil");
    expect(normalizeFractions("Salt/pepper to taste")).toBe("Salt/pepper to taste");
  });

  it("covers every glyph it claims to", () => {
    for (const glyph of ["½", "⅓", "⅔", "¼", "¾", "⅕", "⅙", "⅛", "⅜", "⅝", "⅞"]) {
      expect(normalizeFractions(`${glyph} cup`)).toMatch(/^\d+\/\d+ cup$/);
    }
  });
});
