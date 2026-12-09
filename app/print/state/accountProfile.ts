import { useEffect, useState } from "react";
import type { User } from "firebase/auth";
import {
  loadRecipePrinterUserProfile,
  type RecipePrinterMirroredEntitlement,
} from "@/lib/recipePrinterUserProfile";

/**
 * The signed-in account's RecipePrinter profile, owned in one place (A-3, out
 * of the print page, where the state sat at the top and the effect that loads
 * it 1,300 lines below).
 *
 * The effect only sets this hook's own state, after an async read or on sign
 * out, and nothing else reads what it writes within the same commit, so it is
 * free of the page's effect order: it ran late in the page and now runs early,
 * with the same result.
 */
export function useAccountProfile(cookPilotUser: User | null) {
  // The durable, server-verified fallback for when the live RevenueCat SDK
  // can't be reached — see lib/proAccessFallback.ts. Null until a signed-in
  // profile has actually loaded; there is nothing to fall back to for a
  // signed-out browser (an anonymous purchase has no server-side mirror).
  const [mirroredEntitlements, setMirroredEntitlements] =
    useState<Record<string, RecipePrinterMirroredEntitlement> | null>(null);
  const [mirrorSyncedAtMs, setMirrorSyncedAtMs] = useState<number | null>(null);
  // Which account's profile read has finished, either way, so the page can
  // tell "no Pro" from "not answered yet" (see lib/proStatusGate.ts).
  const [profileSettledUid, setProfileSettledUid] = useState<string | null>(null);
  // When this account's first-ever cookbook was granted (server-written,
  // write-once — see lib/cookbookProduct.ts's isFirstCookbookDiscountEligible).
  // Null means never. Set optimistically the instant a discounted purchase
  // grants (see the `onCookbookGranted` callback below) so a second cookbook
  // purchase started later in the SAME session can't also resolve the
  // discounted product before the next real profile load would catch it.
  const [firstCookbookGrantedAt, setFirstCookbookGrantedAt] = useState<number | null>(null);

  useEffect(() => {
    if (!cookPilotUser) {
      setMirroredEntitlements(null);
      setMirrorSyncedAtMs(null);
      setFirstCookbookGrantedAt(null);
      return;
    }
    let cancelled = false;
    loadRecipePrinterUserProfile(cookPilotUser.uid)
      .then((profile) => {
        if (cancelled) return;
        setMirroredEntitlements(profile.mirroredEntitlements);
        setMirrorSyncedAtMs(profile.syncedAtMs);
        setFirstCookbookGrantedAt(profile.firstCookbookGrantedAt);
        setProfileSettledUid(cookPilotUser.uid);
      })
      .catch((error) => {
        if (cancelled) return;
        setProfileSettledUid(cookPilotUser.uid);
        console.warn("RecipePrinter: could not load account profile", error);
        // Leave mirroredEntitlements/mirrorSyncedAtMs at whatever they were —
        // a Firestore read failure here shouldn't discard an already-loaded
        // fallback the live-SDK path might still need a moment from now.
      });
    return () => {
      cancelled = true;
    };
    // Keyed on the uid, so a token refresh does not re-read the
    // profile document for an account that has not changed. /projects already
    // keys its account effects this way and documents why.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cookPilotUser?.uid]);

  return { mirroredEntitlements, mirrorSyncedAtMs, profileSettledUid, firstCookbookGrantedAt, setFirstCookbookGrantedAt };
}
