import { formatOvenTemp } from "@/lib/ovenTemp";
import { formatRecipeTime } from "@/lib/time";
import { recipeLabel, type BookWords, type RecipeLabelKind } from "@/lib/recipeHeadings";
import { printableSourceUrl } from "@/lib/sourceUrl";
import { stripRichText } from "@/lib/richText";
import { isWriteIn, WRITE_IN, type RecipeFieldId } from "@/lib/recipeFields";
import type {
  CardSectionLayout,
  PrintCardSize,
  Recipe,
  RecipePageLayout,
  RecipePrintTemplate,
  ListStyle,
} from "@/types/recipe";
import type { RecipeList } from "@/lib/recipeLists";

// How much ingredient/instruction text fits on the front before it must
// continue on the back, in `textCost` units. Photo and no-photo fronts have
// separate capacities because the rendered image consumes real vertical space.
const FRONT_SECTION_BUDGET: Record<
  PrintCardSize,
  {
    withoutPhoto: { ingredients: number; instructions: number };
    withPhoto: { ingredients: number; instructions: number };
  }
> = {
  letter: {
    withoutPhoto: { ingredients: 1400, instructions: 2400 },
    withPhoto: { ingredients: 1100, instructions: 1900 },
  },
  "card-6x4": {
    withoutPhoto: { ingredients: 760, instructions: 980 },
    withPhoto: { ingredients: 560, instructions: 720 },
  },
};

// `ingredients` is the share an ingredient section gets when it splits the
// front with steps; `ingredientsOnly` is how far ingredients may run when they
// won't finish on the front (steps wait for the next face), so the lower half
// of the page fills with ingredients instead of sitting blank.
const STACKED_FRONT_BUDGET: Record<
  PrintCardSize,
  {
    withoutPhoto: { total: number; ingredients: number; ingredientsOnly: number; instructions: number };
    withPhoto: { total: number; ingredients: number; ingredientsOnly: number; instructions: number };
  }
> = {
  letter: {
    withoutPhoto: { total: 3200, ingredients: 1700, ingredientsOnly: 3600, instructions: 3100 },
    withPhoto: { total: 2200, ingredients: 1350, ingredientsOnly: 2600, instructions: 2150 },
  },
  "card-6x4": {
    withoutPhoto: { total: 720, ingredients: 760, ingredientsOnly: 1320, instructions: 700 },
    withPhoto: { total: 560, ingredients: 620, ingredientsOnly: 1060, instructions: 520 },
  },
};

const STACKED_FRONT_LIMITS: Record<
  PrintCardSize,
  {
    withoutPhoto: { ingredients: number; instructions: number };
    withPhoto: { ingredients: number; instructions: number };
  }
> = {
  letter: {
    withoutPhoto: { ingredients: 34, instructions: 22 },
    withPhoto: { ingredients: 26, instructions: 15 },
  },
  "card-6x4": {
    withoutPhoto: { ingredients: 24, instructions: 14 },
    withPhoto: { ingredients: 20, instructions: 12 },
  },
};

const TEMPLATE_STACKED_FRONT_LIMIT_OVERRIDES: Partial<
  Record<
    RecipePrintTemplate,
    Partial<
      Record<
        PrintCardSize,
        Partial<{
          withoutPhoto: Partial<{ ingredients: number; instructions: number }>;
          withPhoto: Partial<{ ingredients: number; instructions: number }>;
        }>
      >
    >
  >
> = {
  counter: {
    "card-6x4": {
      // Counter spends extra vertical space on the checker band and large
      // photo header, so long two-column step lists need to continue sooner.
      withPhoto: { instructions: 4 },
    },
  },
  // Heirloom's utensil band (the foot of the card — the inverse of Counter's
  // header band) was deliberately NOT given the same treatment here. This
  // override only shapes the INITIAL guess; the live pagination corrector
  // (components/RecipeFaceMeasurer.tsx) then measures the real rendered card
  // and "pulls" content back onto a face whenever it finds real spare room —
  // and the band is a decorative `::before` layer that never participates in
  // the box model, so nothing about it ever reads as an overflow. Confirmed
  // live: a tightened guess here still settled back to the uncorrected
  // count once the corrector ran. Actually reserving the space would need a
  // real layout change (a `padding-bottom` on `.recipe-card__cols` for
  // card-6x4, the way `.recipe-print-preview--letter` already does — see the
  // comment above `.recipe-print-preview--card-6x4
  // .recipe-template--heirloom .recipe-card:not(...)::before` in print.css),
  // which is out of scope here.
};

// Bistro and pantry both push the card's left padding in further to clear a
// decorative spine (a checkerboard strip, a notebook rule-and-holes column —
// see `.recipe-template--bistro`/`.recipe-template--pantry .recipe-card` in
// globals.css), narrowing every two-column "wide" section's usable width.
// The cost budgets above are calibrated against the unindented card, so
// without this a step estimated to just barely fit can still overflow its
// real (narrower) column — and since a single step is unbreakable, the
// browser is forced to fragment it mid-sentence rather than defer it to the
// back. Charged as a flat reserve (see `applyReserve`) against the stacked
// front budget so borderline steps defer to the back face instead.
const TEMPLATE_STACKED_FRONT_GUTTER_RESERVE: Partial<
  Record<RecipePrintTemplate, Partial<Record<PrintCardSize, number>>>
> = {
  bistro: { "card-6x4": 25 },
  pantry: { "card-6x4": 35 },
  // Quilt's tile strip is much wider than either spine above.
  quilt: { "card-6x4": 60 },
};

interface SplitOptions {
  hasPhoto?: boolean;
  template?: RecipePrintTemplate;
  showSourceUrl?: boolean;
  // Skips the side-by-side front entirely and starts from the stacked
  // layout. Used by the measurement-based overflow correction: when reality
  // disagrees with the budget heuristic and even the "everything fits on the
  // front" guess overflows, the recipe needs the same stacked front a normal
  // multi-face recipe gets, not a side-by-side layout with items missing.
  forceStacked?: boolean;
  // Customize theme's Side by side layout (lib/themeLooks.ts): ingredients
  // beside the steps even when the recipe doesn't fit on the front. What
  // doesn't fit carries on to the next page, still side by side: a page with
  // ingredients and steps left has them in two columns, and once ingredients
  // are done the steps run across the page. Notes don't change it. Loses to
  // `forceStacked`, which the measurer never sets on a side-by-side recipe.
  sideBySide?: boolean;
  // The cook's text size (lib/fontScale.ts). Every budget above is calibrated
  // at Normal; bigger type fits fewer characters per line AND fewer lines, so
  // a budget shrinks by the square (see `budgetScale`).
  fontScale?: number;
  // What prints after the steps (lib/recipeFields.ts `tailFields`). The
  // budget doesn't count it: it starts on the last face and the measurer moves
  // it on when it doesn't fit, as it does any line the guess got wrong.
  tail?: string[];
}

/** What a text-cost budget is worth at this text size: fewer characters per
    line and fewer lines, so it shrinks by the square of the scale. */
function budgetScale(fontScale: number | undefined): number {
  const s = fontScale && fontScale > 0 ? fontScale : 1;
  return 1 / (s * s);
}

function scaleBudget<T extends Record<string, number>>(budget: T, k: number): T {
  if (k === 1) return budget;
  const result = {} as T;
  for (const key of Object.keys(budget) as Array<keyof T>) {
    result[key] = (budget[key] * k) as T[keyof T];
  }
  return result;
}

/** Item caps count lines, so they shrink by the scale itself (√k), never below one. */
function scaleLimits<T extends Record<string, number>>(limits: T, k: number): T {
  if (k === 1) return limits;
  const result = {} as T;
  for (const key of Object.keys(limits) as Array<keyof T>) {
    result[key] = Math.max(1, Math.floor(limits[key] * Math.sqrt(k))) as T[keyof T];
  }
  return result;
}

// The source link adds a second, wrapped line to the front face's footer.
// Charged against the front budget (in the same `textCost` units as the
// ingredient/instruction budgets above) so a recipe that was packed right up
// to the fixed card height spills onto the back instead of having its footer
// silently clipped off by print's `overflow: hidden`.
// card-6x4's budgets are already much smaller than letter's (hundreds vs.
// thousands of textCost units), so the reserve has to shrink to match or it
// eats a wildly disproportionate share of the front: 240 against a ~560-980
// budget was 33-43%, vs. the footer's actual ~7% of the physical card height
// (0.28in of 4in, see --recipe-card-footer-reserve), which tipped otherwise
// comfortably-fitting recipes into a needless back side.
const SOURCE_URL_FOOTER_RESERVE: Record<PrintCardSize, number> = {
  letter: 260,
  "card-6x4": 90,
};

const CONTINUATION_FLOW_BUDGET: Record<
  PrintCardSize,
  Record<
    CardSectionLayout,
    {
      total: number;
      ingredients: number;
      ingredientsOnly: number;
      instructions: number;
      instructionsOnly: number;
    }
  >
> = {
  letter: {
    standard: {
      total: 3600,
      ingredients: 1900,
      ingredientsOnly: 3400,
      instructions: 3200,
      instructionsOnly: 5600,
    },
    stacked: {
      total: 4200,
      ingredients: 2600,
      ingredientsOnly: 4400,
      instructions: 3400,
      instructionsOnly: 6000,
    },
  },
  "card-6x4": {
    standard: {
      total: 1250,
      ingredients: 760,
      ingredientsOnly: 1280,
      instructions: 980,
      instructionsOnly: 2400,
    },
    stacked: {
      total: 1150,
      ingredients: 760,
      ingredientsOnly: 1240,
      instructions: 860,
      instructionsOnly: 2350,
    },
  },
};

// Hard item caps guard against many-but-tiny steps overflowing the fixed card
// height (the length-aware budget above handles the usual case). Keep these
// loose so short recipes stay on one side instead of spilling onto the back.
const FRONT_SECTION_LIMITS: Partial<
  Record<
    PrintCardSize,
    {
      withoutPhoto: { ingredients: number; instructions: number };
      withPhoto: { ingredients: number; instructions: number };
    }
  >
> = {
  "card-6x4": {
    withoutPhoto: { ingredients: 12, instructions: 9 },
    withPhoto: { ingredients: 10, instructions: 6 },
  },
};

interface SplitRecipeResult {
  frontIngredients: Recipe["ingredients"];
  frontInstructions: Recipe["instructions"];
  backIngredients: Recipe["ingredients"];
  backInstructions: Recipe["instructions"];
  frontLayout: CardSectionLayout;
  backLayout: CardSectionLayout;
}

/** The source link as it prints: tracking tags and `https://www.` dropped
    (see lib/sourceUrl), so an ad-tagged link is one line, not three. */
export function sourceLabel(recipe: Recipe): string | null {
  return printableSourceUrl(recipe.sourceUrl);
}

/** The card's meta line, bit by bit: the time, then servings and oven each
    with its label (the cook's own, or none: "4" for a removed "Serves"),
    kept apart so each is sized as its own part. */
/** The time a recipe prints: the first of total, cook and prep, tidied, or a
    write-in blank (`WRITE_IN`) that prints the label alone. */
export function factTime(recipe: Recipe): string {
  const raw = recipe.totalTime || recipe.cookTime || recipe.prepTime;
  return isWriteIn(raw) ? WRITE_IN : formatRecipeTime(raw) || "";
}

/** The oven temperature a recipe prints, tidied, or a write-in blank. */
export function factOven(recipe: Recipe): string {
  return isWriteIn(recipe.ovenTemp) ? WRITE_IN : formatOvenTemp(recipe.ovenTemp);
}

export function metaParts(recipe: Recipe, book?: BookWords): Array<{ label?: string; value: string }> {
  const bits: Array<{ label?: string; value: string }> = [];
  // A write-in time has no label of its own on a card, so it is left out.
  const time = factTime(recipe).trim();
  if (time) bits.push({ value: time });
  const serves = recipe.servings ?? recipe.yield;
  if (serves) bits.push({ label: recipeLabel(recipe, "servings", book) || undefined, value: String(serves) });
  const oven = factOven(recipe);
  if (oven) bits.push({ label: recipeLabel(recipe, "oven", book) || undefined, value: oven });
  return bits;
}

export function ingredientText(ing: Recipe["ingredients"][number]): string {
  if (ing.raw) return ing.raw;
  const amount = [ing.amount, ing.unit].filter(Boolean).join(" ");
  return [amount, ing.name].filter(Boolean).join(" ") + (ing.note ? `, ${ing.note}` : "");
}

// Splits a flat, ordered sequence of real rendered heights into two newspaper
// columns: column 1 gets items[0..k), column 2 gets items[k..n). This is a
// balanced-bisection problem (find the single cut point whose prefix sum is
// closest to half the total), not a bin-packing/greedy-interleave one — the
// latter would scatter items across columns out of reading order (e.g. 1,3,5
// in column 1 and 2,4,6 in column 2), which is wrong for content that reads
// top-to-bottom-then-left-to-right. `heights` must already account for any
// item that has to stay glued to what precedes it (e.g. a section title glued
// to its first item) — glue it into one height before calling this.
//
// `groups`, when given, says which section each item belongs to (a recipe's
// "Chicken filling", "Biscuit dough"). Balance alone once cut a pot pie's
// filling one line from its end, so "1/3 cup frozen baby peas" headed the
// right column above "Biscuit dough", read as a biscuit ingredient, and the
// cook had no way to move it back. So with sections:
//   1. a break between two sections wins when it leaves the columns no more
//      than two lines further apart than the most even break (one line either
//      side of half, `BOUNDARY_SLACK_LINES`);
//   2. otherwise a break inside a section leaves at least two of its lines on
//      each side, so no section's first or last line sits alone.
// If no break meets rule 2 (every section too short to split, like the last
// three steps on a continued page), balance alone decides: leaving the second
// column empty is never the answer while there are two items to place. A list
// with one section, or none, only gets rule 2.
/** How close two cuts' balance has to be to count as a tie, in px. */
const SPLIT_TIE_PX = 0.5;
/** How far past the most even break a between-sections break may land and
    still win, in lines either side of half (so two lines between columns). */
const BOUNDARY_SLACK_LINES = 1;
/** The fewest lines of a section a break inside it may leave on either side. */
const MIN_SECTION_LINES_EACH_SIDE = 2;

/** The typical line: the median height, so a heading glued to its first line,
    or one long wrapped line, does not stretch it. */
function medianHeight(heights: number[]): number {
  const sorted = [...heights].sort((a, b) => a - b);
  return sorted[Math.floor((sorted.length - 1) / 2)];
}

/** Of `cuts`, the last one within half a pixel of the most even. */
function evenestCut(cuts: number[], diffs: number[]): number {
  const best = Math.min(...cuts.map((k) => diffs[k - 1]));
  // Two cuts can balance exactly (a titled chunk, three plain lines, a titled
  // chunk: the middle line's top and bottom sit equally far from half). Taking
  // whichever reads a hair smaller handed the choice to sub-pixel noise, which
  // WebKit changes between one measurement of the same lines and the next, so
  // a card re-split its columns after a print. Anything within half a pixel of
  // the best is the same balance to the eye; of those, take the last cut, the
  // taller first column, as CSS column balancing does.
  for (let i = cuts.length - 1; i >= 0; i--) {
    if (diffs[cuts[i] - 1] - best <= SPLIT_TIE_PX) return cuts[i];
  }
  return cuts[cuts.length - 1];
}

export function splitIntoColumns(heights: number[], groups?: number[]): number {
  const n = heights.length;
  if (n === 0) return 0;

  const total = heights.reduce((sum, h) => sum + h, 0);
  const target = total / 2;

  // Column 1 always gets at least one item (k starts at 1) — an empty first
  // column below a full second one isn't a balance CSS's column-fill:balance
  // would ever produce, and isn't better-balanced by any measure once there's
  // real content to place.
  const diffs: number[] = [];
  let prefix = 0;
  for (let k = 1; k <= n; k++) {
    prefix += heights[k - 1];
    diffs.push(Math.abs(prefix - target));
  }
  const everyCut = Array.from({ length: n }, (_, i) => i + 1);
  if (!groups || groups.length !== n) return evenestCut(everyCut, diffs);

  // Lines of each item's section before it (inclusive) and after it.
  const seenBefore: number[] = [];
  const counts = new Map<number, number>();
  groups.forEach((g, i) => {
    counts.set(g, (counts.get(g) ?? 0) + 1);
    seenBefore[i] = counts.get(g)!;
  });
  const between = (k: number) => k < n && groups[k - 1] !== groups[k];
  const keepsSectionsWhole = (k: number) => {
    if (between(k)) return true;
    const before = seenBefore[k - 1];
    const after = counts.get(groups[k])! - before;
    return before >= MIN_SECTION_LINES_EACH_SIDE && after >= MIN_SECTION_LINES_EACH_SIDE;
  };

  // k === n (nothing in column 2) is not a way to keep a section whole.
  const allowed = everyCut.filter((k) => k < n && keepsSectionsWhole(k));
  if (allowed.length === 0) return evenestCut(everyCut, diffs);
  const bestDiff = Math.min(...everyCut.map((k) => diffs[k - 1]));
  const slack = BOUNDARY_SLACK_LINES * medianHeight(heights);
  const boundaries = allowed.filter((k) => between(k) && diffs[k - 1] <= bestDiff + slack);
  return evenestCut(boundaries.length > 0 ? boundaries : allowed, diffs);
}

export function sectionGroups<T extends { section?: string }>(items: T[]) {
  const groups: Array<{ title?: string; items: T[] }> = [];
  for (const item of items) {
    const title = item.section?.trim() || undefined;
    const previous = groups[groups.length - 1];
    if (previous && previous.title === title) {
      previous.items.push(item);
    } else {
      groups.push({ title, items: [item] });
    }
  }
  return groups;
}

export interface ColumnChunk<T> {
  item: T;
  /** Index into the original flat items array (e.g. recipe.ingredients). */
  index: number;
  /** Set only on a group's first item — the chunk `splitIntoColumns` should measure with its title glued on. */
  groupTitle?: string;
  /** Groups consecutive chunks that belong to the same section group, so a renderer knows where to open/close a group wrapper. */
  groupId: number;
}

// Flattens `sectionGroups`' output back into one ordered sequence, one chunk
// per item, tagging each group's first item with its title (the unit
// `splitIntoColumns` should measure as one glued block) and every chunk with
// a stable `groupId` (so a column renderer, walking its own slice of this
// list, knows where one section group's wrapper ends and the next begins —
// independent of which chunks a given column ends up holding).
export function buildColumnChunks<T>(
  groups: Array<{ title?: string; items: T[] }>,
  indexOf: (item: T) => number,
): ColumnChunk<T>[] {
  const chunks: ColumnChunk<T>[] = [];
  groups.forEach((group, groupId) => {
    group.items.forEach((item, i) => {
      chunks.push({ item, index: indexOf(item), groupTitle: i === 0 ? group.title : undefined, groupId });
    });
  });
  return chunks;
}

function textCost(value: string): number {
  // The markers are not printed, so they must not be counted. This is the
  // pre-measurement GUESS; the DOM probe that follows renders the real
  // `<strong>`/`<em>` and has the last word on where a page breaks.
  const printed = stripRichText(value);
  return printed.length + Math.max(0, printed.split(/\s+/).length - 1) * 2;
}

function totalTextCost<T>(items: T[], label: (item: T) => string): number {
  return items.reduce((total, item) => total + textCost(label(item)), 0);
}

/**
 * A full-width ingredient list splits into two columns only from this many
 * lines. A handful split in two reads as two scraps with a gap between, so
 * fewer stay in one column down the left.
 */
export const MIN_INGREDIENTS_FOR_COLUMNS = 6;

function ingredientLayoutCost(
  ingredients: Recipe["ingredients"],
  layout: CardSectionLayout,
): number {
  const columnDivisor =
    layout === "stacked" && ingredients.length >= MIN_INGREDIENTS_FOR_COLUMNS ? 2 : 1;
  return (
    totalTextCost(ingredients, ingredientText) / columnDivisor +
    sectionGroups(ingredients).length * 36
  );
}

// A rendered section header (the `<h3>` between groups) costs vertical space the
// raw text length doesn't capture, so charge it when an item opens a new section
// on a face. Without this, a face that lands on several section boundaries (e.g.
// "Prep" then "Cook" steps) silently overflows. The charge is in the same units
// as the size's instruction budget, so it scales with the card: a letter step is
// far bigger than a 6x4 step, so its header reserve is bigger too.
const SECTION_HEADER_COST: Record<PrintCardSize, number> = {
  letter: 320,
  "card-6x4": 130,
};

function linearCost(costs: number[]): number {
  return costs.reduce((sum, cost) => sum + cost, 0);
}

function flowedColumnCost(costs: number[], budget: number): number {
  if (costs.length === 0) return 0;

  const columnCount = 2;
  const columns = [0];

  for (const cost of costs) {
    const lastIndex = columns.length - 1;
    const last = columns[lastIndex];

    if (last > 0 && last + cost > budget) {
      if (columns.length >= columnCount) return budget + cost;
      columns.push(cost);
    } else {
      columns[lastIndex] += cost;
    }
  }

  return Math.max(...columns);
}

// Shared engine behind `splitByBudget` (single running total) and
// `splitByFlowedColumnBudget` (two-column newspaper flow) — both walk the
// same list once, charging each item's text cost plus a section-header
// surcharge when it opens a new section, and differ only in how "does this
// still fit" is measured against the budget.
function splitByCostBudget<T>(
  items: T[],
  budget: number,
  label: (item: T) => string,
  costOf: (costs: number[]) => number,
  maxFrontItems = Number.POSITIVE_INFINITY,
  sectionOf?: (item: T) => string | undefined,
  sectionCost = 0,
  // By default the first item is always placed so callers that loop (e.g.
  // continuation faces) keep making progress even when one item exceeds the
  // budget. Front faces pass `strict` so a section that doesn't fit isn't forced
  // on — it can simply start on the next face — which avoids a lone overflowing
  // item that gets clipped.
  strict = false,
) {
  if (!Number.isFinite(budget)) return { front: items, back: [] };

  const front: T[] = [];
  const back: T[] = [];
  const costs: number[] = [];
  let overflowStarted = false;
  let frontSection: string | undefined;

  for (const item of items) {
    const section = sectionOf?.(item)?.trim() || undefined;
    const opensSection = sectionOf !== undefined && section !== undefined && section !== frontSection;
    const cost = textCost(label(item)) + (opensSection ? sectionCost : 0);
    const tooMany = front.length >= maxFrontItems;
    const tooBig = costOf([...costs, cost]) > budget && (strict || front.length > 0);
    if (overflowStarted || tooMany || tooBig) {
      overflowStarted = true;
      back.push(item);
    } else {
      front.push(item);
      costs.push(cost);
      frontSection = section;
    }
  }

  return { front, back };
}

function splitByBudget<T>(
  items: T[],
  budget: number,
  label: (item: T) => string,
  maxFrontItems = Number.POSITIVE_INFINITY,
  sectionOf?: (item: T) => string | undefined,
  sectionCost = 0,
  strict = false,
) {
  return splitByCostBudget(items, budget, label, linearCost, maxFrontItems, sectionOf, sectionCost, strict);
}

function splitByFlowedColumnBudget<T>(
  items: T[],
  budget: number,
  label: (item: T) => string,
  maxFrontItems = Number.POSITIVE_INFINITY,
  sectionOf?: (item: T) => string | undefined,
  sectionCost = 0,
  strict = false,
) {
  return splitByCostBudget(
    items,
    budget,
    label,
    (costs) => flowedColumnCost(costs, budget),
    maxFrontItems,
    sectionOf,
    sectionCost,
    strict,
  );
}

function splitInstructionsByAvailableSpace(
  instructions: Recipe["instructions"],
  budget: number,
  size: PrintCardSize,
  maxFrontItems = Number.POSITIVE_INFINITY,
  strict = false,
  twoColumn = false,
) {
  if (budget < 160) {
    return { front: [] as Recipe["instructions"], back: instructions };
  }

  const split = twoColumn ? splitByFlowedColumnBudget : splitByBudget;

  return split(
    instructions,
    budget,
    (step) => step.text,
    maxFrontItems,
    (step) => step.section,
    SECTION_HEADER_COST[size],
    strict,
  );
}

// The source-link footer reserve (see `SOURCE_URL_FOOTER_RESERVE`) is charged
// against every field of a front budget the same way, so both front-splitting
// functions borrow this instead of repeating the per-field subtraction.
function applyReserve<T extends Record<string, number>>(budget: T, reserve: number): T {
  const result = {} as T;
  for (const key of Object.keys(budget) as Array<keyof T>) {
    result[key] = Math.max(0, budget[key] - reserve) as T[keyof T];
  }
  return result;
}

function mergeNumberRecord<T extends Record<string, number>>(
  base: T,
  override: Partial<T> | undefined,
): T {
  return { ...base, ...override };
}

function stackedFrontLimitsFor(
  size: PrintCardSize,
  hasPhoto: boolean,
  template?: RecipePrintTemplate,
) {
  const photoKey = hasPhoto ? "withPhoto" : "withoutPhoto";
  return mergeNumberRecord(
    STACKED_FRONT_LIMITS[size][photoKey],
    TEMPLATE_STACKED_FRONT_LIMIT_OVERRIDES[template ?? "classic"]?.[size]?.[photoKey],
  );
}

function splitStandardFront(
  recipe: Recipe,
  size: PrintCardSize,
  hasPhoto: boolean,
  hasSourceUrl: boolean,
  k: number,
): SplitRecipeResult {
  const baseBudget = scaleBudget(
    hasPhoto ? FRONT_SECTION_BUDGET[size].withPhoto : FRONT_SECTION_BUDGET[size].withoutPhoto,
    k,
  );
  const frontBudget = applyReserve(baseBudget, hasSourceUrl ? SOURCE_URL_FOOTER_RESERVE[size] : 0);
  const baseLimits = hasPhoto
    ? FRONT_SECTION_LIMITS[size]?.withPhoto
    : FRONT_SECTION_LIMITS[size]?.withoutPhoto;
  const frontLimits = baseLimits ? scaleLimits(baseLimits, k) : undefined;
  const ingredients = splitByBudget(
    recipe.ingredients,
    frontBudget.ingredients,
    ingredientText,
    frontLimits?.ingredients,
  );
  const instructions = splitInstructionsByAvailableSpace(
    recipe.instructions,
    frontBudget.instructions,
    size,
    frontLimits?.instructions,
    true,
  );
  const ingredientsOverflow = ingredients.back.length > 0;

  return {
    frontIngredients: ingredients.front,
    frontInstructions: ingredientsOverflow ? ([] as Recipe["instructions"]) : instructions.front,
    backIngredients: ingredients.back,
    backInstructions: ingredientsOverflow ? recipe.instructions : instructions.back,
    frontLayout: "standard",
    backLayout: "standard",
  };
}

function splitStackedFront(
  recipe: Recipe,
  size: PrintCardSize,
  hasPhoto: boolean,
  hasSourceUrl: boolean,
  template: RecipePrintTemplate | undefined,
  k: number,
): SplitRecipeResult {
  const baseBudget = scaleBudget(
    hasPhoto ? STACKED_FRONT_BUDGET[size].withPhoto : STACKED_FRONT_BUDGET[size].withoutPhoto,
    k,
  );
  const gutterReserve = TEMPLATE_STACKED_FRONT_GUTTER_RESERVE[template ?? "classic"]?.[size] ?? 0;
  const frontBudget = applyReserve(
    baseBudget,
    (hasSourceUrl ? SOURCE_URL_FOOTER_RESERVE[size] : 0) + gutterReserve,
  );
  const frontLimits = scaleLimits(stackedFrontLimitsFor(size, hasPhoto, template), k);

  // Ingredients only reserve their smaller share when they finish on the front
  // and leave room for steps to begin. If they overflow that share they won't
  // finish here anyway — and steps must wait until ingredients end — so let them
  // run to the fuller `ingredientsOnly` budget rather than wrap early and strand
  // the lower half of the page.
  const shared = splitByBudget(
    recipe.ingredients,
    frontBudget.ingredients,
    ingredientText,
    frontLimits.ingredients,
  );
  const ingredients =
    shared.back.length > 0
      ? splitByBudget(
          recipe.ingredients,
          frontBudget.ingredientsOnly,
          ingredientText,
          frontLimits.ingredients,
        )
      : shared;

  if (ingredients.back.length > 0) {
    // Ingredients spill past the front, so every step continues on later faces.
    return {
      frontIngredients: ingredients.front,
      frontInstructions: [] as Recipe["instructions"],
      backIngredients: ingredients.back,
      backInstructions: recipe.instructions,
      frontLayout: "stacked",
      backLayout: "stacked",
    };
  }

  const ingredientHeightCost = ingredientLayoutCost(ingredients.front, "stacked");
  const remainingInstructionBudget = Math.min(
    frontBudget.instructions,
    frontBudget.total - ingredientHeightCost,
  );
  const instructions = splitInstructionsByAvailableSpace(
    recipe.instructions,
    remainingInstructionBudget,
    size,
    frontLimits.instructions,
    true,
    true,
  );

  return {
    frontIngredients: ingredients.front,
    frontInstructions: instructions.front,
    backIngredients: [] as Recipe["ingredients"],
    backInstructions: instructions.back,
    frontLayout: "stacked",
    backLayout: "stacked",
  };
}

function splitRecipe(
  recipe: Recipe,
  size: PrintCardSize,
  options: SplitOptions = {},
): SplitRecipeResult {
  const { hasPhoto = false, showSourceUrl = false, template, forceStacked = false, sideBySide = false, fontScale } = options;
  const hasSourceUrl = showSourceUrl && Boolean(sourceLabel(recipe));
  const k = budgetScale(fontScale);
  // A card that prints notes is stacked, notes or no spill (Amelia,
  // 2026-11-23): two columns with the notes run across under both read as
  // three blocks, and a note that spilled left the side-by-side front beside
  // a back holding only notes.
  const hasNotes = Boolean(options.tail?.length);

  // Chosen, not guessed: whatever doesn't fit continues side by side.
  if (sideBySide && !forceStacked) {
    return splitStandardFront(recipe, size, hasPhoto, hasSourceUrl, k);
  }

  if (!forceStacked && !hasNotes) {
    const standardSplit = splitStandardFront(recipe, size, hasPhoto, hasSourceUrl, k);

    // Side-by-side is only used when the whole recipe fits on the front. The
    // moment anything spills onto another side, switch to the stacked layout
    // (full-width ingredients, then steps) so every face fills top-to-bottom.
    // Continuing a side-by-side split leaves a tall column beside a short one,
    // which is where the awkward half-empty pages came from.
    const fitsOnFront =
      standardSplit.backIngredients.length === 0 &&
      standardSplit.backInstructions.length === 0;
    if (fitsOnFront) {
      return standardSplit;
    }
  }

  return splitStackedFront(recipe, size, hasPhoto, hasSourceUrl, template, k);
}

export function recipeNeedsBackSide(
  recipe: Recipe,
  size: PrintCardSize,
  options?: SplitOptions,
): boolean {
  const { backIngredients, backInstructions } = splitRecipe(recipe, size, options);
  return backIngredients.length > 0 || backInstructions.length > 0;
}

export interface RecipeFace {
  ingredients: Recipe["ingredients"];
  instructions: Recipe["instructions"];
  layout: CardSectionLayout;
  /**
   * What prints after the steps on this face (lib/recipeFields.ts
   * `tailFields`): whole blocks, never split. Absent or empty on every face
   * of a recipe whose theme shows nothing there, which is the split exactly
   * as it was before.
   */
  tail?: string[];
  /**
   * Shrink-to-fit factor for this face's content, 1 = unscaled. Set only by
   * the measurement pass, and only for a face that pagination genuinely
   * cannot rescue: one whose remaining content is a single unbreakable item
   * still taller than the card. Moving that item to its own face doesn't help
   * — it overflows there too — so the sole remaining lever is smaller type.
   */
  contentScale?: number;
  /**
   * The same last resort for the header: a front face whose title alone is
   * taller than the card (a long title beside a photo, at a big text size)
   * has nothing left to move, so its title is set smaller. Multiplies the
   * title's own size (`--recipe-title-fit` in print.css), never the photo or
   * the lists. 1 = unscaled.
   */
  titleFit?: number;
}

export interface RecipeFaces {
  front: RecipeFace;
  back: RecipeFace | null;
  pages: RecipeFace[];
  hasBack: boolean;
}

/**
 * The parts of a recipe a drag can run across: the rows, and the headings that
 * label a run of them. A title or a cook time is a field of its own and has no
 * place in a range.
 */
export type RecipeCardLineTarget =
  | { kind: "ingredient"; index: number }
  | { kind: "step"; index: number }
  | { kind: "ingredientSection"; index: number }
  | { kind: "instructionSection"; index: number };

export type RecipeCardEditTarget =
  | { kind: "title" }
  /** The website's description and the cook's note as one paragraph
      (a cookbook page's headnote, lib/recipeNote.ts). */
  | { kind: "description" }
  /** One field on its own (lib/recipeFields.ts). */
  | { kind: "field"; field: RecipeFieldId }
  | { kind: "cookTime" }
  | { kind: "servings" }
  | { kind: "ovenTemp" }
  | { kind: "image" }
  | { kind: "sourceUrl" }
  | { kind: "ingredient"; index: number }
  | { kind: "step"; index: number }
  | { kind: "ingredientSection"; index: number }
  | { kind: "instructionSection"; index: number }
  /** One line of the notes printed after the steps, by its place in the
      stored note (lib/noteLines.ts), and a line that is a section title. */
  | { kind: "noteLine"; index: number }
  | { kind: "noteSection"; index: number }
  | { kind: "ingredientsHeading" }
  | { kind: "stepsHeading" }
  | { kind: "notesHeading" }
  | { kind: "label"; label: RecipeLabelKind };

export interface RecipeCardInlineEdit {
  /* No photo fields. A recipe's photo is changed from the page toolbar, which
     owns the only copy of that dialog — the card itself has nothing to say
     about it any more. */
  editingTarget: RecipeCardEditTarget | null;
  value: string;
  onFocusTarget: (target: RecipeCardEditTarget, value: string) => void;
  onValueChange: (value: string) => void;
  onCommit: (value?: string) => void;
  /** Body ↔ heading for the field being edited (see `setLineKind`). */
  /** `liveValue` is the field's own current text. The rich fields are
      uncontrolled, so the editor's state copy is stale the moment typing
      starts — callers with access to the focused field pass what is really in
      it. */
  onSetLineKind: (
    target: RecipeCardEditTarget,
    kind: "body" | "heading",
    liveValue?: string,
  ) => void;
  /** How the recipe being edited marks each of its lists (lib/recipeLists.ts). */
  lists?: Record<RecipeList, ListStyle | null>;
  /** One list as bullets, numbers or unmarked (null). Saves what's being
      typed with it (`liveValue`, as `onSetLineKind`), and the line stays
      open, its marker beside it. */
  onSetList: (list: RecipeList, style: ListStyle | null, liveValue?: string) => void;
  onCancel: () => void;
  /** A heading supplies its own section when inserting before its first row. */
  onInsertIngredient: (index: number, section?: string) => void;
  onInsertStep: (index: number, section?: string) => void;
  /** A blank note line at `index`, open to type in. */
  onInsertNote: (index: number) => void;
  onSplitLine: (target: RecipeCardEditTarget, before: string, after: string) => void;
  /**
   * Every line a selection ran across, gone in one go.
   *
   * Deleting a section used to be one line at a time: select the text, delete
   * it, watch the row disappear, click the next one. A heading in the range
   * loses its label rather than its rows, because a heading IS a label on a
   * run (see `promoteLineToSection`) and the rows under it are their own
   * entries in the same selection.
   */
  onDeleteLines: (targets: RecipeCardLineTarget[]) => void;
  /**
   * The same lines as plain text, for Copy on the selected-lines bar and for
   * Ctrl+C over them (lib/recipeText.ts). Absent on cards that are only drawn.
   */
  copyLinesText?: (targets: RecipeCardLineTarget[]) => string;
  /**
   * The "Printed with RecipePrinter" line was clicked. It reads as one more
   * editable line, but removing it is a Pro benefit, so the click opens the
   * upgrade dialog instead of a field. Absent when there's no line to remove.
   */
  onRemoveBranding?: () => void;
}

function continuationFaces(
  ingredients: Recipe["ingredients"],
  instructions: Recipe["instructions"],
  size: PrintCardSize,
  layout: CardSectionLayout,
  k = 1,
): RecipeFace[] {
  const budget = scaleBudget(CONTINUATION_FLOW_BUDGET[size][layout], k);
  const pages: RecipeFace[] = [];
  let remainingIngredients = ingredients;
  let remainingInstructions = instructions;

  while (remainingIngredients.length > 0 || remainingInstructions.length > 0) {
    // Ingredients share a face with steps only when they finish on it; the
    // smaller `ingredients` share keeps room for steps below. If they overflow
    // that share (or no steps remain), give them the fuller `ingredientsOnly`
    // budget so the face fills instead of wrapping ingredients early.
    const shared = splitByBudget(
      remainingIngredients,
      budget.ingredients,
      ingredientText,
    );
    const ingredientPage =
      shared.back.length > 0 || remainingInstructions.length === 0
        ? splitByBudget(remainingIngredients, budget.ingredientsOnly, ingredientText)
        : shared;
    const hasMoreIngredients = ingredientPage.back.length > 0;
    const ingredientHeightCost = ingredientLayoutCost(ingredientPage.front, layout);
    const instructionBudget =
      hasMoreIngredients
        ? 0
        : ingredientPage.front.length === 0
          ? budget.instructionsOnly
          : Math.min(budget.instructions, budget.total - ingredientHeightCost);
    const instructionsRenderInColumns =
      layout === "stacked" || ingredientPage.front.length === 0;
    const instructionPage = hasMoreIngredients
      ? { front: [] as Recipe["instructions"], back: remainingInstructions }
      : splitInstructionsByAvailableSpace(
          remainingInstructions,
          instructionBudget,
          size,
          Number.POSITIVE_INFINITY,
          false,
          instructionsRenderInColumns,
        );

    pages.push({
      ingredients: ingredientPage.front,
      instructions: instructionPage.front,
      layout,
    });

    remainingIngredients = ingredientPage.back;
    remainingInstructions = instructionPage.back;
  }

  return pages;
}

/* ── Cookbook page-layout planning (Phase 2b) ──────────────────────────────
   Pure planning of how a section's recipes fall onto physical sheets, given
   each recipe's resolved page layout and its measured face COUNT. Kept DOM-free
   and out of the `usePrintSheets` hook so the risky part — inserting photo
   pages, keeping reading order — is unit-testable. The hook resolves each
   `frontFace`/`backFace` index back to a real `RecipeFace` and attaches the
   recipe/label/queueIndex.

   Rules (a cookbook always gives each recipe its own full page):
   - `full`/`image-spread` → one card per sheet; the card's overflow continues
     on its own back only when the job is duplex (`continueOnBack`).
   - `image-spread` prepends a full-bleed facing photo page (only if a hero
     image exists, or the item asks for a placeholder), then the card page(s). */
export interface CookbookPlanItem {
  id: string;
  layout: RecipePageLayout;
  /** Number of measured faces at the recipe's effective size (>=1). */
  faceCount: number;
  /** Facing-page image for `image-spread`; absent = no photo page emitted. */
  heroImageUrl?: string;
}

export interface CookbookPlanRecipeSlot {
  kind: "recipe";
  itemId: string;
  /** Index into the recipe's face list for the front of this slot. */
  frontFace: number;
  /** Index for the duplex back, or null when this slot is single-sided. */
  backFace: number | null;
  /** Total faces the recipe has (so the renderer knows `hasBack`). */
  faceCount: number;
}

export interface CookbookPlanImageSlot {
  kind: "image";
  itemId: string;
  heroImageUrl: string;
}

export type CookbookPlanSlot = CookbookPlanRecipeSlot | CookbookPlanImageSlot;

export interface CookbookPlanSheet {
  slots: (CookbookPlanSlot | null)[];
  /** `image` = a full-bleed facing photo page (image-spread). */
  layoutKind?: "image";
  backGroupNeeded: boolean;
}

function planFullRecipe(item: CookbookPlanItem, continueOnBack: boolean): CookbookPlanSheet[] {
  const out: CookbookPlanSheet[] = [];
  const faceCount = Math.max(1, item.faceCount);
  let idx = 0;
  while (idx < faceCount) {
    const front = idx;
    idx += 1;
    let back: number | null = null;
    if (continueOnBack && idx < faceCount) {
      back = idx;
      idx += 1;
    }
    out.push({
      slots: [{ kind: "recipe", itemId: item.id, frontFace: front, backFace: back, faceCount }],
      backGroupNeeded: back !== null,
    });
  }
  return out;
}

export function planCookbookSection(
  items: CookbookPlanItem[],
  { continueOnBack }: { continueOnBack: boolean },
): CookbookPlanSheet[] {
  const out: CookbookPlanSheet[] = [];
  let i = 0;
  while (i < items.length) {
    const item = items[i];

    if (item.layout === "image-spread") {
      if (item.heroImageUrl) {
        out.push({
          layoutKind: "image",
          backGroupNeeded: false,
          slots: [{ kind: "image", itemId: item.id, heroImageUrl: item.heroImageUrl }],
        });
      }
      out.push(...planFullRecipe(item, continueOnBack));
      i += 1;
      continue;
    }

    out.push(...planFullRecipe(item, continueOnBack));
    i += 1;
  }
  return out;
}

/* ── Book imposition — pages → two-page spreads (Phase 1) ───────────────────
   Cookbook mode reads as an open book: one SPREAD (left/verso + right/recto) at
   a time. This pure pass groups the ordered page list into spreads with real
   book parity, so the on-screen deck can render two facing pages. It decides
   grouping ONLY (which page sits left vs right, where a blank filler goes) — the
   pages themselves are unchanged, and print still emits one page per sheet.

   Rules:
   - The front cover and back cover each stand alone (no facing page).
   - Body pages fill left→right in their natural order.
   - No blank sheets are inserted to force chapter, TOC, image, or recipe parity.
   - A trailing null is preview-only presentation for an incomplete spread; it
     never becomes a physical `PageSheet` or printed page. */
export type BookPageKind =
  | "cover"
  | "dedication"
  | "back"
  | "chapter"
  | "section-photo"
  | "image-photo"
  | "toc"
  | "content";

export interface BookSpread {
  /** Index (into the input array) of the left/verso page, or null for a blank. */
  left: number | null;
  /** Index of the right/recto page, or null for a blank. */
  right: number | null;
  /** A standalone cover/back-cover page — shown as one centered page, no facing. */
  single: boolean;
}

export function assembleSpreads(pages: BookPageKind[]): BookSpread[] {
  const spreads: BookSpread[] = [];
  let start = 0;
  let end = pages.length;

  if (pages[start] === "cover") {
    spreads.push({ left: null, right: start, single: true });
    start += 1;
  }
  let backSpread: BookSpread | null = null;
  if (end - 1 >= start && pages[end - 1] === "back") {
    backSpread = { left: end - 1, right: null, single: true };
    end -= 1;
  }

  /**
   * Page 1 is a right-hand page, alone, whatever it is.
   *
   * No printer will put a page on the inside of the front cover, so the first
   * interior page always faces nothing. That is the dedication when there is
   * one, the first contents page when there is not, and the first page of the
   * body when there is neither. Everything after it pairs (2,3), (4,5).
   *
   * The one page that cannot go there is the first half of a pair that has to
   * lie open together: a recipe's photo, or a chapter opener with its art.
   * Standing that alone would put its partner overleaf, so page 1 is left
   * empty instead ({ left: null, right: null }), and closeSpreadGaps prints
   * it as a blank leaf.
   */
  if (start < end) {
    const opensPair =
      (pages[start] === "image-photo" && pages[start + 1] === "content") ||
      (pages[start] === "chapter" && pages[start + 1] === "section-photo");
    if (opensPair) {
      spreads.push({ left: null, right: null, single: true });
    } else {
      spreads.push({ left: null, right: start, single: true });
      start += 1;
    }
  }

  // Keep a full-photo page and the recipe immediately following it as one
  // atomic editorial spread. Other pages still flow naturally; a lone page
  // before an image spread is merely presented by itself in the preview and
  // does not create a printed padding sheet.
  let cursor = start;
  while (cursor < end) {
    if (pages[cursor] === "image-photo" && pages[cursor + 1] === "content") {
      spreads.push({ left: cursor, right: cursor + 1, single: false });
      cursor += 2;
      continue;
    }
    if (pages[cursor + 1] === "image-photo" && pages[cursor + 2] === "content") {
      spreads.push({ left: cursor, right: null, single: false });
      cursor += 1;
      continue;
    }
    // Keep a chapter opener and its facing full-page/grid photo as one atomic
    // spread — opener on the left/verso, photo on the right/recto. Same shape as
    // the image-spread pair above, with the realign lookahead so a stray page
    // can't split the opener from its photo.
    if (pages[cursor] === "chapter" && pages[cursor + 1] === "section-photo") {
      spreads.push({ left: cursor, right: cursor + 1, single: false });
      cursor += 2;
      continue;
    }
    if (pages[cursor + 1] === "chapter" && pages[cursor + 2] === "section-photo") {
      spreads.push({ left: cursor, right: null, single: false });
      cursor += 1;
      continue;
    }
    /**
     * A contents that runs long is still ONE thing, so its pages pair only with
     * each other — two to a spread, and an odd last page by itself.
     *
     * Typed as `content` before this, the contents flowed like any other page:
     * page two of a three-page contents would pair with the first chapter
     * opener, so a spread was half table-of-contents and half book. Two pages
     * that are read as one opening should be selected as one.
     *
     * The lookahead below keeps a preceding page (a dedication, say) from being
     * dragged into the contents' first spread, exactly as the image-spread and
     * chapter-opener rules above protect their own pairs.
     */
    if (pages[cursor] === "toc") {
      const pairs = pages[cursor + 1] === "toc" && cursor + 1 < end;
      spreads.push({ left: cursor, right: pairs ? cursor + 1 : null, single: false });
      cursor += pairs ? 2 : 1;
      continue;
    }
    /**
     * Only a contents that RUNS LONG needs its preceding page held back. A
     * one-page contents has nothing to pair with itself, so reserving a spread
     * for it produced two half-empty openings in a row — the dedication facing
     * a blank, then the contents facing a blank — where the two belong side by
     * side. That is also how a printed book sets them.
     */
    if (pages[cursor + 1] === "toc" && pages[cursor + 2] === "toc") {
      spreads.push({ left: cursor, right: null, single: false });
      cursor += 1;
      continue;
    }
    spreads.push({
      left: cursor,
      right: cursor + 1 < end ? cursor + 1 : null,
      single: false,
    });
    cursor += 2;
  }

  if (backSpread) spreads.push(backSpread);
  return spreads;
}

/**
 * The front/back faces a recipe splits into at a given size. The print page's
 * on-screen navigator renders these faces directly and is also what prints
 * (via `@media print`), so there's no separate print-only render to drift.
 */
export function getRecipeFaces(
  recipe: Recipe,
  size: PrintCardSize,
  options?: SplitOptions,
): RecipeFaces {
  const split = splitRecipe(recipe, size, options);
  const front = {
    ingredients: split.frontIngredients,
    instructions: split.frontInstructions,
    layout: split.frontLayout,
  };
  const continuations = continuationFaces(
    split.backIngredients,
    split.backInstructions,
    size,
    split.backLayout,
    budgetScale(options?.fontScale),
  );
  const pages: RecipeFace[] = [front, ...continuations];
  if (options?.tail?.length) {
    const last = pages.length - 1;
    pages[last] = { ...pages[last], tail: options.tail };
  }
  const hasBack = continuations.length > 0;
  return {
    front: pages[0],
    back: pages[1] ?? null,
    pages,
    hasBack,
  };
}
