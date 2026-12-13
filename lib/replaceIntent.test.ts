// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  REPLACE_WINDOW_MS,
  changeRecipeTipEligible,
  findReplacement,
  markChangeRecipeTipSeen,
  noteChangeRecipeUsed,
  recordReplaceEntry,
  takePendingChangeRecipeTip,
  type DeckChange,
  type ReplaceEntry,
} from "@/lib/replaceIntent";

const MIN = 60_000;

function arrived(at: number, recipeId: string, before: number, after: number, extra: Partial<DeckChange> = {}): DeckChange {
  return { kind: "arrived", at, owner: "alice", projectId: "p1", recipeId, before, after, ...extra };
}
function removed(at: number, recipeId: string, before: number, after: number, extra: Partial<DeckChange> = {}): DeckChange {
  return { kind: "removed", at, owner: "alice", projectId: "p1", recipeId, before, after, ...extra };
}

/** Records each entry in turn; the route of the first match, if any. */
function play(entries: ReplaceEntry[], keepTip = false): string | null {
  let route: string | null = null;
  for (const entry of entries) {
    const match = recordReplaceEntry(entry, { now: entry.at, keepTip });
    route ??= match?.route ?? null;
  }
  return route;
}

beforeEach(() => window.localStorage.clear());

describe("one in, one out on a deck of one", () => {
  it("matches each way of replacing a recipe by hand, and nothing that isn't one", () => {
    const cases: Array<[string, ReplaceEntry[], string | null]> = [
      ["delete, then import", [removed(0, "a", 1, 0), arrived(2 * MIN, "b", 0, 1)], "delete_then_import"],
      [
        "delete, then import from home (a new project)",
        [removed(0, "a", 1, 0), arrived(2 * MIN, "b", 0, 1, { projectId: "p2" })],
        "delete_then_import",
      ],
      ["add, then delete the first", [arrived(0, "b", 1, 2), removed(MIN, "a", 2, 1)], "add_then_delete"],
      [
        "home import, then delete the old project",
        [
          { kind: "set_aside", at: 0, projectId: "old", recipeIds: ["a"] },
          arrived(MIN, "b", 0, 1, { projectId: "new" }),
          { kind: "discarded", at: 3 * MIN, owner: "alice", projectIds: ["old"], recipeIds: [] },
        ],
        "home_then_delete",
      ],
      [
        "home import, then delete the old recipe from the library",
        [
          { kind: "set_aside", at: 0, projectId: "old", recipeIds: ["a"] },
          { kind: "discarded", at: MIN, owner: "alice", projectIds: [], recipeIds: ["a"] },
          arrived(2 * MIN, "b", 0, 1, { projectId: "new" }),
        ],
        "home_then_delete",
      ],
      // False positives.
      ["building a collection", [arrived(0, "b", 1, 2), arrived(MIN, "c", 2, 3)], null],
      ["tidying a deck", [removed(0, "a", 3, 2), removed(MIN, "b", 2, 1)], null],
      ["curating a bigger deck", [arrived(0, "d", 3, 4), removed(MIN, "a", 4, 3)], null],
      ["deleting the import that just arrived", [arrived(0, "b", 1, 2), removed(MIN, "b", 2, 1)], null],
      ["the first recipe, then deleting it", [arrived(0, "a", 0, 1), removed(MIN, "a", 1, 0)], null],
      ["too far apart", [removed(0, "a", 1, 0), arrived(REPLACE_WINDOW_MS + MIN, "b", 0, 1)], null],
      [
        "another account on the same device",
        [removed(0, "a", 1, 0), arrived(MIN, "b", 0, 1, { owner: "bob" })],
        null,
      ],
      [
        "a different project, not emptied first",
        [arrived(0, "b", 1, 2, { projectId: "p2" }), removed(MIN, "a", 2, 1)],
        null,
      ],
      [
        "home import of a bigger project, then deleting it",
        [
          { kind: "set_aside", at: 0, projectId: "old", recipeIds: ["a", "c"] },
          arrived(MIN, "b", 0, 1, { projectId: "new" }),
          { kind: "discarded", at: 2 * MIN, owner: "alice", projectIds: ["old"], recipeIds: [] },
        ],
        null,
      ],
      [
        "deleting some other project after a home import",
        [
          { kind: "set_aside", at: 0, projectId: "old", recipeIds: ["a"] },
          arrived(MIN, "b", 0, 1, { projectId: "new" }),
          { kind: "discarded", at: 2 * MIN, owner: "alice", projectIds: ["unrelated"], recipeIds: [] },
        ],
        null,
      ],
    ];
    for (const [name, entries, route] of cases) {
      window.localStorage.clear();
      expect(play(entries), name).toBe(route);
      // The same entries in one go agree with recording them one at a time.
      expect(findReplacement(entries)?.route ?? null, `${name} (all at once)`).toBe(route);
    }
  });

  it("counts a replacement once, and holds a tip earned away from the deck for this account only", () => {
    expect(play([removed(0, "a", 1, 0), arrived(MIN, "b", 0, 1)])).toBe("delete_then_import");
    // The same delete doesn't pair with a later import too.
    expect(recordReplaceEntry(arrived(2 * MIN, "c", 0, 1), { now: 2 * MIN })).toBeNull();

    window.localStorage.clear();
    play(
      [
        { kind: "set_aside", at: 0, projectId: "old", recipeIds: ["a"] },
        arrived(MIN, "b", 0, 1, { projectId: "new" }),
        { kind: "discarded", at: 2 * MIN, owner: "alice", projectIds: ["old"], recipeIds: [] },
      ],
      true,
    );
    expect(takePendingChangeRecipeTip("bob", 3 * MIN)).toBeNull();
    expect(takePendingChangeRecipeTip("alice", 3 * MIN)).toBe("home_then_delete");
    expect(takePendingChangeRecipeTip("alice", 4 * MIN)).toBeNull();
  });

  it("is never offered to someone who has seen it or uses Change recipe", () => {
    expect(changeRecipeTipEligible()).toBe(true);
    markChangeRecipeTipSeen();
    expect(changeRecipeTipEligible()).toBe(false);
    window.localStorage.clear();
    noteChangeRecipeUsed();
    expect(changeRecipeTipEligible()).toBe(false);
  });
});
