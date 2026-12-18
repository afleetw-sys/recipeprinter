import type { ResolvedThemeLook } from "@/lib/themeLooks";
import type { PageSheet } from "@/lib/usePrintSheets";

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

/**
 * What Auto did, for the line under the Layout tiles. Auto used to say only
 * "Automatic" while most recipes came out stacked, so switching between it
 * and Stacked changed nothing on the page and read as broken (a customer
 * switched eight times, 2026-12-18). The line says which way the recipes
 * went and why, so Auto never looks like it isn't working.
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
