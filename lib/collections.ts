"use client";

import { withAnonId } from "@/lib/parser";
import type { CollectionState, RecipeCollection, SubmissionMethod, SubmittedRecipe } from "@/lib/book/collection";

/**
 * Collect recipes' adapter: CookPilot's `recipePrinterCollection` callable,
 * the one place collections, their links and submissions are written and
 * where the organizer's `collect_recipes` is checked (lib/book/collection.ts
 * has the rules; app/print/features/collect the organizer's UI; app/c the
 * contributor's page). Whether it shows at all: lib/collectRecipesLive.ts.
 */

export function collectionUrl(token: string, origin?: string): string {
  const base = origin ?? (typeof window !== "undefined" ? window.location.origin : "https://www.recipeprinter.com");
  return `${base}/c/${token}`;
}

async function call<T>(data: Record<string, unknown>): Promise<T> {
  const [{ httpsCallable }, { getFns }] = await Promise.all([
    import("firebase/functions"),
    import("@/lib/firebase/functions"),
  ]);
  return (await httpsCallable(getFns(), "recipePrinterCollection")(withAnonId(data))).data as T;
}

/** One key for one attempt to send or read: base64url-safe, unguessable. */
export function newCollectionKey(): string {
  return crypto.randomUUID();
}

// ---- The organizer's ---------------------------------------------------------------------------

export type OrganizerAnswer =
  | { status: "ok"; collection: RecipeCollection; state: CollectionState }
  | { status: "not_found" | "needs_plan" | "rate_limited" };

export interface CollectionDetails {
  title: string;
  message: string;
  ownerName: string;
  coverUrl: string | null;
}

export function createCollection(
  projectId: string,
  details: CollectionDetails,
  referredByCollectionId: string | null,
): Promise<OrganizerAnswer> {
  return call({ op: "create", projectId, ...details, ...(referredByCollectionId ? { referredByCollectionId } : {}) });
}

export function updateCollection(projectId: string, details: Partial<CollectionDetails>): Promise<OrganizerAnswer> {
  return call({ op: "update", projectId, ...details });
}

export function setCollectionStatus(projectId: string, status: "open" | "closed"): Promise<OrganizerAnswer> {
  return call({ op: "setStatus", projectId, status });
}

export function regenerateCollectionLink(projectId: string): Promise<OrganizerAnswer> {
  return call({ op: "regenerate", projectId });
}

/** The book is gone: its collection, link, submissions and waiting photos go too. Best effort. */
export function deleteCollectionForProject(projectId: string): Promise<void> {
  return call({ op: "deleteForProject", projectId }).then(
    () => undefined,
    (error) => console.warn("RecipePrinter: could not remove a deleted book's collection", error),
  );
}

/**
 * The organizer's own copies of a submission's photos, made before its recipe
 * goes in the book. Repeatable: the same URLs every time.
 */
export async function adoptSubmissionPhotos(projectId: string, submissionId: string): Promise<string[] | null> {
  const answer = await call<{ status: string; photoUrls?: string[] }>({ op: "adoptPhotos", projectId, submissionId });
  return answer.status === "ok" ? (answer.photoUrls ?? []) : null;
}

// ---- The contributor's -------------------------------------------------------------------------

export type ContributorRefusal = "not_found" | "closed" | "paused" | "full" | "rate_limited" | "invalid" | "unavailable";

/** Whether the link takes recipes now, asked on arrival. */
export async function collectionStatusFor(token: string): Promise<CollectionState | "not_found"> {
  const answer = await call<{ status: CollectionState | "not_found" }>({ op: "status", token });
  return answer.status;
}

/**
 * Asks to read a photo or link for this collection. On "ok" the import id
 * carries a ticket the parsers accept, and the read counts against nobody's
 * allowance. A slow or failing answer is a refusal: without a ticket the
 * parser would refuse anyway, and typing the recipe in always works.
 */
export async function reserveCollectionRead(
  token: string,
  importId: string,
  timeoutMs = 8000,
): Promise<"ok" | ContributorRefusal> {
  const timeout = new Promise<"unavailable">((resolve) => setTimeout(() => resolve("unavailable"), timeoutMs));
  const answer = call<{ status: "ok" | ContributorRefusal }>({ op: "reserveParse", token, importId }).then(
    (result) => result.status,
    (): "unavailable" => "unavailable",
  );
  return Promise.race([answer, timeout]);
}

export type SubmitAnswer = { status: "ok"; submissionId: string } | { status: ContributorRefusal };

/**
 * Sends the recipe. `submissionKey` is made once per recipe on the page and
 * sent again on a retry, so a recipe whose answer was lost is stored once.
 */
export function submitToCollection(input: {
  token: string;
  submissionKey: string;
  recipe: SubmittedRecipe;
  contributorName: string;
  note: string;
  photos: string[];
  method: SubmissionMethod;
}): Promise<SubmitAnswer> {
  return call({ op: "submit", ...input });
}
