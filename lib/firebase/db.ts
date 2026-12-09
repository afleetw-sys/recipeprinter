import {
  connectFirestoreEmulator,
  disableNetwork,
  enableNetwork,
  getFirestore,
  type Firestore,
} from "firebase/firestore";
import { getFirebaseApp } from "./client";
import { FIREBASE_EMULATOR, useFirebaseEmulators } from "./emulators";
import { firestorePausedForPrint, registerFirestoreNetwork } from "./printPause";

// Lazy, never initializes Firestore during server prerender (see client.ts).
// App Check is initialized inside getFirebaseApp(), so this Firestore instance
// is already attested by the time it issues a request.
let dbInstance: Firestore | null = null;
export function getDb(): Firestore {
  if (!dbInstance) {
    dbInstance = getFirestore(getFirebaseApp());
    if (useFirebaseEmulators) {
      connectFirestoreEmulator(dbInstance, FIREBASE_EMULATOR.host, FIREBASE_EMULATOR.firestorePort);
    }
    // So a print can close it (lib/firebase/printPause), without the print
    // page having to load Firestore to hold that switch.
    const db = dbInstance;
    registerFirestoreNetwork({ close: () => disableNetwork(db), open: () => enableNetwork(db) });
  }
  return dbInstance;
}

/**
 * Firestore Lite on the same app: each read is one request, answered whole.
 *
 * For a document too big for the live connection. Every getDoc in the full SDK
 * goes through that connection (the Listen stream), which hands a large
 * document back slowly: a 400-recipe cookbook (4.6 MB as JSON) took about 8 s
 * through it on a Mac and 0.35 s as a single request (2026-12-09), and on a
 * phone the stream passed the 15 s a read gets. Auth and App Check come from
 * the same app, so the rules see the same signed-in cook.
 */
let oneShotDb: Promise<import("firebase/firestore/lite").Firestore> | null = null;
export function getOneShotDb(): Promise<import("firebase/firestore/lite").Firestore> {
  oneShotDb ??= import("firebase/firestore/lite").then(({ getFirestore: getLite, connectFirestoreEmulator: connectLite }) => {
    const db = getLite(getFirebaseApp());
    if (useFirebaseEmulators) connectLite(db, FIREBASE_EMULATOR.host, FIREBASE_EMULATOR.firestorePort);
    return db;
  });
  return oneShotDb;
}

/**
 * Close and reopen Firestore's connection, for one that has stopped answering
 * without dropping (see lib/serverReadDeadline). Firestore cannot tell such a
 * connection apart from a healthy one, so it never replaces it by itself; until
 * now only a reload did. Leaves a print's pause alone: that pause is undone by
 * its own resume.
 */
export function restartFirestoreNetwork(): void {
  if (!dbInstance || firestorePausedForPrint()) return;
  const db = dbInstance;
  void disableNetwork(db)
    .then(() => (firestorePausedForPrint() ? undefined : enableNetwork(db)))
    .catch(() => undefined);
}

/**
 * A whole collection in one request (Firestore Lite), optionally newest first.
 *
 * Always from the server: Lite keeps no cache, so offline this rejects rather
 * than answering "there are none" (the reason lib/serverListReads.test.ts bans
 * the full SDK's plain getDocs everywhere else). Used where a page waits on a
 * list, because the live connection can leave it waiting about 10 s
 * (lib/projectsPageReads.test.ts).
 */
export async function readCollectionOnce(
  segments: readonly string[],
  newestFirstBy?: string,
): Promise<{ docs: Array<{ id: string; data(): Record<string, unknown> }> }> {
  // One after the other: getOneShotDb has already loaded the module, so the
  // second import costs nothing.
  const db = await getOneShotDb();
  const { collection, getDocs, orderBy, query } = await import("firebase/firestore/lite");
  const [first, ...rest] = segments;
  const ref = collection(db, first, ...rest);
  return getDocs(newestFirstBy ? query(ref, orderBy(newestFirstBy, "desc")) : ref);
}
