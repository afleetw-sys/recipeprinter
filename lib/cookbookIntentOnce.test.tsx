// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, it } from "vitest";

/* "Start a cookbook" carries an intent to /print, and two places act on it:
   opening the project (openProject.ts) and the print page's own effect. Each
   cleared it and built the book. The page's effect read the intent from its
   render, so when both ran before a re-render each saw it set, the book was
   built twice and the welcome opened a second time just after the cook closed
   it (CI, e2e/cookbook-welcome.spec.ts, 2026-12-22). Taking the intent has to
   say who got it, from the current value, so only one of them acts. */

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
  sessionStorage.setItem("recipeprinter:project-meta:v1", JSON.stringify({ cookbookIntent: true }));
});

it("a cookbook intent is taken once, however many ask for it before a re-render", async () => {
  const { useProjectMeta } = await import("@/lib/project");
  const hook = renderHook(() => useProjectMeta());
  expect(hook.result.current.meta.cookbookIntent).toBe(true);

  // Both askers hold the same render's projectMeta, as the two callers do.
  const stale = hook.result.current;
  const takers: unknown[] = [];
  act(() => {
    takers.push(stale.clearCookbookIntent());
    takers.push(stale.clearCookbookIntent());
  });
  expect(takers).toEqual([true, false]);
  expect(hook.result.current.meta.cookbookIntent).toBeUndefined();
  // Nothing left for a later visit either.
  expect(hook.result.current.clearCookbookIntent()).toBe(false);
});
