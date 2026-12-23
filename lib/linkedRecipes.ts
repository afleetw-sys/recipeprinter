import type { Recipe, RecipeLink, RecipePagePlacement } from "@/types/recipe";
import { slimRecipe } from "@/lib/slimIngredients";

/**
 * Linked recipes: one recipe used in several projects (a cookbook and the
 * recipe cards printed from it). An edit in one is OFFERED to the others and
 * only ever comes in when the cook says so (Amelia, 2026-12-23): nothing here
 * changes a project on its own.
 *
 * Every project still holds its own full copy of the recipe, so nothing that
 * draws, paginates, exports or saves a project changes. What a linked copy adds
 * is `QueueItem.link`: the shared record it belongs to (lib/linkedRecipeStore)
 * and the version of it this copy last agreed with, as one fingerprint per
 * recipe field. Comparing the copy, that agreed version and the record field by
 * field is what lets two places edit the same recipe without either silently
 * losing the other's change. This file is that comparison, and nothing else:
 * no Firestore, no React, so the rule can be pinned down by a plain test.
 *
 * Only the recipe itself is shared. How a project shows it (a cookbook's page
 * layout, photo crop, chapters, theme, which lines print) stays with the
 * project, because it lives outside `Recipe` already.
 */

/** Where "Print as recipe cards" leaves the lines the new cards should show
    for /print-cards (see `cardSwitchesFromCookbook`). Session storage: it only
    has to survive the one navigation. */
export const CARDS_FROM_COOKBOOK_KEY = "recipeprinter:cards-from-cookbook:v1";

/** "Make a cookbook" from recipe cards leaves this for /print-cards: the card
    project the book comes from, and how many of its recipes wait for the book
    to be bought (see `ProjectMeta.fillFromProjectId`). */
export const BOOK_FROM_CARDS_KEY = "recipeprinter:book-from-cards:v1";

/** "Print as recipe cards" leaves the project the cards were made from, for
    the "From …" line under their name (`ProjectMeta.madeFromProjectId`). */
export const CARDS_SOURCE_KEY = "recipeprinter:cards-source:v1";

/** A paywall's "print just this recipe on its own" (`ProFreeWay` "solo")
    leaves this for /print-cards, which starts a plain card job rather than
    one printed from a cookbook, and /print, which says the job it came from
    is still saved. Session storage: it only has to survive the navigation. */
export const SOLO_CARDS_KEY = "recipeprinter:solo-cards:v1";

/** One fingerprint per recipe field, keyed by field name. */
export type FieldPrints = Record<string, string>;

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/** FNV-1a, 32 bits, as hex. A field's fingerprint only has to tell two
    versions of the same field apart, and it is stored on every linked copy,
    so short beats strong. */
function fingerprint(value: unknown): string {
  const text = stableStringify(value);
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

/** An absent field and an empty one are not the same edit, but an absent
    field and one that is `undefined` are: Firestore drops the second. */
function presentKeys(recipe: Recipe): string[] {
  return Object.entries(recipe)
    .filter(([, value]) => value !== undefined)
    .map(([key]) => key);
}

/**
 * Fingerprints are taken of the recipe as a save stores it (`slimRecipe`): a
 * copy read back from the account has slimmed ingredients and one still in the
 * page does not, and those are the same recipe. Comparing them unslimmed made
 * a freshly opened copy look edited, and it wrote itself out for nothing.
 */
export function fieldPrints(recipe: Recipe): FieldPrints {
  const stored = slimRecipe(recipe);
  const prints: FieldPrints = {};
  for (const key of presentKeys(stored)) {
    prints[key] = fingerprint((stored as unknown as Record<string, unknown>)[key]);
  }
  return prints;
}

function printOf(recipe: Recipe, key: string): string | undefined {
  const value = (slimRecipe(recipe) as unknown as Record<string, unknown>)[key];
  return value === undefined ? undefined : fingerprint(value);
}

function allKeys(...sources: Array<Recipe | FieldPrints>): string[] {
  const keys = new Set<string>();
  for (const source of sources) {
    for (const [key, value] of Object.entries(source)) if (value !== undefined) keys.add(key);
  }
  return Array.from(keys);
}

/** The fields this copy has changed since it last agreed with its record. */
export function changedFields(recipe: Recipe, base: FieldPrints): string[] {
  return allKeys(recipe, base).filter((key) => printOf(recipe, key) !== base[key]);
}

export function hasLocalChanges(recipe: Recipe | undefined, link: RecipeLink | undefined): boolean {
  return Boolean(recipe && link && changedFields(recipe, link.base).length > 0);
}

export interface LinkedMerge {
  /** What the record should hold now: its own recipe with this copy's edits. */
  recipe: Recipe;
  /** Fields changed elsewhere and not here, which this copy can be offered:
      present with the record's value, or present as `undefined` where the
      record removed the field. */
  fromRemote: Partial<Record<keyof Recipe, unknown>>;
  /** The merged recipe differs from the record, so the record must be written. */
  pushes: boolean;
}

/**
 * Field-by-field three-way merge of a linked copy with its record.
 *
 *  - Changed only here: this copy's value is written to the record.
 *  - Changed only elsewhere: the record's value can be offered to this copy.
 *  - Changed in both: this copy's value is written to the record, and the
 *    other project, which still holds its own, is offered it in turn. Neither
 *    copy loses anything.
 *
 * `base` is the record as this copy last agreed with it.
 */
export function mergeLinked(local: Recipe, base: FieldPrints, remote: Recipe): LinkedMerge {
  const merged: Record<string, unknown> = { ...(local as unknown as Record<string, unknown>) };
  const fromRemote: Record<string, unknown> = {};
  const remoteFields = remote as unknown as Record<string, unknown>;
  for (const key of allKeys(local, base, remote)) {
    const localPrint = printOf(local, key);
    const remotePrint = printOf(remote, key);
    if (localPrint === remotePrint) continue;
    if (localPrint !== base[key]) continue;
    merged[key] = remoteFields[key];
    fromRemote[key] = remoteFields[key];
  }
  const recipe = Object.fromEntries(
    Object.entries(merged).filter(([, value]) => value !== undefined),
  ) as unknown as Recipe;
  const pushes = allKeys(recipe, remote).some((key) => printOf(recipe, key) !== printOf(remote, key));
  return { recipe, fromRemote: fromRemote as LinkedMerge["fromRemote"], pushes };
}

/** A copy's recipe with the record's fields applied: what accepting an offer writes. */
export function applyRemoteFields(recipe: Recipe, fromRemote: LinkedMerge["fromRemote"]): Recipe {
  const next: Record<string, unknown> = { ...(recipe as unknown as Record<string, unknown>) };
  for (const [key, value] of Object.entries(fromRemote)) {
    if (value === undefined) delete next[key];
    else next[key] = value;
  }
  return next as unknown as Recipe;
}

/**
 * The recipe as it should be shared out of a book.
 *
 * A book of the cook's own photos used to keep the photo they picked on the
 * BOOK (`placement.photoUrl`), not on the recipe, so a card printed from it
 * would show the website's photo instead. When a recipe is first linked, that
 * choice moves into the recipe, where every format reads it. `""` is a photo
 * the cook removed, which is a choice too.
 */
export function recipeToShare(
  recipe: Recipe,
  placement: RecipePagePlacement | undefined,
  ownPhotosOnly: boolean,
): Recipe {
  if (!ownPhotosOnly || recipe.imageChosen || placement?.photoUrl === undefined) return recipe;
  return { ...recipe, image: placement.photoUrl, imageChosen: true };
}

/** Undefined fields dropped, the way Firestore stores (and hands back) them. */
export function storedRecipe(recipe: Recipe): Recipe {
  return JSON.parse(JSON.stringify(slimRecipe(recipe))) as Recipe;
}

/** A link agreeing with `recipe` at record version `rev`. */
export function linkAt(id: string, rev: number, recipe: Recipe): RecipeLink {
  return { id, rev, base: fieldPrints(storedRecipe(recipe)) };
}

/** Fields as offered: their fingerprints, `""` for one that was removed. */
function printsOfFields(fields: LinkedMerge["fromRemote"], recipe: Recipe): FieldPrints {
  const applied = applyRemoteFields(recipe, fields);
  return Object.fromEntries(Object.keys(fields).map((key) => [key, printOf(applied, key) ?? ""]));
}

function withDeclined(link: RecipeLink, declined: FieldPrints): RecipeLink {
  const { declined: _was, ...rest } = link;
  return Object.keys(declined).length > 0 ? { ...rest, declined } : rest;
}

function setBase(base: FieldPrints, key: string, print: string | undefined) {
  if (print) base[key] = print;
  else delete base[key];
}

/**
 * The link after a merge that left this copy's recipe alone. It agrees with
 * the record on everything except what is only on offer: those fields keep the
 * version this copy still holds, so they are neither mistaken for an edit made
 * here nor forgotten.
 */
export function linkAfterMerge(link: RecipeLink, rev: number, merge: LinkedMerge): RecipeLink {
  const base = fieldPrints(storedRecipe(merge.recipe));
  const declined: FieldPrints = {};
  for (const key of Object.keys(merge.fromRemote)) {
    const theirs = base[key] ?? "";
    setBase(base, key, link.base[key]);
    if (link.declined?.[key] === theirs) declined[key] = theirs;
  }
  return withDeclined({ id: link.id, rev, base }, declined);
}

/** Whether two links say the same thing, whatever order their keys came back in. */
export function sameLink(a: RecipeLink, b: RecipeLink): boolean {
  return stableStringify(a) === stableStringify(b);
}

/** What of a merge to offer the cook: everything they haven't turned down. */
export function offeredFields(
  recipe: Recipe,
  link: RecipeLink,
  fromRemote: LinkedMerge["fromRemote"],
): LinkedMerge["fromRemote"] {
  const prints = printsOfFields(fromRemote, recipe);
  return Object.fromEntries(Object.entries(fromRemote).filter(([key]) => link.declined?.[key] !== prints[key]));
}

/** What an accepted offer replaced and put in, so undoing it can be told from
    an edit (`undoneOffer`). */
export interface AcceptedOffer {
  before: FieldPrints;
  after: FieldPrints;
}

/** The cook said yes. A field edited here since the offer was made keeps the
    edit: that is newer than what they were shown. */
export function acceptOffer(recipe: Recipe, link: RecipeLink, fields: LinkedMerge["fromRemote"]) {
  const edited = new Set(changedFields(recipe, link.base));
  const taken = Object.fromEntries(Object.entries(fields).filter(([key]) => !edited.has(key))) as LinkedMerge["fromRemote"];
  const after = printsOfFields(taken, recipe);
  const before: FieldPrints = {};
  const base = { ...link.base };
  const declined = { ...link.declined };
  for (const [key, print] of Object.entries(after)) {
    before[key] = printOf(recipe, key) ?? "";
    setBase(base, key, print);
    delete declined[key];
  }
  return {
    recipe: applyRemoteFields(recipe, taken),
    link: withDeclined({ ...link, base }, declined),
    accepted: { before, after } satisfies AcceptedOffer,
  };
}

/** The cook said no to these versions. A later change is offered afresh. */
export function declineOffer(recipe: Recipe, link: RecipeLink, fields: LinkedMerge["fromRemote"]): RecipeLink {
  return withDeclined(link, { ...link.declined, ...printsOfFields(fields, recipe) });
}

/**
 * Undo after accepting an offer puts this copy's old fields back. That is
 * turning the change down after all, not an edit to send to the project it came
 * from, so those fields go back to declined. Null when nothing was undone.
 */
export function undoneOffer(recipe: Recipe, link: RecipeLink, { before, after }: AcceptedOffer): RecipeLink | null {
  const undone = Object.keys(after).filter(
    (key) =>
      before[key] !== after[key] && (printOf(recipe, key) ?? "") === before[key] && (link.base[key] ?? "") === after[key],
  );
  if (undone.length === 0) return null;
  const base = { ...link.base };
  const declined = { ...link.declined };
  for (const key of undone) {
    setBase(base, key, before[key]);
    declined[key] = after[key]!;
  }
  return withDeclined({ ...link, base }, declined);
}

/**
 * The project these recipes were made from, for one from before that was
 * remembered (`ProjectMeta.madeFromProjectId`): a shared record is named after
 * the project its recipe was first shared out of (`linkedRecipeId`). Only when
 * most of the recipes came from it, so one borrowed recipe doesn't claim a book.
 */
export function madeFromLinks(
  items: ReadonlyArray<{ recipe?: Recipe; link?: RecipeLink }>,
  projectIds: readonly string[],
  self: string | null,
): string | null {
  const recipes = items.filter((item) => item.recipe);
  if (self && recipes.some((item) => item.link?.id.startsWith(`${self}_`))) return null;
  return (
    projectIds.find(
      (id) => id !== self && recipes.filter((item) => item.link?.id.startsWith(`${id}_`)).length * 2 > recipes.length,
    ) ?? null
  );
}
