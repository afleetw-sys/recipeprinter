"use client";

/**
 * "Newer version found", combined without waiting to be asked (the
 * `BookSession` owner, docs/print-architecture.md).
 *
 * The combine used to run only when the cook pressed the save status. In the
 * two weeks to 2026-12-23 five people met a conflict and none pressed it, so
 * what they changed stayed on one device. Now it runs at the first moment that
 * takes nothing out of their hands (lib/quietMoment). Only a real clash, the
 * same thing changed both ways, still waits for the cook.
 */
import { useEffect, useRef, useState } from "react";
import type { AccountSaveStatus } from "@/components/AccountControl";
import { AFTER_EDIT_MS, nothingInHand, onSettling } from "@/lib/quietMoment";

/** A read or write that failed is tried this many times, this far apart. After
    that the status stays, and pressing it tries again. */
const TRIES = 3;
const RETRY_MS = 5_000;

export type CombineResult =
  /** The page and the account both hold the combined book. */
  | "combined"
  /** The cook changed something meanwhile: combine that too. */
  | "again"
  /** Only the cook can answer (a clash), or there's nothing to compare. */
  | "ask"
  | "failed"
  /** Another book is open now; this conflict isn't on screen. */
  | "left";

export function useAutoCombine({ saveStatus, waiting, combine }: {
  saveStatus: AccountSaveStatus | null;
  /** A toast with a button (Undo) is up: replacing the book would break it. */
  waiting: boolean;
  combine: () => Promise<CombineResult>;
}) {
  const combineRef = useRef(combine);
  combineRef.current = combine;
  /** For one conflict: how many tries are left, and when the next may run. */
  const triesLeft = useRef(TRIES);
  const retryAt = useRef(0);
  /** Counts finished tries, so each one schedules the next. The status can't:
      a try that fails at once goes "saving" and back in one render. */
  const [tried, setTried] = useState(0);

  useEffect(() => {
    if (saveStatus === "saved") {
      // A save landed, or a book opened: the next conflict is a new one.
      triesLeft.current = TRIES;
      retryAt.current = 0;
    }
    if (saveStatus !== "conflict" || waiting) return;
    let stopped = false;
    let timer: number | undefined;
    const attempt = () => {
      if (stopped || triesLeft.current <= 0 || !nothingInHand()) return;
      const wait = retryAt.current - Date.now();
      if (wait > 0) {
        window.clearTimeout(timer);
        timer = window.setTimeout(attempt, wait);
        return;
      }
      stopped = true;
      void combineRef.current().then((result) => {
        if (result === "ask") triesLeft.current = 0;
        if (result === "failed") {
          triesLeft.current -= 1;
          retryAt.current = Date.now() + RETRY_MS;
        }
        setTried((count) => count + 1);
      });
    };
    timer = window.setTimeout(attempt, AFTER_EDIT_MS);
    const stopWatching = onSettling(attempt);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stopWatching();
    };
  }, [saveStatus, waiting, tried]);
}
