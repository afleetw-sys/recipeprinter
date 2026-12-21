import type { Recipe, RecipeInstruction } from "@/types/recipe";
import { ingredientText, metaParts, type RecipeCardLineTarget } from "@/lib/recipeCardLayout";
import { recipeHeading } from "@/lib/recipeHeadings";
import { fieldValue, BYLINE_FIELDS, RECIPE_FIELDS, isWriteIn } from "@/lib/recipeFields";
import { isNoteHeading, noteLineText, noteLines, softBreaksAsNewlines } from "@/lib/noteLines";
import { cleanSourceUrl } from "@/lib/sourceUrl";

/**
 * A recipe as plain text, for the clipboard.
 *
 * Replays showed cooks dragging across a whole card, ingredients to the last
 * step, and leaving the tab seconds later to paste it somewhere else (Amelia,
 * 2026-12-21). A browser copy across the card's separate line fields loses the
 * step numbers and runs rows together, so Copy writes the recipe out itself:
 * what the card prints, in the order it prints it, as text a notes app or an
 * email keeps readable.
 */

/** Steps as the card numbers them: an emptied step takes no number. */
function stepNumbers(steps: RecipeInstruction[]): Map<number, number> {
  const numbers = new Map<number, number>();
  let next = 1;
  steps.forEach((step, index) => {
    if (step.text.trim()) numbers.set(index, next++);
  });
  return numbers;
}

function ingredientLine(recipe: Recipe, index: number, number: number): string | null {
  const text = ingredientText(recipe.ingredients[index] ?? {}).trim();
  if (!text) return null;
  if (recipe.ingredientList === "none") return text;
  if (recipe.ingredientList === "number") return `${number}. ${text}`;
  return `• ${text}`;
}

function stepLine(recipe: Recipe, index: number, numbers: Map<number, number>): string | null {
  const text = softBreaksAsNewlines(recipe.instructions[index]?.text ?? "").trim();
  const number = numbers.get(index);
  if (!text || number === undefined) return null;
  if (recipe.stepList === "none") return text;
  if (recipe.stepList === "bullet") return `• ${text}`;
  return `${number}. ${text}`;
}

function listBlock<T extends { section?: string }>(
  items: T[],
  line: (index: number) => string | null,
): string[] {
  const out: string[] = [];
  let section: string | undefined;
  items.forEach((item, index) => {
    const title = item.section?.trim() || undefined;
    if (title && title !== section) {
      if (out.length) out.push("");
      out.push(title);
    }
    section = title;
    const text = line(index);
    if (text) out.push(text);
  });
  return out;
}

function noteBlock(note: string | undefined): string[] {
  return noteLines(note)
    .map((line) => (isNoteHeading(line) ? noteLineText(line) : softBreaksAsNewlines(line)).trimEnd())
    .filter((line, index, all) => line || (index > 0 && all[index - 1]));
}

/** The whole recipe: title, its facts, ingredients, steps, notes, then where it came from. */
export function recipeToText(recipe: Recipe): string {
  const blocks: string[][] = [];

  const head = [recipe.title.trim() || "Untitled recipe"];
  const meta = metaParts(recipe)
    .filter((part) => !isWriteIn(part.value))
    .map((part) => (part.label ? `${part.label} ${part.value}` : part.value));
  if (meta.length) head.push(meta.join(" · "));
  for (const field of BYLINE_FIELDS) {
    const value = fieldValue(recipe, field).trim();
    if (value) head.push(`${RECIPE_FIELDS[field].label}: ${value}`);
  }
  blocks.push(head);

  const description = fieldValue(recipe, "description").trim();
  if (description) blocks.push([description]);

  let ingredientNumber = 0;
  const ingredients = listBlock(recipe.ingredients, (index) => {
    const line = ingredientLine(recipe, index, ingredientNumber + 1);
    if (line) ingredientNumber += 1;
    return line;
  });
  if (ingredients.length) {
    const heading = recipeHeading(recipe, "ingredientsHeading");
    blocks.push(heading ? [heading, ...ingredients] : ingredients);
  }

  const numbers = stepNumbers(recipe.instructions);
  const steps = listBlock(recipe.instructions, (index) => stepLine(recipe, index, numbers));
  if (steps.length) {
    const heading = recipeHeading(recipe, "stepsHeading");
    blocks.push(heading ? [heading, ...steps] : steps);
  }

  const notes = noteBlock(recipe.note);
  if (notes.length) {
    const heading = recipeHeading(recipe, "notesHeading");
    blocks.push(heading ? [heading, ...notes] : notes);
  }

  const source = cleanSourceUrl(recipe.sourceUrl?.trim());
  if (source && /^https?:\/\//i.test(source)) blocks.push([source]);

  return blocks.map((block) => block.join("\n")).join("\n\n");
}

/**
 * Just the lines a drag ran across, in the order they were selected: section
 * titles as themselves, ingredients and steps as the whole recipe would write
 * them, so step 4 copied alone still reads "4.".
 */
export function recipeLinesToText(recipe: Recipe, targets: RecipeCardLineTarget[]): string {
  const numbers = stepNumbers(recipe.instructions);
  const ingredientNumbers = new Map<number, number>();
  let next = 1;
  recipe.ingredients.forEach((ingredient, index) => {
    if (ingredientText(ingredient).trim()) ingredientNumbers.set(index, next++);
  });

  const out: string[] = [];
  let lastKind: "ingredients" | "steps" | null = null;
  for (const target of targets) {
    const kind = target.kind === "ingredient" || target.kind === "ingredientSection" ? "ingredients" : "steps";
    let line: string | null = null;
    if (target.kind === "ingredient") {
      line = ingredientLine(recipe, target.index, ingredientNumbers.get(target.index) ?? 0);
    } else if (target.kind === "step") {
      line = stepLine(recipe, target.index, numbers);
    } else {
      const items = target.kind === "ingredientSection" ? recipe.ingredients : recipe.instructions;
      line = items[target.index]?.section?.trim() || null;
      // A section title opens a group, so a blank line goes before it.
      if (line && out.length) out.push("");
    }
    if (!line) continue;
    // Ingredients then steps: a gap between them, as on the card.
    if (lastKind && kind !== lastKind && out[out.length - 1] !== "") out.push("");
    out.push(line);
    lastKind = kind;
  }
  return out.join("\n");
}
