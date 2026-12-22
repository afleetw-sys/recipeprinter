import type { Recipe } from "@/types/recipe";

/**
 * The section headings on a recipe card, "Ingredients" and "Steps", and
 * "Notes" over notes printed at the foot (lib/recipeFields.ts).
 *
 * A cook can rename either on one recipe, or remove it. People print more than
 * recipes (lesson notes, packing lists), and "Ingredients" over a list of
 * history topics reads as a mistake; some recipes want "Method" or "For the
 * dough", and a short card can do without a heading at all.
 *
 * Stored on the recipe as three states, the way a chapter's description is:
 * - absent: the default heading, so every recipe saved before this existed
 *   reads exactly as it did;
 * - `""`: removed, and listed by the toolbar's reveal button so it can be
 *   brought back;
 * - anything else: the cook's own heading.
 */
export type RecipeHeadingKind = "ingredientsHeading" | "stepsHeading" | "notesHeading";

export const DEFAULT_RECIPE_HEADINGS: Record<RecipeHeadingKind, string> = {
  ingredientsHeading: "Ingredients",
  stepsHeading: "Steps",
  notesHeading: "Notes",
};

/**
 * The words a card prints for itself, in the language the recipe is written
 * in: the two default headings, and the notes after "Steps" when the method
 * runs on. A German recipe prints "Zutaten", "Zubereitung (Rückseite)". Each
 * is the wording that language's own cookbooks use, which is rarely a
 * word-for-word "Steps".
 *
 * Keyed by language subtag, with a region or script only where it changes the
 * words (Brazilian vs European Portuguese, Serbian Latin vs Cyrillic). A
 * language that isn't here keeps the English row: a wrong translation on a
 * printed card is worse than ours. `recipe.language` is set only when
 * CookPilot was sure (lib/cookpilot.ts).
 */
export interface RecipeCardWords {
  ingredientsHeading: string;
  stepsHeading: string;
  /** "Notes" in every language for now: the table has no word for it yet. */
  notesHeading: string;
  /** After the steps heading on a card's front: the method runs on overleaf. */
  onBack: string;
  /** The same on a cookbook page, which runs on to the next leaf instead. */
  nextPage: string;
  /** After the steps heading where the method picks up again. */
  continued: string;
}

type WordsRow = readonly [ingredients: string, steps: string, onBack: string, nextPage: string, continued: string];

const ENGLISH: WordsRow = [
  DEFAULT_RECIPE_HEADINGS.ingredientsHeading,
  DEFAULT_RECIPE_HEADINGS.stepsHeading,
  "on back",
  "next page",
  "continued",
];

const CARD_WORDS: Record<string, WordsRow> = {
  ar: ["المكونات", "طريقة التحضير", "على الوجه الآخر", "الصفحة التالية", "تابع"],
  bg: ["Продукти", "Начин на приготвяне", "на гърба", "следваща страница", "продължение"],
  bs: ["Sastojci", "Priprema", "na poleđini", "sljedeća stranica", "nastavak"],
  ca: ["Ingredients", "Preparació", "al dors", "pàgina següent", "continuació"],
  cs: ["Suroviny", "Postup", "na zadní straně", "další strana", "pokračování"],
  da: ["Ingredienser", "Fremgangsmåde", "på bagsiden", "næste side", "fortsat"],
  de: ["Zutaten", "Zubereitung", "Rückseite", "nächste Seite", "Fortsetzung"],
  el: ["Υλικά", "Εκτέλεση", "στο πίσω μέρος", "επόμενη σελίδα", "συνέχεια"],
  en: ENGLISH,
  es: ["Ingredientes", "Preparación", "al dorso", "página siguiente", "continuación"],
  et: ["Koostisosad", "Valmistamine", "tagaküljel", "järgmine lehekülg", "järg"],
  fa: ["مواد لازم", "طرز تهیه", "پشت صفحه", "صفحهٔ بعد", "ادامه"],
  fi: ["Ainekset", "Valmistus", "kääntöpuolella", "seuraava sivu", "jatkoa"],
  fr: ["Ingrédients", "Préparation", "au verso", "page suivante", "suite"],
  he: ["מצרכים", "אופן ההכנה", "בגב הכרטיס", "בעמוד הבא", "המשך"],
  hi: ["सामग्री", "विधि", "पीछे देखें", "अगला पृष्ठ", "जारी"],
  hr: ["Sastojci", "Priprema", "na poleđini", "sljedeća stranica", "nastavak"],
  hu: ["Hozzávalók", "Elkészítés", "a hátoldalon", "következő oldal", "folytatás"],
  id: ["Bahan", "Cara membuat", "di balik kartu", "halaman berikutnya", "lanjutan"],
  it: ["Ingredienti", "Preparazione", "sul retro", "pagina seguente", "seguito"],
  ja: ["材料", "作り方", "裏面へ", "次ページへ", "続き"],
  ko: ["재료", "만드는 법", "뒷면에 계속", "다음 페이지", "계속"],
  lt: ["Ingredientai", "Gaminimo eiga", "kitoje pusėje", "kitas puslapis", "tęsinys"],
  lv: ["Sastāvdaļas", "Pagatavošana", "otrā pusē", "nākamā lappuse", "turpinājums"],
  ms: ["Bahan-bahan", "Cara memasak", "di belakang kad", "halaman seterusnya", "sambungan"],
  nb: ["Ingredienser", "Fremgangsmåte", "på baksiden", "neste side", "fortsettelse"],
  nl: ["Ingrediënten", "Bereiding", "achterzijde", "volgende pagina", "vervolg"],
  nn: ["Ingrediensar", "Framgangsmåte", "på baksida", "neste side", "framhald"],
  no: ["Ingredienser", "Fremgangsmåte", "på baksiden", "neste side", "fortsettelse"],
  pl: ["Składniki", "Przygotowanie", "na odwrocie", "następna strona", "ciąg dalszy"],
  pt: ["Ingredientes", "Modo de preparo", "no verso", "próxima página", "continuação"],
  "pt-pt": ["Ingredientes", "Preparação", "no verso", "página seguinte", "continuação"],
  ro: ["Ingrediente", "Mod de preparare", "pe verso", "pagina următoare", "continuare"],
  ru: ["Ингредиенты", "Приготовление", "на обороте", "следующая страница", "продолжение"],
  sk: ["Suroviny", "Postup", "na zadnej strane", "ďalšia strana", "pokračovanie"],
  sl: ["Sestavine", "Priprava", "na hrbtni strani", "naslednja stran", "nadaljevanje"],
  sr: ["Састојци", "Припрема", "на полеђини", "следећа страна", "наставак"],
  "sr-latn": ["Sastojci", "Priprema", "na poleđini", "sledeća strana", "nastavak"],
  sv: ["Ingredienser", "Gör så här", "på baksidan", "nästa sida", "fortsättning"],
  th: ["ส่วนผสม", "วิธีทำ", "ดูด้านหลัง", "หน้าถัดไป", "ต่อ"],
  tr: ["Malzemeler", "Hazırlanışı", "arka yüzde", "sonraki sayfa", "devamı"],
  uk: ["Інгредієнти", "Приготування", "на звороті", "наступна сторінка", "продовження"],
  vi: ["Nguyên liệu", "Cách làm", "mặt sau", "trang sau", "tiếp theo"],
  zh: ["食材", "做法", "见背面", "见下页", "续"],
};

function cardWordsRow(language: string | undefined): WordsRow | undefined {
  if (!language) return ENGLISH;
  const parts = language.toLowerCase().split("-");
  // "pt-PT" and "sr-Latn-RS" first, then the bare language.
  return CARD_WORDS[`${parts[0]}-${parts[1]}`] ?? CARD_WORDS[`${parts[0]}-${parts[2]}`] ?? CARD_WORDS[parts[0]];
}

// Chinese and Japanese set a note in full-width brackets with no space before
// them: 作り方（続き）, not 作り方 (続き).
const FULL_WIDTH_BRACKETS = new Set(["ja", "zh"]);

/**
 * The card's own words for a recipe in `language`, and the `lang` they are
 * in: undefined when they match the recipe's, "en" when its language isn't
 * in the table and the card falls back to ours. `note` brackets one of them
 * the way that language does, ready to follow a heading.
 */
export function recipeCardWords(
  language: string | undefined,
  /** The book's own printed words (`BookWords`), over the language's. */
  book?: BookWords,
): RecipeCardWords & { lang?: "en"; note: (text: string) => string } {
  const row = cardWordsRow(language);
  const [ingredientsHeading, stepsHeading, translatedOnBack, translatedNextPage, translatedContinued] = row ?? ENGLISH;
  const onBack = book?.onBack ?? translatedOnBack;
  const nextPage = book?.nextPage ?? translatedNextPage;
  const continued = book?.continued ?? translatedContinued;
  const fullWidth = row !== undefined && FULL_WIDTH_BRACKETS.has(language?.toLowerCase().split("-")[0] ?? "");
  return {
    ingredientsHeading,
    stepsHeading,
    notesHeading: DEFAULT_RECIPE_HEADINGS.notesHeading,
    onBack,
    nextPage,
    continued,
    // A word the book removed brackets nothing: no "()" left behind.
    note: (text) => (!text ? "" : fullWidth ? `（${text}）` : ` (${text})`),
    ...(row ? {} : { lang: "en" }),
  };
}

// Languages written right to left. A script subtag outranks the language
// ("ku-Arab" is, "az-Latn" isn't), since several are written in both.
const RTL_LANGUAGES = new Set(["ar", "arc", "ckb", "dv", "fa", "he", "iw", "ks", "ps", "sd", "ug", "ur", "yi"]);
const RTL_SCRIPTS = new Set(["arab", "hebr", "syrc", "thaa", "nkoo", "adlm"]);
const LTR_SCRIPTS = new Set(["latn", "cyrl"]);

/**
 * "rtl" for a recipe written right to left (Hebrew, Arabic, Persian, Urdu),
 * which the card mirrors; undefined for everything else, which keeps the
 * page's own left-to-right. Independent of the words table: an Urdu recipe is
 * still mirrored when its headings fall back to English.
 */
export function recipeTextDirection(language: string | undefined): "rtl" | undefined {
  if (!language) return undefined;
  const [lang, ...rest] = language.toLowerCase().split("-");
  const script = rest.find((part) => part.length === 4);
  if (script && RTL_SCRIPTS.has(script)) return "rtl";
  if (script && LTR_SCRIPTS.has(script)) return undefined;
  return RTL_LANGUAGES.has(lang) ? "rtl" : undefined;
}

/** The heading a recipe in `language` prints when the cook hasn't renamed it. */
export function defaultRecipeHeading(kind: RecipeHeadingKind, language?: string): string {
  return recipeCardWords(language)[kind];
}

/**
 * The book's own headings (`ProjectMeta.recipeHeadings`, Recipe design's
 * Layout): one word for every recipe in the book that hasn't renamed its own.
 * A recipe's own heading (or its removal) wins over the book's; the book's
 * wins over the default in the recipe's language, since it is the cook's
 * explicit choice. Absent: the default, translated as before.
 */
export type BookHeadings = Partial<Record<RecipeHeadingKind, string>>;

/** Every section heading a recipe has, in order. */
export const RECIPE_HEADING_KINDS = Object.keys(DEFAULT_RECIPE_HEADINGS) as RecipeHeadingKind[];
/** Long enough for any heading; a hand-edited document can't flood a page. */
const MAX_BOOK_HEADING = 60;

/** Stored book headings, read defensively: known kinds, words, or `""` for
    a heading hidden on every recipe (2026-12-21; a release from before reads
    that as the default). */
export function normalizeBookHeadings(stored: unknown): BookHeadings | undefined {
  if (!stored || typeof stored !== "object") return undefined;
  const headings: BookHeadings = {};
  for (const kind of RECIPE_HEADING_KINDS) {
    const value = (stored as Record<string, unknown>)[kind];
    if (value === "" || (typeof value === "string" && value.trim())) headings[kind] = value.trim().slice(0, MAX_BOOK_HEADING);
  }
  return Object.keys(headings).length > 0 ? headings : undefined;
}

/** The book's headings with one set as typed: the English default (any
    case) or nothing goes back to the default, translated per recipe. */
export function withBookHeading(headings: BookHeadings | undefined, kind: RecipeHeadingKind, typed: string): BookHeadings | undefined {
  const trimmed = typed.trim();
  const next: BookHeadings = { ...headings };
  if (!trimmed || trimmed.toLocaleLowerCase() === DEFAULT_RECIPE_HEADINGS[kind].toLocaleLowerCase()) delete next[kind];
  else next[kind] = trimmed;
  return normalizeBookHeadings(next);
}

/** The book's headings with one hidden on every recipe, or brought back
    (at each recipe's default). */
export function withBookHeadingShown(headings: BookHeadings | undefined, kind: RecipeHeadingKind, shown: boolean): BookHeadings | undefined {
  const next: BookHeadings = { ...headings };
  if (shown) delete next[kind];
  else next[kind] = "";
  return normalizeBookHeadings(next);
}

/** What the card prints for this heading. `""` means it is removed. */
export function recipeHeading(recipe: Recipe, kind: RecipeHeadingKind, book?: BookHeadings): string {
  return recipe[kind] ?? book?.[kind] ?? defaultRecipeHeading(kind, recipe.language);
}

/** Whether the heading printed is the translated default, in the default's
    language, rather than words the cook typed (theirs or the book's). */
export function headingIsDefault(recipe: Recipe, kind: RecipeHeadingKind, book?: BookHeadings): boolean {
  return recipe[kind] === undefined && !book?.[kind];
}

/**
 * What to store for a heading the cook has just typed.
 *
 * The default typed back in (in any case, since the card prints headings in
 * capitals and the cook may type what they see) is stored as absent rather
 * than as a copy, so the recipe follows the default again.
 */
export function storedRecipeHeading(
  kind: RecipeHeadingKind,
  typed: string,
  language?: string,
  book?: BookHeadings,
): string | undefined {
  const trimmed = typed.trim();
  // The book's heading typed back in follows the book again. With a book
  // heading, the language default is a choice of its own and is stored.
  const bookHeading = book?.[kind];
  if (bookHeading) return trimmed.toLocaleLowerCase() === bookHeading.toLocaleLowerCase() ? undefined : trimmed;
  // The default in the recipe's language. On a German recipe "Ingredients"
  // is a choice, not the default, so it is stored.
  if (trimmed.toLocaleLowerCase() === defaultRecipeHeading(kind, language).toLocaleLowerCase()) {
    return undefined;
  }
  return trimmed;
}

/** The value a removed heading's field opens with when it is brought back. */
export function revealedHeadingValue(recipe: Recipe, kind: RecipeHeadingKind, book?: BookHeadings): string {
  return recipe[kind] === "" ? (book?.[kind] || defaultRecipeHeading(kind, recipe.language)) : recipeHeading(recipe, kind, book);
}

/**
 * The headings this recipe has removed, for the reveal button: "heading" for
 * one, "headings" for both. Only a heading over a section the card actually
 * has counts; there is nothing to bring back over a list that is not there.
 */
export function removedHeadingsName(recipe: Recipe): string | null {
  const headings = [
    recipe.titleRemoved === true,
    recipe.ingredients.length > 0 && recipe.ingredientsHeading === "",
    recipe.instructions.length > 0 && recipe.stepsHeading === "",
    Boolean(recipe.note?.trim()) && recipe.notesHeading === "",
  ].filter(Boolean).length;
  const labels = removedLabels(recipe).length;
  if (headings === 0 && labels === 0) return null;
  if (labels === 0) return headings === 1 ? "Heading" : "Headings";
  if (headings === 0) return labels === 1 ? "Label" : "Labels";
  return "Headings and labels";
}

/**
 * The words before a fact's value: "Cook time", "Serves", "Source",
 * "Category". Per recipe, exactly like the headings above (Amelia,
 * 2026-11-21): absent prints the default, `""` removes it so the value stands
 * alone ("4" rather than "Serves 4"), anything else is the cook's own ("Makes").
 * Every theme draws them through the same rule, and so will custom layouts,
 * which only choose a label's default wording and look.
 */
export type RecipeLabelKind = keyof NonNullable<Recipe["labels"]>;

export const DEFAULT_RECIPE_LABELS: Record<RecipeLabelKind, string> = {
  time: "Cook time",
  servings: "Serves",
  oven: "Oven",
  contributedBy: "Contributor",
  contributor: "Source",
  category: "Category",
};

/** What prints before this fact's value. `""` means it is removed. */
export function recipeLabel(recipe: Recipe, kind: RecipeLabelKind, book?: BookWords): string {
  return recipe.labels?.[kind] ?? book?.[kind] ?? DEFAULT_RECIPE_LABELS[kind];
}

/** The recipe with one label as the cook just typed it: the default (any
    case) follows the default again, emptied removes it. */
export function withRecipeLabel(recipe: Recipe, kind: RecipeLabelKind, typed: string, book?: BookWords): Recipe {
  const trimmed = typed.trim();
  const labels = { ...recipe.labels };
  // What the recipe follows with no label of its own: the book's, or ours.
  if (trimmed.toLocaleLowerCase() === (book?.[kind] ?? DEFAULT_RECIPE_LABELS[kind]).toLocaleLowerCase()) delete labels[kind];
  else labels[kind] = trimmed;
  return { ...recipe, labels: Object.keys(labels).length > 0 ? labels : undefined };
}

/** Labels removed over a fact the recipe actually has, so there is something
    for "+" to put one back over. */
function removedLabels(recipe: Recipe): RecipeLabelKind[] {
  const has: Record<RecipeLabelKind, boolean> = {
    time: Boolean(recipe.totalTime || recipe.cookTime || recipe.prepTime),
    servings: Boolean(recipe.servings ?? recipe.yield),
    oven: Boolean(recipe.ovenTemp?.trim()),
    contributedBy: Boolean(recipe.contributedBy?.trim()),
    contributor: Boolean(recipe.contributor?.trim()),
    category: Boolean(recipe.category?.trim()),
  };
  return (Object.keys(DEFAULT_RECIPE_LABELS) as RecipeLabelKind[]).filter(
    (kind) => has[kind] && recipe.labels?.[kind] === "",
  );
}

/**
 * The other words a recipe prints that aren't its own text, set once for the
 * whole book (`ProjectMeta.printedWords`, Recipe design's Layout, "Printed
 * words"): "on back" and "next page" after the Steps heading where the method
 * runs on, "continued" where Steps, Notes or the contents pick up again, and
 * the labels before a fact's value ("Serves", "Cook time"). Nothing printed
 * is forced (Amelia, 2026-12-21): each can be reworded or removed.
 *
 * Stored the way a recipe's labels are, three states per word:
 * - absent: the default, translated per recipe where the card translates it;
 * - `""`: removed;
 * - anything else: the cook's own word, in every recipe.
 * A recipe's own label still wins over the book's. A separate setting from
 * `recipeHeadings`, so a release from before, which reads only those three
 * headings, never sees (or drops) these.
 */
export type PrintedWordKind = "onBack" | "nextPage" | "continued" | RecipeLabelKind;
export type BookWords = Partial<Record<PrintedWordKind, string>>;

export const DEFAULT_PRINTED_WORDS: Record<PrintedWordKind, string> = {
  onBack: ENGLISH[2],
  nextPage: ENGLISH[3],
  continued: ENGLISH[4],
  ...DEFAULT_RECIPE_LABELS,
};
export const PRINTED_WORD_KINDS = Object.keys(DEFAULT_PRINTED_WORDS) as PrintedWordKind[];

/** Stored printed words, read defensively: known kinds, words or removed. */
export function normalizeBookWords(stored: unknown): BookWords | undefined {
  if (!stored || typeof stored !== "object") return undefined;
  const words: BookWords = {};
  for (const kind of PRINTED_WORD_KINDS) {
    const value = (stored as Record<string, unknown>)[kind];
    // Exactly "" is hidden; spaces alone are nothing set.
    if (value === "" || (typeof value === "string" && value.trim())) words[kind] = value.trim().slice(0, MAX_BOOK_HEADING);
  }
  return Object.keys(words).length > 0 ? words : undefined;
}

/** The book's words with one typed: nothing, or the default (any case),
    goes back to the default; a removed word typed into is shown again. */
export function withBookWord(words: BookWords | undefined, kind: PrintedWordKind, typed: string): BookWords | undefined {
  const trimmed = typed.trim();
  const next: BookWords = { ...words };
  if (!trimmed || trimmed.toLocaleLowerCase() === DEFAULT_PRINTED_WORDS[kind].toLocaleLowerCase()) delete next[kind];
  else next[kind] = trimmed;
  return normalizeBookWords(next);
}

/** The book's words with one removed from every recipe, or brought back
    (at the default). */
export function withBookWordShown(words: BookWords | undefined, kind: PrintedWordKind, shown: boolean): BookWords | undefined {
  const next: BookWords = { ...words };
  if (shown) delete next[kind];
  else next[kind] = "";
  return normalizeBookWords(next);
}
