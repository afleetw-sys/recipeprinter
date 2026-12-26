import { useEffect, useState } from "react";
import { localStore } from "@/lib/storage";

/**
 * Which row the avatar menu shows for /partner: Partner, Share and earn (someone given a gift
 * invite, who can join as a partner), or none.
 *
 * The user doc carries `recipePrinterPartner` or `recipePrinterCanJoin`, written only by CookPilot
 * (the rules don't let a client set them). They decide only which row shows: the partner page
 * itself asks the server. The answer is kept on this device, so the row is there the moment the menu
 * opens, and read again (one document) when the menu opens and the kept answer is over an hour
 * old. Firestore is loaded only then, never on page load, since the header is on every page.
 */
const KEY_PREFIX = "rp.partnerRow:";
const STALE_MS = 60 * 60 * 1000;

export type PartnerRow = "partner" | "join" | null;
/** `join` is missing on answers kept before it existed. */
type Stored = { partner: boolean; join?: boolean; at: number };

function rowOf(stored: Pick<Stored, "partner" | "join"> | null): PartnerRow {
  return stored?.partner ? "partner" : stored?.join ? "join" : null;
}

function store(uid: string, row: PartnerRow): void {
  const stored: Stored = { partner: row === "partner", join: row === "join", at: Date.now() };
  localStore.set(`${KEY_PREFIX}${uid}`, JSON.stringify(stored));
}

function readStored(uid: string): Stored | null {
  try {
    const raw = localStore.get(`${KEY_PREFIX}${uid}`);
    if (!raw) return null;
    const stored = JSON.parse(raw) as Partial<Stored>;
    return typeof stored.partner === "boolean" && typeof stored.at === "number"
      ? { partner: stored.partner, join: stored.join === true, at: stored.at }
      : null;
  } catch {
    return null;
  }
}

const inFlight = new Map<string, Promise<PartnerRow | undefined>>();

async function readRow(uid: string): Promise<PartnerRow | undefined> {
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
      const row = rowOf({
        partner: snap.get("recipePrinterPartner") === true,
        join: snap.get("recipePrinterCanJoin") === true,
      });
      store(uid, row);
      return row;
    } catch {
      // Offline or not allowed: keep whatever this device already knew.
      return undefined;
    } finally {
      inFlight.delete(uid);
    }
  })();
  inFlight.set(uid, read);
  return read;
}

/** The partner page knows for certain (a claim, or the server's answer): the row follows at once. */
export function rememberPartnerRow(uid: string, row: PartnerRow): void {
  store(uid, row);
}

export function usePartnerMenuRow(uid: string | undefined, open: boolean): PartnerRow {
  const [row, setRow] = useState<PartnerRow>(() => (uid ? rowOf(readStored(uid)) : null));

  useEffect(() => {
    setRow(uid ? rowOf(readStored(uid)) : null);
  }, [uid]);

  useEffect(() => {
    if (!open || !uid) return;
    const stored = readStored(uid);
    if (stored && Date.now() - stored.at < STALE_MS) {
      setRow(rowOf(stored));
      return;
    }
    let cancelled = false;
    void readRow(uid).then((result) => {
      if (!cancelled && result !== undefined) setRow(result);
    });
    return () => {
      cancelled = true;
    };
  }, [open, uid]);

  return row;
}
