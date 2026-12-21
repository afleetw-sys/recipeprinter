/**
 * Collect recipes: a cookbook's link that anyone can send a recipe through,
 * no account needed. The organizer approves what comes in, and the recipe
 * joins the book as any other recipe does, to be edited there.
 *
 * - Who may collect is the plan model's `collect_recipes` (lib/access/plans.ts):
 *   Studio, or a bought book. CookPilot's `recipePrinterCollection` callable
 *   checks it again on every call that needs it; this module never decides it.
 * - What a contributor sends is a recipe in RecipePrinter's own shape
 *   (`SubmittedRecipe`). Their name becomes `contributedBy` ("Contributor" on
 *   the page), their photo the recipe's photo once it is the organizer's own
 *   copy, and their note joins the recipe's notes only if the organizer ticks it.
 * - Approving is idempotent: a submission becomes one book item whose id is
 *   fixed when it arrives (`collectionItemId`), so adding it twice adds it once.
 *   The status is written after the item is in the book; `inboxOf` finds any
 *   pending submission already in the book so its lost status write is repaired.
 *
 * Pure: no React, Firebase or browser APIs (scripts/print-architecture-check.mjs).
 */
import { ingredientText } from "@/lib/recipeCardLayout";
import type { QueueItem, Recipe } from "@/types/recipe";

/** Whether a collection takes a new recipe now (CookPilot's `collectionState`). */
export type CollectionState = "open" | "closed" | "paused" | "full";

/** A collection as its organizer reads it. Written only by the callable. */
export interface RecipeCollection {
  id: string;
  projectId: string;
  ownerUid: string;
  title: string;
  message: string;
  /** The organizer's name as contributors see it ("Amelia is collecting recipes"). */
  ownerName: string;
  coverUrl: string | null;
  status: "open" | "closed";
  token: string;
  maxSubmissions: number;
  submissionCount: number;
}

/** What `/c/{token}` reads: the collection's public face, nothing more. */
export interface CollectionLink {
  collectionId: string;
  title: string;
  message: string;
  ownerName: string;
  coverUrl: string | null;
  status: "open" | "closed";
}

export type SubmissionMethod = "photo" | "url" | "text";
export type SubmissionStatus = "pending" | "approved" | "declined";

/**
 * The part of a `Recipe` a read or a typed recipe fills, in the same shape
 * (CookPilot's `cleanSubmittedRecipe` keeps exactly these). The photo and the
 * contributor are the submission's own fields, never the recipe's.
 */
export type SubmittedRecipe = Pick<
  Recipe,
  | "title"
  | "description"
  | "ingredients"
  | "instructions"
  | "yield"
  | "prepTime"
  | "cookTime"
  | "totalTime"
  | "ovenTemp"
  | "ingredientsHeading"
  | "stepsHeading"
  | "notesHeading"
  | "note"
  | "sourceUrl"
  | "sourceName"
> & { servings?: string };

export interface CollectionSubmission {
  id: string;
  /** The book item this submission becomes, fixed when it arrived. */
  itemId: string;
  recipe: SubmittedRecipe;
  contributorName: string;
  note?: string;
  /** The waiting photos' download-token URLs, for the inbox only: a book
      uses the organizer's own copies (`adoptPhotos`). */
  photoUrls: string[];
  method: SubmissionMethod;
  status: SubmissionStatus;
  createdAtMs: number | null;
}

/** The id a submission becomes in the book. Matches CookPilot's `itemIdFor`. */
export function collectionItemId(submissionId: string): string {
  return `col-${submissionId}`;
}

function millisOf(value: unknown): number | null {
  const toMillis = (value as { toMillis?: unknown } | null | undefined)?.toMillis;
  return typeof toMillis === "function" ? (toMillis as () => number).call(value) : null;
}

/** A stored submission, read leniently; null when it holds no recipe. */
export function submissionFromStored(id: string, data: Record<string, unknown>): CollectionSubmission | null {
  const recipe = data.recipe as SubmittedRecipe | undefined;
  if (!recipe || typeof recipe !== "object" || typeof recipe.title !== "string") return null;
  return {
    id,
    itemId: typeof data.itemId === "string" ? data.itemId : collectionItemId(id),
    recipe: { ...recipe, ingredients: recipe.ingredients ?? [], instructions: recipe.instructions ?? [] },
    contributorName: typeof data.contributorName === "string" ? data.contributorName : "",
    ...(typeof data.note === "string" && data.note ? { note: data.note } : {}),
    photoUrls: Array.isArray(data.photoUrls) ? data.photoUrls.filter((url): url is string => typeof url === "string") : [],
    method: data.method === "photo" || data.method === "url" ? data.method : "text",
    status: data.status === "approved" || data.status === "declined" ? data.status : "pending",
    createdAtMs: millisOf(data.createdAt),
  };
}

/**
 * A submission as the recipe it becomes in the book. `photoUrls` are the
 * organizer's own copies (`adoptPhotos`), never the waiting ones, which go
 * when the collection does; the first is the recipe's chosen photo, as a photo
 * a cook adds themselves is.
 */
export function recipeFromSubmission(
  submission: Pick<CollectionSubmission, "recipe" | "contributorName" | "note">,
  options: { includeNote: boolean; photoUrls: readonly string[] },
): Recipe {
  const { servings, note: readNote, ...rest } = submission.recipe;
  const notes = [readNote, options.includeNote ? submission.note : undefined]
    .map((text) => text?.trim())
    .filter(Boolean)
    .join("\n\n");
  const image = options.photoUrls[0];
  const name = submission.contributorName.trim();
  return {
    ...rest,
    ingredients: rest.ingredients ?? [],
    instructions: rest.instructions ?? [],
    ...(servings ? { servings } : {}),
    ...(notes ? { note: notes } : {}),
    ...(name ? { contributedBy: name } : {}),
    ...(image ? { image, imageChosen: true } : {}),
  };
}

/** The book item an approved submission becomes. */
export function approvedItem(submission: CollectionSubmission, recipe: Recipe, nowMs: number): QueueItem {
  return {
    id: submission.itemId,
    method: "shared",
    source: "Collect recipes",
    status: "ready",
    title: recipe.title || "Untitled recipe",
    recipe,
    addedAt: nowMs,
  };
}

export type ApproveOutcome = "added" | "already" | "failed";

export interface ApproveDeps {
  /** The organizer's own copies of its photos (`adoptPhotos`); null when refused. */
  adoptPhotos: (submissionId: string) => Promise<string[] | null>;
  /** Puts items in the book as the Add dialog's "Your recipes" does; answers how many landed. */
  addToBook: (items: QueueItem[]) => Promise<number>;
  bookHas: (itemId: string) => boolean;
  /** Records the decision. A lost write is repaired by `inboxOf`. */
  markApproved: (submissionId: string) => Promise<void>;
  now: () => number;
}

/**
 * Approving a submission: the organizer's own photo copies first (so the book
 * never points at a waiting photo, which goes with the collection), then the
 * recipe into the book under its fixed id, then the status. Each step is safe
 * to repeat, so a second press, a second tab or a retry after a failure adds
 * the recipe once.
 */
export async function approveSubmission(
  submission: CollectionSubmission,
  options: { includeNote: boolean },
  deps: ApproveDeps,
): Promise<ApproveOutcome> {
  if (deps.bookHas(submission.itemId)) {
    await deps.markApproved(submission.id).catch(() => undefined);
    return "already";
  }
  let photoUrls: string[] = [];
  if (submission.photoUrls.length > 0) {
    const adopted = await deps.adoptPhotos(submission.id).catch(() => null);
    if (!adopted) return "failed";
    photoUrls = adopted;
  }
  const recipe = recipeFromSubmission(submission, { includeNote: options.includeNote, photoUrls });
  const added = await deps.addToBook([approvedItem(submission, recipe, deps.now())]).catch(() => 0);
  if (added === 0) return deps.bookHas(submission.itemId) ? "already" : "failed";
  await deps.markApproved(submission.id).catch(() => undefined);
  return "added";
}

export interface Inbox {
  /** Waiting for a decision: pending and not in the book. Newest first. */
  waiting: CollectionSubmission[];
  declined: CollectionSubmission[];
  /** In the book: approved, or pending with its item already there. */
  added: CollectionSubmission[];
  /** Pending ones already in the book, whose approval was never recorded. */
  toMarkApproved: string[];
}

/** The inbox as the organizer sees it, from the submissions and the book's item ids. */
export function inboxOf(submissions: readonly CollectionSubmission[], bookItemIds: ReadonlySet<string>): Inbox {
  const inbox: Inbox = { waiting: [], declined: [], added: [], toMarkApproved: [] };
  const newestFirst = [...submissions].sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
  for (const submission of newestFirst) {
    const inBook = bookItemIds.has(submission.itemId);
    if (submission.status === "approved") inbox.added.push(submission);
    else if (submission.status === "declined") inbox.declined.push(submission);
    else if (inBook) {
      inbox.added.push(submission);
      inbox.toMarkApproved.push(submission.id);
    } else inbox.waiting.push(submission);
  }
  return inbox;
}

// ---- The contributor's form ----------------------------------------------------------------------

/** The recipe as the contributor's plain form shows it: one line per ingredient or step. */
export interface SubmissionForm {
  title: string;
  ingredients: string;
  steps: string;
  servings: string;
  time: string;
}

export const EMPTY_SUBMISSION_FORM: SubmissionForm = { title: "", ingredients: "", steps: "", servings: "", time: "" };

/** Lines from a textarea: one per line, blanks dropped. */
export function linesOf(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

const SUBMITTED_FIELDS = [
  "description",
  "yield",
  "prepTime",
  "cookTime",
  "totalTime",
  "ovenTemp",
  "ingredientsHeading",
  "stepsHeading",
  "notesHeading",
  "note",
  "sourceUrl",
  "sourceName",
] as const;

/**
 * The part of a read recipe a contributor sends. A photo the parser found on a
 * website, tags, nutrition and the like stay behind: the organizer's book
 * takes the contributor's own photo, and the rest isn't theirs to send.
 */
export function submittedFieldsOf(recipe: Recipe): SubmittedRecipe {
  const out: SubmittedRecipe = {
    title: recipe.title ?? "",
    ingredients: recipe.ingredients ?? [],
    instructions: recipe.instructions ?? [],
  };
  for (const key of SUBMITTED_FIELDS) {
    const value = recipe[key];
    if (typeof value === "string" && value.trim()) out[key] = value;
  }
  if (recipe.servings != null && String(recipe.servings).trim()) out.servings = String(recipe.servings);
  return out;
}

export function submissionFormFrom(recipe: Partial<SubmittedRecipe>): SubmissionForm {
  return {
    title: recipe.title ?? "",
    ingredients: (recipe.ingredients ?? []).map(ingredientText).filter(Boolean).join("\n"),
    steps: (recipe.instructions ?? []).map((step) => step.text).filter(Boolean).join("\n"),
    servings: recipe.servings != null ? String(recipe.servings) : "",
    time: recipe.totalTime || recipe.cookTime || recipe.prepTime || "",
  };
}

/**
 * The form as the recipe to send. `read` is the recipe a photo or link gave,
 * if any: everything the form doesn't show (description, oven, yield, its
 * headings, the link it came from) goes with it. A list the contributor didn't
 * change keeps its parts as read, chapters of ingredients included; one they
 * changed is their lines as typed. The time shown is the read's longest, so it
 * is only replaced when they changed it.
 */
export function recipeFromSubmissionForm(form: SubmissionForm, read?: Partial<SubmittedRecipe> | null): SubmittedRecipe {
  const readForm = read ? submissionFormFrom(read) : EMPTY_SUBMISSION_FORM;
  const { title: _title, ingredients: readIngredients, instructions: readSteps, servings: _servings, ...kept } = read ?? {};
  const ingredients =
    read && form.ingredients === readForm.ingredients && readIngredients
      ? readIngredients
      : linesOf(form.ingredients).map((raw) => ({ raw }));
  const instructions =
    read && form.steps === readForm.steps && readSteps
      ? readSteps
      : linesOf(form.steps).map((text, index) => ({ step: index + 1, text }));
  const servings = form.servings.trim();
  const time = form.time.trim();
  const timeChanged = time !== readForm.time.trim();
  const out: SubmittedRecipe = { ...kept, title: form.title.trim(), ingredients, instructions };
  if (servings) out.servings = servings;
  if (timeChanged) {
    delete out.prepTime;
    delete out.cookTime;
    delete out.totalTime;
    if (time) out.totalTime = time;
  }
  return out;
}

/** A title and either half: an ingredient list alone, or steps alone, is a recipe. */
export function submissionFormComplete(form: SubmissionForm): boolean {
  return Boolean(form.title.trim()) && (linesOf(form.ingredients).length > 0 || linesOf(form.steps).length > 0);
}
