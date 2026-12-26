import type { Recipe } from "@/types/recipe";
import { sessionStore } from "@/lib/storage";

/**
 * The recipes one import found, waiting for the cook to choose which to add.
 *
 * A roundup link (or any parse that answers with several recipes) asks when
 * something leaves some of them out (a free account adds one recipe outside a
 * cookbook, an unbought cookbook has its free preview size, and the free
 * imports left cap the rest), and whenever each recipe would count toward the
 * free imports, even in a book with room for them all (Amelia, 2026-12-14).
 * Every recipe added from it is one import, not the page: four recipes from
 * one link use four. Pro and a bought cookbook take everything without asking
 * (see `choiceLimit`). The picker (components/FoundRecipesDialog) also offers
 * the way to all of them: Pro, or buying the cookbook.
 *
 * The import is metered when it starts, but its meter entry only settles once
 * the cook has chosen: closing the picker settles it as a failure, so a link
 * they didn't want anything from never counts toward their free imports. The
 * second recipe on is put on record as its own import as it lands
 * (`countExtraImports` in lib/queue).
 *
 * It has to outlive the page: the picker's way to Pro goes through sign-in,
 * which is a redirect on a phone, and checkout can reload the page. Its
 * placeholder stays a live import through that reload (see `parseIsLive` in
 * lib/queue), rather than turning into an interrupted one. So it
 * lives in this tab's session storage, gone with the tab and never synced.
 * The page drops it once its placeholder is no longer in the queue.
 */
export interface RecipeChoice {
  /** The placeholder queue item the import started as. */
  itemId: string;
  source: "url" | "image" | "text";
  /** Everything the import found, in the page's order. Always more than one. */
  recipes: Recipe[];
  /** Whether the import holds a meter reservation that settles on choosing. */
  metered: boolean;
  /** Each recipe added counts as one free import (`reservationCounts`). */
  counts?: boolean;
  /** How many recipes the free imports left allow, this import's first one
      included, when the meter is enforcing (`importsLeftFor`). */
  importsLeft?: number;
  /** What the meter dedupes this import on (the link or the paste), so a
      recipe added from it again later isn't counted twice. */
  dedupeInput?: string;
  /** The recipe Change recipe is replacing with this import, if any. Kept
      here because the page's own record of the swap doesn't survive the
      reload on the way to Pro. */
  replacesId?: string;
  /** Which recipes were ticked when the cook went to look at the plans, by
      place in `recipes`, so coming back (after a sign-in reload too) finds
      them still ticked. Older releases ignore it. */
  picked?: number[];
}

/**
 * The most recipes one import can add, or `null` for all of them.
 *
 * - Pro outside a cookbook, and a bought cookbook: all of them.
 * - Free outside a cookbook: one.
 * - An unbought cookbook: what fits its free preview, and always at least one,
 *   the same as an import that was under way when the book filled.
 * - And never more than the free imports left (`importsLeft`), which is also
 *   at least one: the meter already let this import through.
 */
export function choiceLimit(gates: {
  singleRecipeOnly: boolean;
  bookRoom: number | null;
  importsLeft?: number | null;
}): number | null {
  const caps: number[] = [];
  if (gates.singleRecipeOnly) caps.push(1);
  if (gates.bookRoom !== null) caps.push(Math.max(1, gates.bookRoom));
  if (gates.importsLeft != null) caps.push(Math.max(1, gates.importsLeft));
  return caps.length > 0 ? Math.min(...caps) : null;
}

/** Whether `found` recipes from one import need the cook to choose: when the
    limit leaves some of them out, or when each one counts toward the free
    imports (`counts`), so the cook decides how many to spend. Otherwise a
    cookbook with room for them all just takes them. */
export function needsChoice(found: number, limit: number | null, counts = false): boolean {
  return found > 1 && (counts || (limit !== null && limit < found));
}

const STORAGE_KEY = "recipeprinter:recipe-choice:v1";

export function readRecipeChoice(): RecipeChoice | null {
  try {
    const raw = sessionStore.get(STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as Partial<RecipeChoice>) : null;
    if (!parsed || typeof parsed.itemId !== "string" || !Array.isArray(parsed.recipes)) return null;
    if (parsed.recipes.length < 2) return null;
    return {
      itemId: parsed.itemId,
      source: parsed.source === "image" || parsed.source === "text" ? parsed.source : "url",
      recipes: parsed.recipes,
      metered: parsed.metered === true,
      ...(parsed.counts === true ? { counts: true } : {}),
      ...(typeof parsed.importsLeft === "number" ? { importsLeft: parsed.importsLeft } : {}),
      ...(typeof parsed.dedupeInput === "string" ? { dedupeInput: parsed.dedupeInput } : {}),
      ...(typeof parsed.replacesId === "string" ? { replacesId: parsed.replacesId } : {}),
      ...(Array.isArray(parsed.picked) ? { picked: parsed.picked.filter(Number.isInteger) } : {}),
    };
  } catch {
    return null;
  }
}

export function storeRecipeChoice(choice: RecipeChoice | null): void {
  if (choice) sessionStore.set(STORAGE_KEY, JSON.stringify(choice));
  else sessionStore.remove(STORAGE_KEY);
}
