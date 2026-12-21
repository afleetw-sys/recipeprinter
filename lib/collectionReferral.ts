"use client";

import { registerCollectionReferral } from "@/lib/analytics";

/**
 * `referred_by_collection_id`: the first collection whose link this browser
 * opened. Kept for 90 days in localStorage and a cookie (either survives
 * alone; the cookie outlives a cleared localStorage and is shared across tabs
 * that saw different storage, which is how the import meter's id once split).
 * Read when the visitor makes a collection of their own, so the new
 * collection records where it came from, and registered with PostHog for
 * every later event.
 */

const KEY = "rp_ref_collection";
const MAX_AGE_S = 90 * 24 * 60 * 60;
const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

interface Stored {
  id: string;
  atMs: number;
}

function readCookie(): string | null {
  if (typeof document === "undefined") return null;
  const match = document.cookie.split("; ").find((part) => part.startsWith(`${KEY}=`));
  const value = match ? decodeURIComponent(match.slice(KEY.length + 1)) : "";
  return ID_PATTERN.test(value) ? value : null;
}

function readLocal(): string | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    const stored = raw ? (JSON.parse(raw) as Stored) : null;
    if (!stored || !ID_PATTERN.test(stored.id)) return null;
    return Date.now() - stored.atMs < MAX_AGE_S * 1000 ? stored.id : null;
  } catch {
    return null;
  }
}

export function referringCollectionId(): string | null {
  if (typeof window === "undefined") return null;
  return readCookie() ?? readLocal();
}

/** A collection's link was opened here. The first one keeps the credit. */
export function rememberReferringCollection(collectionId: string): void {
  if (typeof window === "undefined" || !ID_PATTERN.test(collectionId)) return;
  const existing = referringCollectionId();
  const id = existing ?? collectionId;
  if (!existing) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify({ id, atMs: Date.now() } satisfies Stored));
    } catch {
      // Private mode or a full quota: the cookie still holds it.
    }
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${KEY}=${encodeURIComponent(id)}; Max-Age=${MAX_AGE_S}; Path=/; SameSite=Lax${secure}`;
  }
  registerCollectionReferral(id);
}
