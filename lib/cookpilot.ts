import { readCompleteness } from "@/lib/importCompleteness";
import { formatOvenTemp } from "@/lib/ovenTemp";
import type { Recipe, RecipeIngredient, RecipeInstruction } from "@/types/recipe";
import { cleanSourceUrl } from "@/lib/sourceUrl";
import { asString, type AnyRecord } from "@/lib/jsonCoerce";
import { bestRecipeImageFrom } from "@/lib/recipeImages";
import { hostnameOf } from "@/lib/url";

/* ──────────────────────────────────────────────────────────────────────────
   CookPilot is the parsing backend. RecipePrinter never re-implements a parser;
   it calls CookPilot's Cloud Function callables and adapts the response.

   CookPilot returns its `RecipeData` shape (section-based ingredients and
   instructions). This module flattens that into RecipePrinter's print-friendly
   `Recipe`, and also tolerates an already-flat response and the image parser's
   `recipeJSON` envelope.
   ────────────────────────────────────────────────────────────────────────── */

function sectionTitle(section: AnyRecord): string | undefined {
  return (
    asString(section.title) ??
    asString(section.name) ??
    asString(section.heading) ??
    asString(section.label)
  );
}

/** Loose enough to catch "Homemade Salad Dressing" against "HOMEMADE SALAD DRESSING:". */
function sameHeading(a: string, b: string): boolean {
  const norm = (value: string) =>
    value
      .toLowerCase()
      .replace(/[:\u2013\u2014-]+\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
  return norm(a) === norm(b);
}

/**
 * A section named after the dish is not a group.
 *
 * The parser hands back one section per heading it finds, and for a recipe
 * with no internal headings that section is titled with the recipe's own name.
 * Rendered, that put the dish's name twice on the card: once as the title, and
 * again as a group heading over the first ingredient. It reads as though the
 * card is claiming a structure the cook never wrote.
 *
 * Dropping the label rather than the section: the ingredients under it are
 * real and stay exactly where they are, they just stop being "grouped" under
 * a heading that says nothing the title has not already said.
 */
function groupLabel(title: string | undefined, recipeTitle: string | undefined): string | undefined {
  if (!title) return undefined;
  if (recipeTitle && sameHeading(title, recipeTitle)) return undefined;
  return title;
}

function flattenIngredients(sections: unknown, recipeTitle?: string): RecipeIngredient[] {
  if (!Array.isArray(sections)) return [];
  const out: RecipeIngredient[] = [];
  for (const section of sections) {
    if (!section || typeof section !== "object") continue;
    const sectionNode = section as AnyRecord;
    const title = groupLabel(sectionTitle(sectionNode), recipeTitle);
    const list = sectionNode?.ingredients;
    if (!Array.isArray(list)) continue;
    for (const ing of list) {
      const i = ing as AnyRecord;
      const name = asString(i.name);
      if (!name) continue;
      const amount = asString(i.amount);
      const note = asString(i.notes) ?? asString(i.note);
      // "3 cloves" arrives as amount 3, unit cloves, name "3 cloves": the line
      // had nothing after its measure, so the measure word is the ingredient.
      const nameIsTheQuantity = sameText(name, quantityText(amount, asString(i.unit)));
      const unit = nameIsTheQuantity ? undefined : asString(i.unit);
      const ingredientName = nameIsTheQuantity ? (asString(i.unit) ?? name) : name;
      // The line as the source wrote it, list mark removed (CookPilot D4, R6):
      // "40 g de beurre fondu", not a sentence rebuilt from the parts. CookPilot
      // drops it whenever it stops matching the parts (an amount restored from
      // the page, an AI edit), so when present it is safe to print. RecipePrinter
      // never scales a recipe, so it is always at the source's scale. Answers
      // without one (an AI edit, a CookPilot older than D4) build the line.
      const line = asString(i.line)?.trim();
      out.push({
        amount,
        unit,
        name: ingredientName,
        note,
        raw: line || ingredientRawLine(amount, unit, ingredientName, note),
        section: title,
      });
    }
  }
  return out;
}

function quantityText(amount: string | undefined, unit: string | undefined): string {
  return [amount, unit].filter(Boolean).join(" ");
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * The line a card prints, and all a saved project keeps of an ingredient.
 *
 * Built from the parts, each said once. A name that already opens with its own
 * quantity ("3 cloves garlic" beside amount 3, unit cloves) is the whole line,
 * or the card read "3 cloves 3 cloves garlic". A note the source wrote in
 * brackets keeps them and needs no comma: "1 can crushed tomatoes (28 ounce)".
 */
function ingredientRawLine(
  amount: string | undefined,
  unit: string | undefined,
  name: string,
  note: string | undefined,
): string {
  const quantity = quantityText(amount, unit);
  const opensWithQuantity =
    quantity !== "" &&
    name.toLowerCase().startsWith(quantity.toLowerCase()) &&
    /^(?:\s|$)/.test(name.slice(quantity.length));
  const line = opensWithQuantity ? name : [quantity, name].filter(Boolean).join(" ");
  if (!note) return line;
  return note.startsWith("(") ? `${line} ${note}` : `${line}, ${note}`;
}

function flattenInstructions(sections: unknown, recipeTitle?: string): RecipeInstruction[] {
  if (!Array.isArray(sections)) return [];
  const out: RecipeInstruction[] = [];
  let step = 1;
  for (const section of sections) {
    if (!section || typeof section !== "object") continue;
    const sectionNode = section as AnyRecord;
    const title = groupLabel(sectionTitle(sectionNode), recipeTitle);
    const list = sectionNode?.instructions;
    if (!Array.isArray(list)) continue;
    for (const ins of list) {
      const text = asString((ins as AnyRecord).text);
      if (!text) continue;
      out.push({ step: step++, text, section: title });
    }
  }
  return out;
}

/**
 * The link CookPilot found in pasted text and offers as its source (a top-level
 * `sourceURL` beside `recipe`), or undefined. Only an absolute http(s) address is
 * taken: it is printed in a book, and the print path drops anything else.
 */
export function sourceUrlFromResponse(body: unknown): string | undefined {
  return absoluteHttpUrl((body as AnyRecord | null | undefined)?.sourceURL);
}

function absoluteHttpUrl(raw: unknown): string | undefined {
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  if (!/^https?:\/\//i.test(trimmed)) return undefined;
  try {
    return new URL(trimmed).toString();
  } catch {
    return undefined;
  }
}

/**
 * The page CookPilot actually read the recipe from (`parser.resolvedSourceURL`),
 * when that is not the link it was given: a pin's destination, a link followed
 * out of a caption. The recipe is that page's, so it is what a card credits; the
 * pin was only how the cook got there. Undefined when the given link stands.
 */
export function resolvedSourceUrlFromResponse(body: unknown): string | undefined {
  const parser = (body as AnyRecord | null | undefined)?.parser as AnyRecord | null | undefined;
  return absoluteHttpUrl(parser?.resolvedSourceURL);
}

/**
 * Whether CookPilot answered a paste with the page behind a link in it rather
 * than with the paste (`parser.source`, set by its pasted-text pipeline).
 */
export function cameFromALinkedPage(body: unknown): boolean {
  const parser = (body as AnyRecord | null | undefined)?.parser as AnyRecord | null | undefined;
  return parser?.source === "social-outbound-link";
}

/**
 * The notes CookPilot read out of the source ("Notes: keeps for three days"), or undefined.
 *
 * Deliberately NOT part of `adaptCookPilotRecipe`: a website's or a creator's notes are their writing,
 * which we keep none of (see `withoutWebsiteDescription`). Only a caller importing the cook's own
 * input — pasted text or a photo — takes these into the recipe's `note`. Never a URL import.
 */
export function sourceNotesFromResponse(body: unknown): string | undefined {
  if (!body || typeof body !== "object") return undefined;
  return asString(recipeNodeFrom(body as AnyRecord)?.notes);
}

/** The recipe inside any of CookPilot's envelopes: { recipe }, { data: { recipe } }, a `recipeJSON`
    string (the image parser), or raw RecipeData. */
function recipeNodeFrom(root: AnyRecord): AnyRecord | null {
  const fromJson = parseRecipeJSON(
    (root.recipeJSON as string | undefined) ??
      ((root.data as AnyRecord)?.recipeJSON as string | undefined),
  );
  return (root.recipe as AnyRecord) ??
    ((root.data as AnyRecord)?.recipe as AnyRecord) ??
    fromJson ??
    root;
}

/**
 * CookPilot's `language` as a canonical BCP 47 tag, or undefined. It sends one
 * only when the page declared it or the model was sure, and null otherwise;
 * anything that isn't a well-formed tag is treated as no answer, since it ends
 * up in a `lang` attribute.
 */
export function recipeLanguageTag(raw: unknown): string | undefined {
  if (typeof raw !== "string" || !raw.trim()) return undefined;
  try {
    const tag = Intl.getCanonicalLocales(raw.trim())[0];
    // "english" is well-formed (a 5-8 letter subtag) and names no language.
    return /^[a-z]{2,3}$/.test(new Intl.Locale(tag).language) ? tag : undefined;
  } catch {
    return undefined;
  }
}

/** `{ completeness }` when the parser sent one we can read, else nothing (never an undefined key). */
function completenessOf(node: AnyRecord): Pick<Recipe, "completeness"> {
  const completeness = readCompleteness(node.completeness);
  return completeness ? { completeness } : {};
}

/**
 * Adapts CookPilot's parser output into a flat `Recipe`. `body` is the parsed
 * JSON from CookPilot; `sourceUrl` is the original import URL when known.
 */
export function adaptCookPilotRecipe(body: unknown, sourceUrl?: string): Recipe | null {
  if (!body || typeof body !== "object") return null;
  const root = body as AnyRecord;

  const data = recipeNodeFrom(root);
  if (!data || typeof data !== "object") return null;

  // Already flat (RecipePrinter shape)?
  if (Array.isArray(data.ingredients) || Array.isArray(data.instructions)) {
    const flat = data as unknown as Recipe;
    const flatNode = data as AnyRecord;
    return {
      ...flat,
      title: asString(flat.title) ?? "Untitled recipe",
      image: bestRecipeImageFrom(flatNode.imageURL, flatNode.imageUrl, flatNode.image, flatNode.images),
      sourceUrl: cleanSourceUrl(flat.sourceUrl ?? sourceUrl),
      sourceName: flat.sourceName ?? (sourceUrl ? hostnameOf(sourceUrl) : undefined),
      language: recipeLanguageTag(flatNode.language),
      ingredients: Array.isArray(flat.ingredients) ? flat.ingredients : [],
      instructions: Array.isArray(flat.instructions) ? flat.instructions : [],
      ...completenessOf(flatNode),
    };
  }

  // CookPilot RecipeData (section-based).
  const recipeTitle = asString(data.title);
  const ingredients = flattenIngredients(data.ingredientSections, recipeTitle);
  const instructions = flattenInstructions(data.instructionSections, recipeTitle);
  if (ingredients.length === 0 && instructions.length === 0 && !asString(data.title)) {
    return null;
  }

  const servings = data.servings;
  return {
    title: asString(data.title) ?? "Untitled recipe",
    description: asString(data.description),
    image: bestRecipeImageFrom(data.imageURL, data.imageUrl, data.image, data.images),
    sourceUrl: cleanSourceUrl(sourceUrl),
    sourceName: sourceUrl ? hostnameOf(sourceUrl) : undefined,
    language: recipeLanguageTag(data.language),
    prepTime: asString(data.prepTime),
    cookTime: asString(data.cookTime),
    totalTime: asString(data.totalTime),
    servings:
      typeof servings === "number" || typeof servings === "string" ? servings : undefined,
    // The temperature the steps set the oven to, when the parser found one
    // (CookPilot `ovenTemperature`). Kept as written; see lib/ovenTemp.ts.
    ovenTemp: formatOvenTemp(asString(data.ovenTemperature)) || undefined,
    ingredients,
    instructions,
    tags: Array.isArray(data.tags) ? (data.tags as string[]) : undefined,
    // Release 3: whether the parser thought it was all there. Taken off again
    // before the recipe is stored (lib/importCompleteness).
    ...completenessOf(data),
  };
}

/**
 * A recipe without the description its website gave it.
 *
 * That blurb is the blogger's writing, not a fact about the dish, and we store
 * what we import and print it into books people keep. For legal reasons we
 * keep none of it: the cook writes their own (`note`), which is always there
 * to type into on a cookbook page. CookPilot already strips it from anything it
 * sends us; this is the same rule on our side, so it holds whatever the parser
 * returns and whichever path a recipe arrives by.
 *
 * Applied to web-sourced recipes only. A photo or pasted text is the cook's own
 * input, and a library recipe with no source link is their own writing.
 * Recipes stored before this rule keep what they have.
 */
export function withoutWebsiteDescription(recipe: Recipe): Recipe {
  if (recipe.description === undefined) return recipe;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { description, ...rest } = recipe;
  return rest;
}

/**
 * Array-aware sibling of `adaptCookPilotRecipe` for the RecipePrinter-only
 * multi-recipe URL path. When CookPilot returns `{ recipes: RecipeData[] }` (a
 * roundup page), each element is flattened through the single-recipe adapter and
 * invalid entries are dropped. Any other shape (`{ recipe }`, raw `RecipeData`,
 * the image parser's envelope) falls back to the single adapter and is wrapped
 * as a one-element array — so a normal single-recipe response still yields one.
 */
export function adaptCookPilotRecipes(body: unknown, givenUrl?: string): Recipe[] {
  const sourceUrl = resolvedSourceUrlFromResponse(body) ?? givenUrl;
  // Only ever a web page's parse (the route and its callable fallback), so
  // the website's own description goes here, before anything can store it.
  if (body && typeof body === "object" && Array.isArray((body as AnyRecord).recipes)) {
    const recipes = (body as AnyRecord).recipes as unknown[];
    return recipes
      .map((entry) => adaptCookPilotRecipe(entry, sourceUrl))
      .filter((recipe): recipe is Recipe => recipe !== null)
      .map(withoutWebsiteDescription);
  }
  const one = adaptCookPilotRecipe(body, sourceUrl);
  return one ? [withoutWebsiteDescription(one)] : [];
}

function parseRecipeJSON(recipeJSON: string | undefined): AnyRecord | null {
  if (!recipeJSON) return null;
  try {
    const parsed = JSON.parse(recipeJSON);
    return parsed && typeof parsed === "object" ? (parsed as AnyRecord) : null;
  } catch {
    return null;
  }
}

/**
 * A link pasted into the middle of itself, put back together.
 *
 * With the cursor still inside a link, pasting the whole link again gives
 * `prefix + LINK + suffix` where `prefix + suffix` is LINK itself, e.g.
 * `https://www.p` + `https://www.plainchicken.com/casserole/` + `lainchicken.com/casserole/`.
 * When the two halves around an inner `http(s)://` rejoin into exactly the inner
 * link, the intended address is certain, so it is simply used. Pasted twice in
 * a row (`LINKLINK`) is the same case with an empty suffix. Anything less exact
 * is left alone; see `joinedLinksMessage` in lib/importUrl.ts.
 */
export function undoPastedIntoItself(value: string): string {
  if (value.length % 2 !== 0) return value;
  const half = value.length / 2;
  for (const match of Array.from(value.matchAll(/https?:\/\//gi))) {
    const start = match.index ?? 0;
    if (start === 0 || start + half > value.length) continue;
    const inner = value.slice(start, start + half);
    if (value.slice(0, start) + value.slice(start + half) === inner) return inner;
  }
  return value;
}

/** Normalizes a user-pasted URL (mirrors CookPilot's normalizeImportURL). */
export function normalizeImportURL(raw: string): string {
  const trimmed = undoPastedIntoItself(raw.trim().replace(/\s+/g, ""));
  if (!trimmed) return trimmed;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith("http://") || lower.startsWith("https://")) return trimmed;
  return `https://${trimmed}`;
}
