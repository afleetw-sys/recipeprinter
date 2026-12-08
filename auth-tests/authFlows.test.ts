import { deleteUser, connectAuthEmulator, createUserWithEmailAndPassword, getAuth, signInAnonymously, signOut, type Auth, type Persistence } from "firebase/auth";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import { beforeAll, describe, expect, it } from "vitest";
import { purgeAnonymousUser } from "@/lib/anonymousSession";
import { startBrowserAuth } from "@/lib/firebase/startAuth";

/**
 * The sign-in failures that only exist against a real Firebase Auth, so a mock
 * would only be agreeing with us. Each one was found by hand first; these keep them
 * from coming back.
 */

const host = process.env.FIREBASE_AUTH_EMULATOR_HOST;
let appCount = 0;

// A fresh app and Auth per test: nothing carries over between them, the way a page
// load is a fresh document.
function freshAuth(): Auth {
  const app = initializeApp({ apiKey: "demo-key", projectId: "demo-recipeprinter" }, `t${appCount++}`);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${host}`, { disableWarnings: true });
  return auth;
}

let emailCount = 0;
const uniqueEmail = () => `person${Date.now()}-${emailCount++}@example.com`;
const PASSWORD = "correct horse battery";

beforeAll(() => {
  if (!host) throw new Error("Run this through `npm run test:auth`, which starts the Auth emulator.");
});

describe("the anonymous cleanup", () => {
  it("SDK behaviour we guard against: deleting an anonymous user signs out whoever is current", async () => {
    // Characterization, not a wish. `User.delete()` ends in `auth.signOut()`. If a
    // later SDK stops doing this the guard below becomes redundant, not wrong.
    const auth = freshAuth();
    const { user: anonymous } = await signInAnonymously(auth);
    await createUserWithEmailAndPassword(auth, uniqueEmail(), PASSWORD);
    expect(auth.currentUser?.isAnonymous).toBe(false);

    await deleteUser(anonymous);

    expect(auth.currentUser).toBeNull();
  });

  it("leaves a real account signed in when a late cleanup lands on it", async () => {
    const auth = freshAuth();
    const email = uniqueEmail();
    const { user: anonymous } = await signInAnonymously(auth);
    await createUserWithEmailAndPassword(auth, email, PASSWORD);

    await purgeAnonymousUser(auth, anonymous);

    expect(auth.currentUser?.email).toBe(email);
  });

  it("still removes an anonymous session that is the one signed in", async () => {
    const auth = freshAuth();
    const { user: anonymous } = await signInAnonymously(auth);

    await purgeAnonymousUser(auth, anonymous);

    expect(auth.currentUser).toBeNull();
  });
});

/**
 * Where a page keeps its session, shared by every "page load" in a test the way
 * IndexedDB is shared by every load of a site. Firebase's own persistences need a
 * browser; this is the same interface over a Map.
 */
const storedSession = new Map<string, unknown>();
class SharedPersistence {
  static type = "LOCAL" as const;
  readonly type = "LOCAL" as const;
  async _isAvailable() {
    return true;
  }
  async _set(key: string, value: unknown) {
    storedSession.set(key, value);
  }
  async _get(key: string) {
    return storedSession.get(key) ?? null;
  }
  async _remove(key: string) {
    storedSession.delete(key);
  }
  _addListener() {}
  _removeListener() {}
}

/** A page load: a new app and Auth, started the way the app starts it, reading the stored session. The
    session is stored under the app's name, which is the same on every load of a real page. */
let page: FirebaseApp | null = null;
async function loadPage(): Promise<Auth> {
  if (page) await deleteApp(page);
  const app = (page = initializeApp({ apiKey: "demo-key", projectId: "demo-recipeprinter" }, "page"));
  const auth = startBrowserAuth(app, SharedPersistence as unknown as Persistence);
  connectAuthEmulator(auth, `http://${host}`, { disableWarnings: true });
  await auth.authStateReady();
  return auth;
}

/** The server's answer to the check Firebase makes on every load before it restores a stored session. */
async function withStartupCheckAnswered<T>(status: number, message: string, run: () => Promise<T>): Promise<T> {
  const network = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (url.includes("/accounts:lookup")) {
      return new Response(JSON.stringify({ error: { code: status, message } }), {
        status,
        headers: { "Content-Type": "application/json" },
      });
    }
    return network(input, init);
  };
  try {
    return await run();
  } finally {
    globalThis.fetch = network;
  }
}

describe("the stored session on the next visit", () => {
  it("survives a startup check refused for a reason that isn't about the account", async () => {
    const email = uniqueEmail();
    const first = await loadPage();
    await createUserWithEmailAndPassword(first, email, PASSWORD);

    // App Check is enforced on Authentication, so a visit whose reCAPTCHA
    // attestation failed has its check refused. Firebase deletes the stored
    // session on any refusal that isn't a dropped connection, which signed
    // people out on the next visit. An outage or a rate limit is the same.
    const refusals = [
      { status: 401, message: "FIREBASE_APP_CHECK_TOKEN_IS_INVALID" },
      { status: 403, message: "Firebase App Check token is invalid." },
      { status: 503, message: "UNAVAILABLE" },
      { status: 429, message: "TOO_MANY_ATTEMPTS_TRY_LATER" },
    ];
    for (const { status, message } of refusals) {
      const refused = await withStartupCheckAnswered(status, message, loadPage);
      expect(refused.currentUser?.email, `${status} ${message}`).toBe(email);
      // And it is still there for the visit after.
      expect((await loadPage()).currentUser?.email, `after ${status} ${message}`).toBe(email);
    }

    // An answer that IS about the account still ends the session.
    const gone = await withStartupCheckAnswered(400, "USER_NOT_FOUND", loadPage);
    expect(gone.currentUser).toBeNull();
    expect((await loadPage()).currentUser).toBeNull();
  });
});
