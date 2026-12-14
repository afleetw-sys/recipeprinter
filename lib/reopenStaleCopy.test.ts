// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { markWorkingCopyEdited, markWorkingCopyRefused, reattachRevision, rememberWorkingBase } from "@/lib/workingBase";
import { BASE_SESSION_KEY, recoverWorkingDraft, saveWorkingDraft } from "@/lib/workingDraft";

/* One book open in two tabs (found in the Release 5 rehearsal, 2026-12-14).
   Tab B saves revision 6 while tab A still holds revision 5. Unreloaded, tab
   A's next save is refused ("Newer version found"). Reloaded, tab A found its
   document again at the account's CURRENT revision, so its old copy counted as
   up to date and its next save wrote over tab B's.

   The rule: a reopened copy is attached at the revision it was last in step
   with, never a newer one it never saw, so its save meets the conflict prompt.
   Whatever state the out-of-date copy is in, and whether it comes back from
   the tab's own storage (a reload) or the device backup (a new tab). */

const BOOK = "book-1";
const SEEN = 5;
const NEWER = 6;

const states: Record<string, () => void> = {
  "no edits since it was saved": () => rememberWorkingBase(BOOK, SEEN),
  "edits not yet sent": () => {
    rememberWorkingBase(BOOK, SEEN);
    markWorkingCopyEdited();
  },
  "edits already refused": () => {
    rememberWorkingBase(BOOK, SEEN);
    markWorkingCopyEdited();
    markWorkingCopyRefused();
  },
};

const reopens: Record<string, () => void> = {
  "a reload of the tab": () => undefined,
  "a new tab from the device backup": () => {
    saveWorkingDraft();
    sessionStorage.clear();
    recoverWorkingDraft();
  },
};

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe("reopening a copy older than the account's", () => {
  it("attaches at the revision the copy was made from, so its save conflicts instead of overwriting", () => {
    for (const [state, enter] of Object.entries(states)) {
      for (const [reopen, run] of Object.entries(reopens)) {
        sessionStorage.clear();
        localStorage.clear();
        enter();
        run();
        expect(sessionStorage.getItem(BASE_SESSION_KEY), `${state}, ${reopen}`).not.toBeNull();
        expect(reattachRevision(BOOK, NEWER).revision, `${state}, ${reopen}`).toBe(SEEN);
      }
    }
  });

  it("attaches a copy in step with the account at the account's revision", () => {
    rememberWorkingBase(BOOK, NEWER);
    expect(reattachRevision(BOOK, NEWER)).toEqual({ revision: NEWER, unsaved: false });
  });
});
