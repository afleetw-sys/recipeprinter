import { describe, expect, it } from "vitest";
import { cookbookPurchaseCanResume, saveCanResume, type PageRebuilt } from "@/lib/book/followUps";
import { hasSomethingToSave } from "@/lib/printAutosave";

/* When a save or a cookbook purchase pressed before signing in carries on
 * used to be the guard chains of two print-page effects (before A-2). These
 * pin the rules to that code, written out as it was on 2026-12-07, over
 * every combination of the page's readiness: carrying on a beat early spends
 * the promise on nothing, which is the bug the guards were added for. */

function* pages(): Generator<PageRebuilt & { cookbook: boolean; cookbookMode: boolean; accessLoading: boolean }> {
  for (const signedIn of [false, true])
    for (const attachChecked of [false, true])
      for (const projectLoading of [false, true])
        for (const itemCount of [null, 0, 2])
          for (const metaHydrated of [false, true])
            for (const cookbook of [false, true])
              for (const accessLoading of [false, true])
                yield { signedIn, attachChecked, projectLoading, itemCount, metaHydrated, cookbook, cookbookMode: cookbook, accessLoading };
}

describe("carrying on after signing in", () => {
  it("a save resumes exactly when the page's effect did", () => {
    const before = (p: ReturnType<typeof pages> extends Generator<infer T> ? T : never) => {
      if (!p.signedIn || !p.attachChecked) return false;
      if (p.projectLoading || p.itemCount === null || !hasSomethingToSave({ itemCount: p.itemCount, cookbook: p.cookbook })) return false;
      if (!p.metaHydrated) return false;
      return true;
    };
    for (const page of Array.from(pages())) expect(saveCanResume(page), JSON.stringify(page)).toBe(before(page));
  });

  it("a cookbook purchase resumes exactly when the page's effect did", () => {
    const before = (p: ReturnType<typeof pages> extends Generator<infer T> ? T : never) => {
      if (!p.signedIn || !p.attachChecked || p.projectLoading || p.itemCount === null) return false;
      if (!p.metaHydrated || !p.cookbookMode) return false;
      if (p.accessLoading) return false;
      return true;
    };
    for (const page of Array.from(pages())) expect(cookbookPurchaseCanResume(page), JSON.stringify(page)).toBe(before(page));
  });
});
