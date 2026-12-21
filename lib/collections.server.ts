import { cache } from "react";
import { FIREBASE_EMULATOR, useFirebaseEmulators } from "@/lib/firebase/emulators";
import { decodeFirestoreDocument, type FirestoreRestDocument } from "@/lib/sharedRecipeCards.server";
import type { CollectionLink } from "@/lib/book/collection";

/**
 * Reads a collection's public link document for `/c/{token}` and its share
 * preview, over Firestore's REST API with the web key (no Admin SDK in this
 * project; see lib/sharedRecipeCards.server.ts). The rules allow `get` on
 * `collectionLinks/{token}` to anyone and nothing else.
 *
 * Server-only (React's `cache` exists only under the react-server condition).
 * `no-store` so a closed or replaced link stops working on the next visit;
 * `cache` so the page and its metadata share one read per request.
 */

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{22}$/;

function linkDocumentUrl(token: string): string {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ?? "";
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "";
  if (!projectId) throw new Error("Missing Firebase web configuration.");
  const path = `products/recipePrinter/collectionLinks/${encodeURIComponent(token)}`;
  const origin = useFirebaseEmulators
    ? `http://${FIREBASE_EMULATOR.host}:${FIREBASE_EMULATOR.firestorePort}`
    : "https://firestore.googleapis.com";
  const key = apiKey && !useFirebaseEmulators ? `?key=${apiKey}` : "";
  return `${origin}/v1/projects/${projectId}/databases/(default)/documents/${path}${key}`;
}

function isCollectionLink(data: Record<string, unknown> | null): data is Record<string, unknown> & CollectionLink {
  return Boolean(
    data &&
      typeof data.collectionId === "string" &&
      typeof data.title === "string" &&
      (data.status === "open" || data.status === "closed"),
  );
}

/** The link, or null when the token is malformed, unknown or replaced. */
export const fetchCollectionLink = cache(async (token: string): Promise<CollectionLink | null> => {
  if (!TOKEN_PATTERN.test(token)) return null;
  const response = await fetch(linkDocumentUrl(token), { cache: "no-store" });
  if (response.status === 403 || response.status === 404) return null;
  if (!response.ok) throw new Error(`Firestore REST read failed: ${response.status}`);
  const data = decodeFirestoreDocument((await response.json()) as FirestoreRestDocument);
  if (!isCollectionLink(data)) return null;
  return {
    collectionId: data.collectionId,
    title: data.title,
    message: typeof data.message === "string" ? data.message : "",
    ownerName: typeof data.ownerName === "string" ? data.ownerName : "",
    coverUrl: typeof data.coverUrl === "string" ? data.coverUrl : null,
    status: data.status,
  };
});
