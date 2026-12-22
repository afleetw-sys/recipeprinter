import type { ResolvedThemeLook } from "@/lib/themeLooks";
import type { PageSheet } from "@/lib/usePrintSheets";
import type { RecipePagePlacement } from "@/types/recipe";

/**
 * Customize theme's Layout: how ingredients and steps sit on a recipe page.
 *
 * - `auto`: side by side when the whole recipe fits on one page and has no
 *   notes, stacked otherwise (lib/recipeCardLayout.ts `splitRecipe`).
 * - `side`: side by side on every page; what doesn't fit carries on to the
 *   next page, still side by side.
 * - `stacked`: ingredients above the steps on every page.
 *
 * Stored per theme as two keys of the theme's look (lib/themeLooks.ts
 * `stacked` / `sideBySide`), never both.
 */
export type RecipeLayoutChoice = "auto" | "side" | "stacked";

export function layoutChoiceOf(look: Pick<ResolvedThemeLook, "stacked" | "sideBySide">): RecipeLayoutChoice {
  if (look.stacked) return "stacked";
  return look.sideBySide ? "side" : "auto";
}

/** The look change that picks `choice`: both keys, so one can't linger. */
export function layoutChange(choice: RecipeLayoutChoice): Pick<ResolvedThemeLook, "stacked" | "sideBySide"> {
  return { stacked: choice === "stacked", sideBySide: choice === "side" };
}

const CHOICES: readonly RecipeLayoutChoice[] = ["auto", "side", "stacked"];

/** A recipe's own layout, if its placement sets one it can read. A value it
    doesn't know (a later release's, or damaged data) follows the book. */
export function ownLayoutChoice(placement: Pick<RecipePagePlacement, "layout"> | undefined): RecipeLayoutChoice | undefined {
  const own = placement?.layout;
  return own && CHOICES.includes(own) ? own : undefined;
}

/**
 * How one recipe is laid out: its own choice when it has one (Recipe design's
 * This recipe, 2026-12-21), the book's otherwise. Every reader of the layout
 * goes through this, so the page, its measurer and the PDF can't disagree.
 */
export function recipeLayout(
  book: Pick<ResolvedThemeLook, "stacked" | "sideBySide">,
  placement: Pick<RecipePagePlacement, "layout"> | undefined,
): Pick<ResolvedThemeLook, "stacked" | "sideBySide"> {
  const own = ownLayoutChoice(placement);
  return own ? layoutChange(own) : { stacked: Boolean(book.stacked), sideBySide: Boolean(book.sideBySide) };
}

/** Whether some recipe in the job has a layout of its own other than Auto,
    which is Pro the way the book's is. Placements of deleted recipes don't
    count. */
export function recipeLayoutsCustomized(
  placements: Record<string, Pick<RecipePagePlacement, "layout">> | undefined,
  recipeIds: readonly string[],
): boolean {
  return recipeIds.some((id) => {
    const own = ownLayoutChoice(placements?.[id]);
    return own !== undefined && own !== "auto";
  });
}

/**
 * What Auto did with the recipes on screen. Auto's tile pictures what most of
 * them got, so picking it never shows one layout and prints the other: it
 * used to picture side by side while most recipes came out stacked, and
 * switching between it and Stacked changed nothing on the page (a customer
 * switched eight times, 2026-12-18).
 */
export type AutoLayoutOutcome =
  /** Every recipe fits on one page, side by side. */
  | { kind: "all-side"; count: number }
  /** One recipe, stacked because it runs past one page. */
  | { kind: "one-stacked-long" }
  /** One recipe, stacked because notes print under it. */
  | { kind: "one-stacked-notes" }
  /** Several recipes, all stacked. */
  | { kind: "all-stacked"; count: number }
  /** Several recipes, some each way. */
  | { kind: "mixed"; side: number; stacked: number }
  /** No recipes laid out yet. */
  | { kind: "none" };

/** Read off the sheets on screen: each recipe's first page says which way it went. */
export function autoLayoutOutcome(sheets: readonly PageSheet[]): AutoLayoutOutcome {
  let side = 0;
  let stackedLong = 0;
  let stackedNotes = 0;
  const seen = new Set<string>();
  for (const sheet of sheets) {
    for (const slot of sheet.slots) {
      if (slot?.kind !== "recipe" || slot.isContinuation || seen.has(slot.recipeId)) continue;
      seen.add(slot.recipeId);
      if (slot.front.layout === "standard") side += 1;
      else if (!slot.hasBack && slot.front.tail?.length) stackedNotes += 1;
      else stackedLong += 1;
    }
  }
  const stacked = stackedLong + stackedNotes;
  const total = side + stacked;
  if (total === 0) return { kind: "none" };
  if (stacked === 0) return { kind: "all-side", count: side };
  if (total === 1) return stackedNotes ? { kind: "one-stacked-notes" } : { kind: "one-stacked-long" };
  if (side === 0) return { kind: "all-stacked", count: stacked };
  return { kind: "mixed", side, stacked };
}

/** Whether Auto's tile should picture the stacked layout: what most recipes got. */
export function autoLooksStacked(outcome: AutoLayoutOutcome): boolean {
  switch (outcome.kind) {
    case "one-stacked-long":
    case "one-stacked-notes":
    case "all-stacked":
      return true;
    case "mixed":
      return outcome.stacked > outcome.side;
    default:
      return false;
  }
}

/** What Auto did with one recipe: the outcome read off its own pages. */
export function recipeAutoLayoutOutcome(sheets: readonly PageSheet[], recipeId: string): AutoLayoutOutcome {
  return autoLayoutOutcome(
    sheets.map((sheet) => ({
      ...sheet,
      slots: sheet.slots.map((slot) => (slot?.kind === "recipe" && slot.recipeId === recipeId ? slot : null)),
    })),
  );
}
