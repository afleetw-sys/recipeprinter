import { useEffect, useState } from "react";
import { localStore } from "@/lib/storage";

/**
 * Whether the avatar menu shows a Partner row (going to /partner).
 *
 * A partner's user doc carries `recipePrinterPartner: true`, written only by CookPilot (the rules
 * don't let a client set it). It decides only whether the row shows: the partner page itself
 * asks the server. The answer is kept on this device, so the row is there the moment the menu
 * opens, and read again (one document) when the menu opens and the kept answer is over an hour
 * old. Firestore is loaded only then, never on page load, since the header is on every page.
 */
const KEY_PREFIX = "rp.partnerRow:";
const STALE_MS = 60 * 60 * 1000;

type Stored = { partner: boolean; at: number };

function readStored(uid: string): Stored | null {
  try {
    const raw = localStore.get(`${KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<Stored>;
    return typeof stored.partner === "boolean" && typeof stored.at === "number"
      ? { partner: stored.partner, at: stored.at }
      : null;
  } catch {
    return null;
  }
}

const inFlight = new Map<string, Promise<boolean | null>>();

async function readPartnerFlag(uid: string): Promise<boolean | null> {
  const pending = inFlight.get(uid);
  if (pending) return pending;
  const read = (async () => {
    try {
      const [{ doc, getDoc }, { getDb }, { recipePrinterUserPath }] = await Promise.all([
        import("firebase/firestore"),
        import("@/lib/firebase/db"),
        import("@/lib/firebase/recipePrinterPaths"),
      ]);
      const snap = await getDoc(doc(getDb(), ...recipePrinterUserPath(uid)));
      const partner = snap.get("recipePrinterPartner") === true;
      localStore.set(`${KEY_PREFIX}${uid}`, JSON.stringify({ partner, at: Date.now() }));
      return partner;
    } catch {
      // Offline or not allowed: keep whatever this device already knew.
      return null;
    } finally {
      inFlight.delete(uid);
    }
  })();
  inFlight.set(uid, read);
  return read;
}

/** The partner page knows for certain (a claim, or the server's answer): the row follows at once. */
export function rememberPartnerRow(uid: string, partner: boolean): void {
  localStore.set(`${KEY_PREFIX}${uid}`, JSON.stringify({ partner, at: Date.now() }));
}

export function usePartnerMenuRow(uid: string | undefined, open: boolean): boolean {
  const [partner, setPartner] = useState(() => (uid ? readStored(uid)?.partner ?? false : false));

  useEffect(() => {
    setPartner(uid ? readStored(uid)?.partner ?? false : false);
  }, [uid]);

  useEffect(() => {
    if (!open || !uid) return;
    const stored = readStored(uid);
    if (stored && Date.now() - stored.at < STALE_MS) return;
    let cancelled = false;
    void readPartnerFlag(uid).then((result) => {
      if (!cancelled && result !== null) setPartner(result);
    });
    return () => {
      cancelled = true;
    };
  }, [open, uid]);

  return partner;
}
