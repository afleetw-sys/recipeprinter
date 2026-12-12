import { getToken } from "firebase/app-check";
import { ensureAppCheck } from "./appCheck";
import { currentFirebaseAuth, getFirebaseApp } from "./client";
import { useFirebaseEmulators } from "./emulators";

/**
 * Fetches a fresh sign-in token and a fresh App Check token, ignoring failures.
 *
 * An iPhone tab that wakes after hours in the background sends its first
 * requests with tokens that expired while it slept, and the account refuses
 * them: on 2026-12-10 a paying cook's saves came back `permission-denied` and
 * ten photo uploads failed in the first 16 seconds, then everything worked. A
 * refused save or export calls this and tries once more.
 */
export async function refreshCredentials(): Promise<void> {
  const appCheck = useFirebaseEmulators ? null : ensureAppCheck(getFirebaseApp());
  await Promise.allSettled([
    currentFirebaseAuth()?.currentUser?.getIdToken(true),
    appCheck ? getToken(appCheck, true) : undefined,
  ]);
}
