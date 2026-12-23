"use client";

import { formatOvenTemp } from "@/lib/ovenTemp";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import { printableRecipe } from "@/lib/queue";
import { storedRecipeHeading, withRecipeLabel, type BookHeadings, type BookWords } from "@/lib/recipeHeadings";
import { ingredientText } from "@/lib/recipeCardLayout";
import { splitNote } from "@/lib/recipeNote";
import {
  isNoteHeading,
  joinNoteLines,
  noteHeadingLine,
  noteLineText,
  noteLines,
  replaceNoteLine,
} from "@/lib/noteLines";
import { fieldValue, storedFact } from "@/lib/recipeFields";
import type {
  RecipeCardEditTarget,
  RecipeCardInlineEdit,
  RecipeCardLineTarget,
} from "@/lib/recipeCardLayout";
import type { AddableRecipeLine, ListStyle, QueueItem, Recipe } from "@/types/recipe";
import { recipeLinesToText } from "@/lib/recipeText";
import { readRichField } from "@/lib/richTextField";
import { listStyle, withListStyle, type RecipeList } from "@/lib/recipeLists";

interface RecipeEditSelection {
  recipeId: string;
  target: RecipeCardEditTarget;
}

/** The field each line the "+" menu can add is typed into. */
const FIELD_TARGETS: Record<"link" | "time" | "servings" | "oven", RecipeCardEditTarget> = {
  link: { kind: "sourceUrl" },
  time: { kind: "cookTime" },
  servings: { kind: "servings" },
  oven: { kind: "ovenTemp" },
};

function stripStepPrefix(value: string): string {
  return value
    .trim()
    .replace(/^[-*]\s+/, "")
    .replace(/^\d+[\).:-]\s*/, "")
    .trim();
}

// Section headers group consecutive ingredients/steps that share a `section`
// value (see `sectionGroups` in RecipeCardPrint). Renaming one only touches
// that consecutive run, starting at the group's first item, so a later group
// that happens to reuse the same title text is left alone.
export function applySectionTitleEdit<T extends { section?: string }>(
  items: T[],
  startIndex: number,
  newTitle: string,
  /**
   * Where the rows go when the title is rubbed out rather than renamed.
   *
   * A heading is a boundary, not a container: erasing the words should erase
   * the boundary with them, so the run joins whatever run is above it — the
   * same rejoin `demoteSectionToLine` does. Clearing to a bare `undefined`
   * instead left a SECOND, unlabelled group sitting under the one above, and
   * `.recipe-card__section-groups` puts its inter-group gap between any two
   * groups: the title vanished but the block stayed pushed away from the
   * section it was supposed to have merged into.
   *
   * Only "delete the heading along with the rows above it" passes false —
   * there is nothing left up there to join. See `deleteRecipeLines`.
   */
  mergeIntoAbove = true,
): T[] {
  const originalTitle = items[startIndex]?.section?.trim() || undefined;
  const trimmedNewTitle = newTitle.trim() || undefined;
  const cleared = mergeIntoAbove ? items[startIndex - 1]?.section : undefined;
  const replacement = trimmedNewTitle ?? cleared;
  const next = items.slice();
  for (let i = startIndex; i < next.length; i++) {
    const itemTitle = next[i].section?.trim() || undefined;
    if (itemTitle !== originalTitle) break;
    next[i] = { ...next[i], section: replacement };
  }
  return next;
}

/**
 * Turn a row into a section heading, or a heading back into a row.
 *
 * Sections are not objects: a group is a run of consecutive items sharing the
 * same `section` string (see `sectionGroups`). So "make this line a heading"
 * means removing the line and stamping its text onto the run that followed it,
 * and "make this heading a line" means clearing that run and putting the words
 * back as an ordinary item.
 */
export function promoteLineToSection<T extends { section?: string }>(
  items: T[],
  index: number,
  title: string,
  /** Builds the empty row a heading needs when nothing follows it — see below.
      Optional so the pure-shape tests can still call this without one. */
  makeEmpty?: (section: string) => T,
): T[] {
  const original = items[index]?.section?.trim() || undefined;
  const next = items.slice();
  next.splice(index, 1);
  let claimed = 0;
  for (let i = index; i < next.length; i++) {
    if ((next[i].section?.trim() || undefined) !== original) break;
    next[i] = { ...next[i], section: title };
    claimed++;
  }
  /**
   * Nothing followed it, so nothing carried the title away.
   *
   * A section is not an object here — it is a `section` string on a run of
   * consecutive rows (see `sectionGroups`). So a heading with no rows under it
   * cannot be represented, and turning the LAST line into one deleted the line
   * and left the title nowhere: the text you just typed vanished.
   *
   * An empty row is how the model says "this section, nothing in it yet" —
   * which is also what `insertIngredientAt` already writes when you add a line.
   * The heading survives, and the empty row under it is the slot to type the
   * first item into.
   */
  if (claimed === 0 && makeEmpty) next.splice(index, 0, makeEmpty(title));
  return next;
}

export function demoteSectionToLine<T extends { section?: string }>(
  items: T[],
  index: number,
  makeItem: (text: string, section: string | undefined) => T,
): { items: T[]; title: string } {
  const title = items[index]?.section?.trim() ?? "";
  const original = items[index]?.section?.trim() || undefined;
  const next = items.slice();
  for (let i = index; i < next.length; i++) {
    if ((next[i].section?.trim() || undefined) !== original) break;
    next[i] = { ...next[i], section: items[index - 1]?.section };
  }
  next.splice(index, 0, makeItem(title, items[index - 1]?.section));
  return { items: next, title };
}

/**
 * Every line a selection covered, removed in one pass.
 *
 * A heading is not a row: it is a `section` string stamped on a run of them
 * (see `promoteLineToSection`), so deleting one takes the label off and folds
 * those rows into the run above. When the drag ran over the rows too they are
 * in `targets` already, and both halves go together — which is what "delete
 * this whole section" looks like from the outside.
 *
 * Labels are cleared before rows are removed, so the indices the card handed
 * over all still point at what the cook actually dragged across.
 */
export function deleteRecipeLines(recipe: Recipe, targets: RecipeCardLineTarget[]): Recipe {
  const ingredientRows = new Set<number>();
  const instructionRows = new Set<number>();
  const ingredientHeadings: number[] = [];
  const instructionHeadings: number[] = [];
  for (const target of targets) {
    if (target.kind === "ingredient") ingredientRows.add(target.index);
    else if (target.kind === "step") instructionRows.add(target.index);
    else if (target.kind === "ingredientSection") ingredientHeadings.push(target.index);
    else instructionHeadings.push(target.index);
  }

  // Ascending, so clearing one heading is already visible to the next one
  // down when it looks up to see which run it is joining.
  ingredientHeadings.sort((a, b) => a - b);
  instructionHeadings.sort((a, b) => a - b);

  let ingredients = recipe.ingredients;
  for (const index of ingredientHeadings) {
    // The row above only counts if the same drag isn't deleting it as well:
    // rejoining a run that's on its way out would hand these rows a label the
    // cook just erased.
    ingredients = applySectionTitleEdit(ingredients, index, "", !ingredientRows.has(index - 1));
  }
  ingredients = ingredients.filter((_, index) => !ingredientRows.has(index));

  let instructions = recipe.instructions;
  for (const index of instructionHeadings) {
    instructions = applySectionTitleEdit(instructions, index, "", !instructionRows.has(index - 1));
  }
  instructions = instructions
    .filter((_, index) => !instructionRows.has(index))
    .map((step, index) => ({ ...step, step: index + 1 }));

  return printableRecipe({ ...recipe, ingredients, instructions });
}

/**
 * Whether this row is all a named section has. A section is a `section` label
 * on a run of rows (`sectionGroups`), so deleting its only row would delete
 * the heading with it; instead it stays as a blank row, which the card draws
 * as the section's "+ Add ingredient" / "+ Add step" (`renderEmptyRow`).
 */
function onlyRowOfSection(items: { section?: string }[], index: number): boolean {
  const section = items[index]?.section?.trim();
  if (!section) return false;
  const same = (other: { section?: string } | undefined) => other?.section?.trim() === section;
  return !same(items[index - 1]) && !same(items[index + 1]);
}

export function applyRecipeTargetEdit(
  recipe: Recipe,
  target: RecipeCardEditTarget,
  value: string,
  includeDescription: boolean,
  /** The book's own headings: typing one back follows the book again. */
  bookHeadings?: BookHeadings,
  /** The book's own labels, the same way. */
  bookWords?: BookWords,
): Recipe {
  const trimmed = value.trim();
  if (target.kind === "title") {
    // Emptied, the title is deleted from the page, not swapped for a
    // placeholder; the name is kept for the rail and the contents, and comes
    // back with "+" (`restoreHeadings`).
    if (!trimmed) return printableRecipe({ ...recipe, titleRemoved: true });
    return printableRecipe({ ...recipe, title: trimmed, titleRemoved: undefined });
  }
  if (target.kind === "description") {
    // The field holds the website's blurb and the cook's own words stacked
    // together, so what comes back has to be taken apart again before it is
    // stored — see lib/recipeNote.ts for which half is which and why an edit
    // made with the blurb switched OFF cannot touch it.
    const split = splitNote(value, recipe.description, includeDescription);
    return printableRecipe({
      ...recipe,
      description: split.description,
      note: split.note,
    });
  }
  if (target.kind === "field") {
    // One field on its own (lib/recipeFields.ts). The description and the
    // note keep their lines and formatting; Contributor, Source or Category is one
    // line. Emptied, the field is gone from the recipe and so from the card.
    const multiline = target.field === "description" || target.field === "note";
    // A space alone keeps the label with a blank after it (`storedFact`).
    const stored = multiline ? (value.trim() ? value : undefined) : storedFact(value);
    return printableRecipe({ ...recipe, [target.field]: stored });
  }
  if (target.kind === "cookTime") {
    // The card shows ONE time, read as `totalTime || cookTime || prepTime`. What
    // is typed replaces the first two, which is enough to win that read. Emptying
    // the field has to clear the third as well: an import that carried only a
    // prep time (or one beside its total) would otherwise fall through to it and
    // print a time the cook had just deleted, with nothing left to edit it away.
    const time = storedFact(value);
    return printableRecipe({
      ...recipe,
      cookTime: time,
      totalTime: time,
      ...(trimmed ? {} : { prepTime: undefined }),
    });
  }
  if (target.kind === "servings") {
    return printableRecipe({
      ...recipe,
      servings: storedFact(value),
    });
  }
  if (target.kind === "ovenTemp") {
    return printableRecipe({
      ...recipe,
      ovenTemp: trimmed ? formatOvenTemp(trimmed) : storedFact(value),
    });
  }
  if (target.kind === "image") {
    return printableRecipe({
      ...recipe,
      image: trimmed || undefined,
    });
  }
  if (target.kind === "sourceUrl") {
    return printableRecipe({
      ...recipe,
      sourceUrl: trimmed || undefined,
    });
  }
  if (target.kind === "ingredient") {
    if (!trimmed) {
      // The last line of a named section: emptied, it stays as the section's
      // blank row, so the heading is not lost with it (see `onlyRowOfSection`).
      if (onlyRowOfSection(recipe.ingredients, target.index)) {
        const section = recipe.ingredients[target.index].section;
        return printableRecipe({
          ...recipe,
          ingredients: recipe.ingredients.map((ingredient, index) =>
            index === target.index ? { raw: "", section } : ingredient,
          ),
        });
      }
      return printableRecipe({
        ...recipe,
        ingredients: recipe.ingredients.filter((_, index) => index !== target.index),
      });
    }
    return printableRecipe({
      ...recipe,
      ingredients: recipe.ingredients.map((ingredient, index) =>
        index === target.index
          ? {
              ...ingredient,
              // The typed line IS the ingredient. Writing it to `name` as well
              // stored the same sentence twice for every line anyone edited.
              amount: undefined,
              unit: undefined,
              name: undefined,
              note: undefined,
              raw: trimmed,
            }
          : ingredient,
      ),
    });
  }
  if (target.kind === "ingredientSection") {
    return printableRecipe({
      ...recipe,
      ingredients: applySectionTitleEdit(recipe.ingredients, target.index, trimmed),
    });
  }
  if (target.kind === "instructionSection") {
    return printableRecipe({
      ...recipe,
      instructions: applySectionTitleEdit(recipe.instructions, target.index, trimmed),
    });
  }
  if (target.kind === "label") {
    return printableRecipe(withRecipeLabel(recipe, target.label, value, bookWords));
  }
  if (target.kind === "noteLine") {
    // One line of the notes. Emptied, it goes; typed or pasted with line
    // breaks in it, it is that many lines (lib/noteLines.ts).
    return printableRecipe({ ...recipe, note: replaceNoteLine(recipe.note, target.index, value) });
  }
  if (target.kind === "noteSection") {
    // A section title is a line of its own, not a label on the lines under
    // it, so emptying it takes only the title away.
    const title = trimmed.replace(/\s*\n\s*/g, " ");
    return printableRecipe({
      ...recipe,
      note: replaceNoteLine(recipe.note, target.index, title ? noteHeadingLine(title) : ""),
    });
  }
  if (target.kind === "ingredientsHeading" || target.kind === "stepsHeading" || target.kind === "notesHeading") {
    // Emptied is removed (`""`), the default typed back follows the default
    // again: see lib/recipeHeadings.ts.
    return printableRecipe({ ...recipe, [target.kind]: storedRecipeHeading(target.kind, value, recipe.language, bookHeadings) });
  }
  const text = stripStepPrefix(trimmed);
  if (!text) {
    if (onlyRowOfSection(recipe.instructions, target.index)) {
      return printableRecipe({
        ...recipe,
        instructions: recipe.instructions.map((step, index) =>
          index === target.index ? { ...step, text: "" } : step,
        ),
      });
    }
    return printableRecipe({
      ...recipe,
      instructions: recipe.instructions
        .filter((_, index) => index !== target.index)
        .map((step, index) => ({ ...step, step: index + 1 })),
    });
  }
  return printableRecipe({
    ...recipe,
    instructions: recipe.instructions.map((step, index) =>
      index === target.index ? { ...step, text } : step,
    ),
  });
}

/**
 * Which section a line inserted at `index` belongs to.
 *
 * The row ABOVE the insertion point decides, because every caller here is
 * "put a line below this one": Add below, and Enter splitting a line in two.
 * Both name a row and mean "directly under that row", so that row's group is
 * the answer — inserting in the middle of a "For the sauce" run stays in the
 * run rather than forking off an unlabeled group.
 *
 * It used to ask the row at `index` first, which is the row being pushed DOWN.
 * That is the same row for every insertion except the one that matters: at a
 * section boundary the row below is the next section's first line, so Add
 * below on the last ingredient of "For the sauce" made the new line the first
 * ingredient of "For the topping" instead. Enter at the end of such a line was
 * worse — the half you split off jumped into the next section with it.
 *
 * The row above's section is used even when it is `undefined`, which is the
 * unlabeled run that a recipe with a late first heading starts with: adding
 * below its last line must stay unlabeled, not join the heading underneath.
 * Only a genuine prepend — nothing above the insertion point at all — takes
 * the row below's section.
 */
export function sectionForInsertion<T extends { section?: string }>(
  items: T[],
  index: number,
  sectionHeading?: string,
): string | undefined {
  // A heading sits immediately before its first row. In that one case the
  // row ABOVE belongs to the previous group, so the heading names the answer.
  if (sectionHeading !== undefined) return sectionHeading;
  const above = items[index - 1];
  return above ? above.section : items[index]?.section;
}

interface UseRecipeInlineEditorOptions {
  items: QueueItem[] | null;
  /** Writes the edit into the queue hook's React state + storage — the single
      content owner. The deck re-derives from the queue, so there is no separate
      page copy to update here. */
  updateRecipe: (id: string, recipe: Recipe) => void;
  activeRecipeId: string | null;
  activeRecipeItem: QueueItem | null | undefined;
  /** What a change of "which page you're on" is keyed to for the leave-edit-mode
      reset. Defaults to `activeRecipeId`. On a half sheet the active recipe can
      switch between the two cards without leaving the page, so the page passes a
      per-SHEET key here — switching cards then keeps edit mode on. */
  resetKey?: string | null;
  /** The page on screen where one `resetKey` holds two: a phone scrolls a
      book spread page by page. A line typed in on one is saved when the other
      is scrolled to. */
  sheetKey?: number | null;
  /** Whether the website's blurb is currently part of the note field. The
      splitter needs it: an edit made with the blurb switched OFF was never
      looking at it and must leave it alone. See lib/recipeNote.ts. */
  includeDescription?: boolean;
  /** The book's own section headings (lib/recipeHeadings.ts). */
  bookHeadings?: BookHeadings;
  /** The book's own printed words (lib/recipeHeadings.ts). */
  bookWords?: BookWords;
  /**
   * Told about a bulk line delete, so the page can say what went and offer it
   * back. Deleting one line at a time is small enough to just retype; a
   * section that took one drag to remove is not.
   */
  onLinesDeleted?: (deletion: { count: number; undo: () => void }) => void;
  /** The card's "Printed with RecipePrinter" line was clicked (see
      `RecipeCardInlineEdit.onRemoveBranding`). Leave unset when the line
      isn't shown. */
  onRemoveBranding?: () => void;
  /** When a recipe is intentionally moved (e.g. its photo placement changed, so
      it lands on a different page), the page stashes that recipe id here so the
      leave-edit-mode reset skips ONCE as focus follows it to the new page —
      keeping the recipe both selected and still in edit mode. Consumed on use. */
  keepEditingRef?: MutableRefObject<string | null>;
}

/**
 * Owns the print page's inline-edit mode: which field (if any) is focused,
 * its in-progress value, and the six operations RecipeCardFace's inline
 * editing UI drives (focus/commit/cancel a field, insert a new
 * ingredient/step, split a line at the cursor on Enter). Returns just the
 * three things the page needs to render around it — `pageEditMode` for the
 * Edit/Done toggle, `togglePageEditMode` for that button, and
 * `activeInlineEdit` (stable across unrelated re-renders — see its own
 * comment) to hand to the currently-active card.
 */
export function useRecipeInlineEditor({
  items,
  updateRecipe,
  activeRecipeId,
  activeRecipeItem,
  resetKey,
  sheetKey,
  keepEditingRef,
  onLinesDeleted,
  onRemoveBranding,
  includeDescription = true,
  bookHeadings,
  bookWords,
}: UseRecipeInlineEditorOptions) {
  // Read through a ref so the page can pass a fresh closure every render
  // without re-making `activeInlineEdit` (see the memo below).
  const onRemoveBrandingRef = useRef(onRemoveBranding);
  useEffect(() => {
    onRemoveBrandingRef.current = onRemoveBranding;
  });
  const removeBranding = useCallback(() => onRemoveBrandingRef.current?.(), []);
  const brandingRemovable = Boolean(onRemoveBranding);
  const [pageEditMode, setPageEditMode] = useState(false);
  const [editingEdit, setEditingEdit] = useState<RecipeEditSelection | null>(null);
  const [editValue, setEditValue] = useState("");

  // The rich field last typed in, and the line it was open for; null when a
  // plain one took over. Its words are only in the field: `editValue` is what
  // it opened with. A line that is only just opening has no field yet, and the
  // last line's words are not its own.
  const richFieldRef = useRef<{ field: HTMLElement; line: string } | null>(null);
  const lineKey = editingEdit ? JSON.stringify([editingEdit.recipeId, editingEdit.target]) : null;
  const lineKeyRef = useRef(lineKey);
  lineKeyRef.current = lineKey;
  useEffect(() => {
    const onFocusIn = (event: FocusEvent) => {
      const field = event.target;
      if (!(field instanceof HTMLElement) || !field.closest(".recipe-card")) return;
      if (field.getAttribute("contenteditable") === "true")
        richFieldRef.current = lineKeyRef.current ? { field, line: lineKeyRef.current } : null;
      else if (field.matches("input, textarea")) richFieldRef.current = null;
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, []);
  // A line that closes is done with its field: the same line opened again
  // starts from what is saved.
  useEffect(() => {
    if (!lineKey) richFieldRef.current = null;
  }, [lineKey]);
  /** The open line's own rich field, once it has one. */
  const openRichField = () => (richFieldRef.current?.line === lineKey ? richFieldRef.current.field : null);
  /** What the open field says now. */
  const typedValue = () => {
    const field = openRichField();
    return field ? readRichField(field, editingEdit?.target.kind === "noteLine") : editValue;
  };
  // The edit a plain field was typed in under (`editValue` alone can't say).
  const typedInRef = useRef<RecipeEditSelection | null>(null);
  const changeEditValue = useCallback(
    (value: string) => {
      typedInRef.current = editingEdit;
      setEditValue(value);
    },
    [editingEdit],
  );

  const editingRecipeItem =
    editingEdit?.recipeId && items
      ? items.find((item) => item.id === editingEdit.recipeId && item.recipe)
      : null;

  const startEditTarget = useCallback(
    (target: RecipeCardEditTarget, value: string) => {
      if (!activeRecipeItem?.recipe) return;
      setEditingEdit({ recipeId: activeRecipeItem.id, target });
      setEditValue(value);
    },
    [activeRecipeItem],
  );

  const cancelEditTarget = useCallback(() => {
    // A blank first ingredient or step the "+" menu opened, abandoned, goes
    // rather than staying behind as an empty row.
    const target = editingEdit?.target;
    const recipe = editingRecipeItem?.recipe;
    if (
      recipe &&
      editingRecipeItem &&
      ((target?.kind === "ingredient" && !ingredientText(recipe.ingredients[target.index]).trim()) ||
        (target?.kind === "step" && !recipe.instructions[target.index]?.text.trim()) ||
        (target?.kind === "noteLine" && !noteLines(recipe.note)[target.index]?.trim()))
    ) {
      updateRecipe(editingRecipeItem.id, applyRecipeTargetEdit(recipe, target, "", includeDescription, bookHeadings, bookWords));
    }
    setEditingEdit(null);
    setEditValue("");
  }, [editingEdit, editingRecipeItem, updateRecipe, includeDescription, bookHeadings, bookWords]);

  // Route every edit through the queue hook, the single content owner: it
  // updates its React `items` (which the deck derives from) and storage
  // together, so there is no separate page copy to keep in step here.
  const applyRecipeUpdate = useCallback(
    (id: string, nextRecipe: Recipe) => {
      updateRecipe(id, nextRecipe);
    },
    [updateRecipe],
  );

  // Set for the turn in which a list style saved the field being typed: a
  // blur from that field as it's redrawn or closed would save it again over
  // the recipe as it stood before, list style and all.
  const closedByListRef = useRef(false);

  const commitEditTarget = useCallback(
    (value = editValue) => {
      if (closedByListRef.current) return;
      if (!editingEdit || !editingRecipeItem?.recipe) return;
      const target = editingEdit.target;
      const nextRecipe = applyRecipeTargetEdit(editingRecipeItem.recipe, target, value, includeDescription, bookHeadings, bookWords);
      applyRecipeUpdate(editingRecipeItem.id, nextRecipe);
      setEditingEdit(null);
      setEditValue("");
    },
    [editValue, editingEdit, editingRecipeItem, applyRecipeUpdate, includeDescription, bookHeadings, bookWords],
  );

  /**
   * The page toolbar's "+" menu picked a line this recipe has nothing in:
   * open its field on the card, ready to type. Nothing else draws an empty
   * line (see RecipeFace), so left empty it is simply not there again. An
   * empty list ("Ingredients") opens a first blank row.
   */
  const addField = useCallback(
    (recipeId: string, field: AddableRecipeLine) => {
      if (!activeRecipeItem?.recipe || activeRecipeItem.id !== recipeId) return;
      const recipe = activeRecipeItem.recipe;
      // Recipe details lists every line, so it opens one that's already there
      // too: with what it holds, never a blank that would replace it.
      if (field === "ingredients" && recipe.ingredients.length > 0) {
        setEditingEdit({ recipeId, target: { kind: "ingredient", index: 0 } });
        setEditValue(ingredientText(recipe.ingredients[0]));
        return;
      }
      if (field === "steps" && recipe.instructions.length > 0) {
        setEditingEdit({ recipeId, target: { kind: "step", index: 0 } });
        setEditValue(recipe.instructions[0].text);
        return;
      }
      if (field === "time" || field === "servings" || field === "oven" || field === "link") {
        setEditingEdit({ recipeId, target: FIELD_TARGETS[field] });
        setEditValue(
          field === "time"
            ? recipe.totalTime || recipe.cookTime || recipe.prepTime || ""
            : field === "servings"
              ? recipe.servings === undefined ? "" : String(recipe.servings)
              : field === "oven"
                ? recipe.ovenTemp ?? ""
                : recipe.sourceUrl ?? "",
        );
        return;
      }
      if (field === "ingredients") {
        applyRecipeUpdate(recipeId, printableRecipe({ ...recipe, ingredients: [{ raw: "" }, ...recipe.ingredients] }));
        setEditingEdit({ recipeId, target: { kind: "ingredient", index: 0 } });
      } else if (field === "steps") {
        applyRecipeUpdate(
          recipeId,
          printableRecipe({ ...recipe, instructions: [{ step: 1, text: "" }, ...recipe.instructions] }),
        );
        setEditingEdit({ recipeId, target: { kind: "step", index: 0 } });
      } else if (field === "note") {
        // Notes are lines, as steps are: the first one opens, or a first blank
        // line when there are none.
        const lines = noteLines(recipe.note);
        const first = lines.findIndex((line) => line.trim());
        if (first >= 0) {
          const line = lines[first];
          setEditingEdit({ recipeId, target: { kind: isNoteHeading(line) ? "noteSection" : "noteLine", index: first } });
          setEditValue(noteLineText(line));
          return;
        }
        applyRecipeUpdate(recipeId, printableRecipe({ ...recipe, note: "" }));
        setEditingEdit({ recipeId, target: { kind: "noteLine", index: 0 } });
      } else if (
        field === "description" ||
        field === "contributedBy" ||
        field === "contributor" ||
        field === "category"
      ) {
        // A field of its own (lib/recipeFields.ts). It may already hold
        // words the theme was hiding, so it opens with them.
        setEditingEdit({ recipeId, target: { kind: "field", field } });
        setEditValue(fieldValue(recipe, field));
        return;
      } else {
        setEditingEdit({ recipeId, target: FIELD_TARGETS[field] });
      }
      setEditValue("");
    },
    [activeRecipeItem, applyRecipeUpdate],
  );

  /** The "+" menu's "Heading(s)" / "Label(s)": a removed "Ingredients" / "Steps" / "Notes" heading or fact label
      comes back as the default. */
  const restoreHeadings = useCallback(
    (recipeId: string) => {
      const recipe = items?.find((candidate) => candidate.id === recipeId)?.recipe;
      if (!recipe) return;
      const headingBack = (heading: string | undefined) => (heading === "" ? undefined : heading);
      applyRecipeUpdate(
        recipeId,
        printableRecipe({
          ...recipe,
          titleRemoved: undefined,
          ingredientsHeading: headingBack(recipe.ingredientsHeading),
          stepsHeading: headingBack(recipe.stepsHeading),
          notesHeading: headingBack(recipe.notesHeading),
          // Removed labels come back with them, as their defaults.
          labels: recipe.labels
            ? Object.fromEntries(Object.entries(recipe.labels).filter(([, label]) => label !== ""))
            : undefined,
        }),
      );
    },
    [items, applyRecipeUpdate],
  );

  /**
   * The body/heading switch on the field being edited.
   *
   * Reads the in-progress text rather than the committed value: the toolbar
   * click blurs the field a beat before it fires, so building from the live
   * edit is what stops "Butter, softened" becoming a heading called whatever
   * the row said before this keystroke.
   */
  const setLineKind = useCallback(
    (target: RecipeCardEditTarget, kind: "body" | "heading", liveValue?: string) => {
      if (!activeRecipeItem?.recipe) return;
      // `liveValue` comes from the field itself. The rich fields are
      // uncontrolled — React's `editValue` is whatever the edit STARTED as — so
      // rebuilding the line from state here would discard everything typed
      // since the field was opened.
      const inProgress = liveValue ?? editValue;
      const recipe =
        editingEdit?.recipeId === activeRecipeItem.id
          ? applyRecipeTargetEdit(activeRecipeItem.recipe, editingEdit.target, inProgress, includeDescription, bookHeadings, bookWords)
          : activeRecipeItem.recipe;

      // A note line is its own title, so turning it into one, or back, only
      // marks the line (lib/noteLines.ts): nothing under it moves.
      if (
        (kind === "heading" && target.kind === "noteLine") ||
        (kind === "body" && target.kind === "noteSection")
      ) {
        const line = noteLineText(noteLines(recipe.note)[target.index] ?? "").trim();
        if (!line) return;
        const lines = noteLines(recipe.note);
        lines[target.index] = kind === "heading" ? noteHeadingLine(line) : line;
        applyRecipeUpdate(activeRecipeItem.id, printableRecipe({ ...recipe, note: joinNoteLines(lines) }));
        setEditingEdit({
          recipeId: activeRecipeItem.id,
          target: { kind: kind === "heading" ? "noteSection" : "noteLine", index: target.index },
        });
        setEditValue(line);
        return;
      }

      if (kind === "heading" && (target.kind === "ingredient" || target.kind === "step")) {
        const list = target.kind === "ingredient" ? recipe.ingredients : recipe.instructions;
        const source = list[target.index];
        if (!source) return;
        const title =
          target.kind === "ingredient"
            ? ingredientText(recipe.ingredients[target.index])
            : recipe.instructions[target.index]?.text ?? "";
        if (!title.trim()) return;
        const next =
          target.kind === "ingredient"
            ? {
                ...recipe,
                ingredients: promoteLineToSection(
                  recipe.ingredients,
                  target.index,
                  title.trim(),
                  (section) => ({ raw: "", section }),
                ),
              }
            : {
                ...recipe,
                instructions: promoteLineToSection(
                  recipe.instructions,
                  target.index,
                  title.trim(),
                  (section) => ({ step: 0, text: "", section }),
                ).map((step, i) => ({ ...step, step: i + 1 })),
              };
        applyRecipeUpdate(activeRecipeItem.id, printableRecipe(next));
        setEditingEdit({
          recipeId: activeRecipeItem.id,
          target: {
            kind: target.kind === "ingredient" ? "ingredientSection" : "instructionSection",
            index: target.index,
          },
        });
        setEditValue(title.trim());
        return;
      }

      if (
        kind === "body" &&
        (target.kind === "ingredientSection" || target.kind === "instructionSection")
      ) {
        if (target.kind === "ingredientSection") {
          const { items: ingredients, title } = demoteSectionToLine(
            recipe.ingredients,
            target.index,
            (text, section) => ({ raw: text, name: text, section }),
          );
          applyRecipeUpdate(activeRecipeItem.id, printableRecipe({ ...recipe, ingredients }));
          setEditingEdit({
            recipeId: activeRecipeItem.id,
            target: { kind: "ingredient", index: target.index },
          });
          setEditValue(title);
          return;
        }
        const { items: instructions, title } = demoteSectionToLine(
          recipe.instructions,
          target.index,
          (text, section) => ({ step: 0, text, section }),
        );
        const renumbered = instructions.map((step, i) => ({ ...step, step: i + 1 }));
        applyRecipeUpdate(activeRecipeItem.id, printableRecipe({ ...recipe, instructions: renumbered }));
        setEditingEdit({
          recipeId: activeRecipeItem.id,
          target: { kind: "step", index: target.index },
        });
        setEditValue(title);
      }
    },
    [activeRecipeItem, editingEdit, editValue, applyRecipeUpdate, includeDescription, bookHeadings, bookWords],
  );

  const setList = useCallback(
    (list: RecipeList, style: ListStyle | null, liveValue?: string) => {
      if (!activeRecipeItem?.recipe) return;
      // What's being typed is saved with the new markers: the card lays out
      // again around them, which can redraw the field being typed in, and a
      // redrawn field starts from the editor's copy of its text.
      const inProgress = liveValue ?? editValue;
      const editing = editingEdit?.recipeId === activeRecipeItem.id ? editingEdit : null;
      const recipe = editing
        ? applyRecipeTargetEdit(activeRecipeItem.recipe, editing.target, inProgress, includeDescription, bookHeadings, bookWords)
        : activeRecipeItem.recipe;
      // The line stays open, its marker beside it. Set before the recipe,
      // whose update can redraw the field at once.
      if (editing) setEditValue(inProgress);
      closedByListRef.current = true;
      window.setTimeout(() => {
        closedByListRef.current = false;
      }, 0);
      applyRecipeUpdate(activeRecipeItem.id, printableRecipe(withListStyle(recipe, list, style)));
    },
    [activeRecipeItem, editingEdit, editValue, applyRecipeUpdate, includeDescription, bookHeadings, bookWords],
  );

  const insertIngredientAt = useCallback(
    (index: number, sectionOverride?: string) => {
      if (!activeRecipeItem?.recipe) return;
      // Clicking Add blurs the current field just before the click fires. Build
      // from that in-progress edit directly so the blur/save and insertion can
      // never race and recreate the preceding row.
      const recipe =
        editingEdit?.recipeId === activeRecipeItem.id
          ? applyRecipeTargetEdit(activeRecipeItem.recipe, editingEdit.target, editValue, includeDescription, bookHeadings, bookWords)
          : activeRecipeItem.recipe;
      const section = sectionForInsertion(recipe.ingredients, index, sectionOverride);
      // An empty section's blank row (see `onlyRowOfSection`) is the slot to
      // type its first line into, not a row to add another above.
      const blank = recipe.ingredients[index];
      if (blank && !ingredientText(blank).trim() && (blank.section?.trim() || undefined) === (section?.trim() || undefined)) {
        if (recipe !== activeRecipeItem.recipe) applyRecipeUpdate(activeRecipeItem.id, recipe);
        setEditingEdit({ recipeId: activeRecipeItem.id, target: { kind: "ingredient", index } });
        setEditValue("");
        return;
      }
      const ingredients = recipe.ingredients.slice();
      ingredients.splice(index, 0, { raw: "", section });
      const nextRecipe = printableRecipe({ ...recipe, ingredients });
      applyRecipeUpdate(activeRecipeItem.id, nextRecipe);
      setEditingEdit({ recipeId: activeRecipeItem.id, target: { kind: "ingredient", index } });
      setEditValue("");
    },
    [activeRecipeItem, editValue, editingEdit, applyRecipeUpdate, includeDescription, bookHeadings, bookWords],
  );

  const insertStepAt = useCallback(
    (index: number, sectionOverride?: string) => {
      if (!activeRecipeItem?.recipe) return;
      const recipe =
        editingEdit?.recipeId === activeRecipeItem.id
          ? applyRecipeTargetEdit(activeRecipeItem.recipe, editingEdit.target, editValue, includeDescription, bookHeadings, bookWords)
          : activeRecipeItem.recipe;
      const section = sectionForInsertion(recipe.instructions, index, sectionOverride);
      const blank = recipe.instructions[index];
      if (blank && !blank.text.trim() && (blank.section?.trim() || undefined) === (section?.trim() || undefined)) {
        if (recipe !== activeRecipeItem.recipe) applyRecipeUpdate(activeRecipeItem.id, recipe);
        setEditingEdit({ recipeId: activeRecipeItem.id, target: { kind: "step", index } });
        setEditValue("");
        return;
      }
      const instructions = recipe.instructions.slice();
      instructions.splice(index, 0, { step: 0, text: "", section });
      const renumbered = instructions.map((step, i) => ({ ...step, step: i + 1 }));
      const nextRecipe = printableRecipe({ ...recipe, instructions: renumbered });
      applyRecipeUpdate(activeRecipeItem.id, nextRecipe);
      setEditingEdit({ recipeId: activeRecipeItem.id, target: { kind: "step", index } });
      setEditValue("");
    },
    [activeRecipeItem, editValue, editingEdit, applyRecipeUpdate, includeDescription, bookHeadings, bookWords],
  );

  const insertNoteAt = useCallback(
    (index: number) => {
      if (!activeRecipeItem?.recipe) return;
      // Built from the line being typed, as `insertStepAt` is, so the save of
      // that line and the insert can't race. A blank line being typed in is
      // dropped by that save, which moves the lines after it up one.
      const editing = editingEdit?.recipeId === activeRecipeItem.id ? editingEdit.target : null;
      const recipe = editing
        ? applyRecipeTargetEdit(activeRecipeItem.recipe, editing, editValue, includeDescription, bookHeadings, bookWords)
        : activeRecipeItem.recipe;
      const before = noteLines(activeRecipeItem.recipe.note).length;
      const after = noteLines(recipe.note).length;
      const at = editing && (editing.kind === "noteLine" || editing.kind === "noteSection") && editing.index < index
        ? Math.max(0, index + (after - before))
        : index;
      const lines = noteLines(recipe.note);
      lines.splice(Math.min(at, lines.length), 0, "");
      applyRecipeUpdate(activeRecipeItem.id, printableRecipe({ ...recipe, note: lines.join("\n") }));
      setEditingEdit({ recipeId: activeRecipeItem.id, target: { kind: "noteLine", index: Math.min(at, lines.length - 1) } });
      setEditValue("");
    },
    [activeRecipeItem, editValue, editingEdit, applyRecipeUpdate, includeDescription, bookHeadings, bookWords],
  );

  // Enter mid-ingredient/mid-step splits the line at the cursor: the text
  // before the cursor stays put, the text after becomes a new line right
  // below it (focused, ready to keep typing) — like hitting Enter in any
  // text editor, rather than committing the whole field.
  const splitEditLine = useCallback(
    (target: RecipeCardEditTarget, before: string, after: string) => {
      if (!activeRecipeItem?.recipe) return;
      const recipe = activeRecipeItem.recipe;
      if (target.kind === "ingredient") {
        const ingredients = recipe.ingredients.slice();
        ingredients[target.index] = {
          ...ingredients[target.index],
          amount: undefined,
          unit: undefined,
          name: before,
          note: undefined,
          raw: before,
        };
        const section = sectionForInsertion(ingredients, target.index + 1);
        ingredients.splice(target.index + 1, 0, { raw: after, name: after, section });
        const nextRecipe = printableRecipe({ ...recipe, ingredients });
        applyRecipeUpdate(activeRecipeItem.id, nextRecipe);
        setEditingEdit({ recipeId: activeRecipeItem.id, target: { kind: "ingredient", index: target.index + 1 } });
        setEditValue(after);
        return;
      }
      if (target.kind === "noteLine") {
        const lines = noteLines(recipe.note);
        lines.splice(target.index, 1, before.trim(), after.trim());
        applyRecipeUpdate(activeRecipeItem.id, printableRecipe({ ...recipe, note: lines.join("\n") }));
        setEditingEdit({ recipeId: activeRecipeItem.id, target: { kind: "noteLine", index: target.index + 1 } });
        setEditValue(after.trim());
        return;
      }
      if (target.kind === "step") {
        const instructions = recipe.instructions.slice();
        instructions[target.index] = { ...instructions[target.index], text: before };
        const section = sectionForInsertion(instructions, target.index + 1);
        instructions.splice(target.index + 1, 0, { step: 0, text: after, section });
        const renumbered = instructions.map((step, i) => ({ ...step, step: i + 1 }));
        const nextRecipe = printableRecipe({ ...recipe, instructions: renumbered });
        applyRecipeUpdate(activeRecipeItem.id, nextRecipe);
        setEditingEdit({ recipeId: activeRecipeItem.id, target: { kind: "step", index: target.index + 1 } });
        setEditValue(after);
      }
    },
    [activeRecipeItem, applyRecipeUpdate],
  );

  /**
   * Delete every line a drag ran across.
   *
   * The rows have always been selectable — each one is its own field, so a
   * drag down a section makes an ordinary browser selection across them — but
   * nothing could act on it, and the page's Backspace handler deliberately
   * stands down while text is selected (it once took a "delete these three
   * steps" as "delete this recipe"). So the selection had no meaning at all:
   * clearing a section meant clicking into each line and emptying it, one at a
   * time, watching the rows renumber under you.
   *
   * Committed against the recipe as it stands rather than through the field
   * editor: a drag that leaves the field being typed in blurs it first, which
   * commits that edit and closes it, so by the time this runs there is nothing
   * in flight to fold in.
   */
  const deleteLines = useCallback(
    (targets: RecipeCardLineTarget[]) => {
      if (!activeRecipeItem?.recipe || targets.length === 0) return;
      const id = activeRecipeItem.id;
      const before = activeRecipeItem.recipe;
      applyRecipeUpdate(id, deleteRecipeLines(before, targets));
      setEditingEdit(null);
      setEditValue("");
      onLinesDeleted?.({
        count: targets.length,
        undo: () => applyRecipeUpdate(id, before),
      });
    },
    [activeRecipeItem, applyRecipeUpdate, onLinesDeleted],
  );

  // Only the currently-active recipe's card ever receives a real inlineEdit
  // object (every other card gets undefined), so this is computed once here
  // rather than freshly per nav item in the render below — keeps the object
  // reference stable across unrelated re-renders, which lets RecipeCardFace's
  // memo() actually skip work instead of re-rendering the active card on
  // every keystroke and every unrelated state change on this page.
  const activeInlineEdit = useMemo<RecipeCardInlineEdit | undefined>(() => {
    // No longer gated on a mode. Text that is ALREADY on the card is editable
    // by clicking it, because the inline editors are a full visual reset
    // (`font: inherit`, no box, no outline until focus) -- a live field and the
    // text it replaces are the same pixels. What still needs a mode is the
    // empty half: a recipe with no note has zero height where the note would
    // go, and there is no way to hover something that is not there. That is
    // `showEmptyFields`, passed to the card separately.
    if (!activeRecipeItem) return undefined;
    return {
      editingTarget: editingEdit?.recipeId === activeRecipeItem.id ? editingEdit.target : null,
      value: editValue,
      onFocusTarget: startEditTarget,
      onValueChange: changeEditValue,
      onCommit: commitEditTarget,
      onSetLineKind: setLineKind,
      lists: activeRecipeItem.recipe
        ? {
            ingredients: listStyle(activeRecipeItem.recipe, "ingredients"),
            steps: listStyle(activeRecipeItem.recipe, "steps"),
            note: listStyle(activeRecipeItem.recipe, "note"),
          }
        : undefined,
      onSetList: setList,
      onCancel: cancelEditTarget,
      onInsertIngredient: insertIngredientAt,
      onInsertStep: insertStepAt,
      onInsertNote: insertNoteAt,
      onSplitLine: splitEditLine,
      onDeleteLines: deleteLines,
      copyLinesText: (targets) =>
        activeRecipeItem.recipe ? recipeLinesToText(activeRecipeItem.recipe, targets) : "",
      onRemoveBranding: brandingRemovable ? removeBranding : undefined,
    };
  }, [
    activeRecipeItem,
    editingEdit,
    editValue,
    changeEditValue,
    startEditTarget,
    commitEditTarget,
    setLineKind,
    setList,
    cancelEditTarget,
    insertIngredientAt,
    insertStepAt,
    insertNoteAt,
    splitEditLine,
    deleteLines,
    brandingRemovable,
    removeBranding,
  ]);

  useEffect(() => {
    const hasEditing = editingEdit
      ? items?.some((item) => item.id === editingEdit.recipeId && item.recipe)
      : true;
    if (!hasEditing) {
      setEditingEdit(null);
      setEditValue("");
    }
  }, [editingEdit, items]);

  // Editing is opt-in per page: leaving edit mode active while flipping to a
  // different page in the deck would carry stray editing/placeholder state onto
  // a recipe the user never asked to edit. Keyed to `resetKey` (the page), not
  // the active recipe, so switching between the two cards of one half sheet
  // keeps edit mode on. Falls back to `activeRecipeId` when unset.
  //
  // A field open on the page being left is saved, as clicking out of it saves
  // it: scrolling away takes the field off its card with no blur to do it. In
  // a layout effect, so the field is read before the next page's card can open
  // one of its own.
  const resetOn = resetKey ?? activeRecipeId;
  const shownRef = useRef(resetOn);
  useLayoutEffect(() => {
    const samePage = shownRef.current === resetOn;
    shownRef.current = resetOn;
    // A recipe we deliberately moved (placement change) is following focus to
    // its new page — skip the reset once so it stays selected AND in edit mode.
    if (keepEditingRef?.current && keepEditingRef.current === activeRecipeId) {
      if (!samePage) keepEditingRef.current = null;
      return;
    }
    if (samePage) {
      if (!editingEdit) return;
      // Only the page of the spread changed. When that is the same recipe's
      // other page, a line just opened may be on its way there, so only one
      // that was typed in, and has gone from the page, is finished.
      const rich = openRichField();
      const typed = rich ? !rich.isConnected && typedValue() !== editValue : typedInRef.current === editingEdit;
      if (editingEdit.recipeId === activeRecipeId && !typed) return;
    } else {
      setPageEditMode(false);
    }
    if (editingEdit) commitEditTarget(typedValue());
    setEditingEdit(null);
    setEditValue("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetOn, sheetKey]);

  /**
   * The reveal ends when the cook is done with the card, not on a Done button
   * (there is none: nobody pressed it). A press anywhere off the card being
   * edited closes it, as does Escape outside a field; a field being typed in
   * is committed first. Presses on the card itself, and on the floating text
   * toolbars that act on its fields, keep it open.
   */
  const closeRevealRef = useRef<() => void>(() => undefined);
  closeRevealRef.current = () => {
    if (editingEdit) commitEditTarget(typedValue());
    setPageEditMode(false);
  };
  useEffect(() => {
    if (!pageEditMode) return;
    const onPress = (event: PointerEvent) => {
      const target = event.target as Element | null;
      if (target?.closest(".recipe-page-slide.is-active .recipe-card, .recipe-text-toolbar")) return;
      closeRevealRef.current();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const target = event.target as Element | null;
      if (target?.closest("input, textarea, [contenteditable='true']")) return;
      closeRevealRef.current();
    };
    document.addEventListener("pointerdown", onPress, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPress, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [pageEditMode]);

  function toggleShowEmptyFields() {
    if (pageEditMode && editingEdit) {
      // A field being hidden by the toggle isn't guaranteed to fire a blur in
      // every browser, so commit explicitly before it goes.
      commitEditTarget(typedValue());
    }
    setPageEditMode((mode) => !mode);
  }

  return { showEmptyFields: pageEditMode, toggleShowEmptyFields, restoreHeadings, addField, activeInlineEdit };
}
