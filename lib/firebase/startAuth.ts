import { initializeAuth, type Auth, type Dependencies } from "firebase/auth";
import type { FirebaseApp } from "firebase/app";

/**
 * Starts Auth in the browser: `initializeAuth` and what has to be in place
 * before it reads the stored session. Split out of `getFirebaseAuth` so the
 * Auth emulator tests (auth-tests/) start Auth exactly the way a page does.
 */
export function startBrowserAuth(app: FirebaseApp, persistence: Dependencies["persistence"]): Auth {
  const stopGuarding = guardSessionRestore();
  const auth = initializeAuth(app, { persistence });
  void auth.authStateReady().then(stopGuarding, stopGuarding);
  return auth;
}

/**
 * Why people had to sign in on every visit.
 *
 * Before Firebase restores a stored session it asks the server about the user
 * (`accounts:lookup`, and a token refresh first if the token has expired). If
 * that request fails for ANY reason except a dropped connection, the SDK deletes
 * the stored session (`reloadAndSetCurrentUserOrClear`). It assumes a refusal
 * means the account is no longer good.
 *
 * Not here. App Check is enforced on Authentication, so the check is refused
 * whenever this visit's reCAPTCHA attestation didn't come through (blocked,
 * slow, scored low), and that says nothing about the account. Neither does an
 * outage or a rate limit. Each of those used to sign the person out for good.
 *
 * So for the restore only, those refusals reach the SDK as the dropped
 * connection they effectively are, and the SDK does what it already does for
 * one: keeps the session and carries on signed in. A real verdict on the account
 * (deleted, disabled, revoked) still gets through and still signs out. Once the
 * restore is done the guard is gone; after that the SDK only signs out on those
 * verdicts anyway.
 */
const RESTORE_REQUEST = /\/v1\/accounts:lookup|securetoken\.googleapis\.com\/v1\/token/;

export function refusalSaysNothingAboutAccount(status: number, message: string): boolean {
  if (status >= 500 || status === 429) return true;
  return /app[\s_-]?check/i.test(message);
}

function guardSessionRestore(): () => void {
  const host = globalThis;
  const network = host.fetch;
  if (typeof network !== "function") return () => {};

  const guarded: typeof fetch = async (input, init) => {
    const response = await network.call(host, input, init);
    if (response.ok) return response;
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (!RESTORE_REQUEST.test(url)) return response;
    const message = await response
      .clone()
      .json()
      .then((body: { error?: { message?: unknown } }) => String(body?.error?.message ?? ""))
      .catch(() => "");
    if (!refusalSaysNothingAboutAccount(response.status, message)) return response;
    throw new TypeError(`Session check refused (${response.status}); keeping the stored session.`);
  };

  host.fetch = guarded;
  return () => {
    if (host.fetch === guarded) host.fetch = network;
  };
}
