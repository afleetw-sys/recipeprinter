import { describe, expect, it } from "vitest";
import { cookbookPurchaseBadge, libraryProjects, projectListTitle, projectDeletable } from "@/lib/projectLibrary";
import type { PrintProjectSummary } from "@/types/recipe";

/* What is in a cook's library, as both surfaces that show it must agree.
 *
 * `/projects` and the account dropdown each composed their own answer out of
 * the same helpers, and disagreed in the direction that costs money: signed in,
 * the menu listed only the account's projects and never merged the device
 * shelf. A cookbook bought while signed out keeps its unlock locally against
 * the local project id until the webhook lands or the book is adopted — so it
 * was on /projects and missing from the menu. Signing in made a book you had
 * paid for disappear from the control you actually reach for.
 *
 * They call one function now, and this is where its rules are pinned. */

function summary(over: Partial<PrintProjectSummary> & { id: string }): PrintProjectSummary {
  return {
    kind: "cookbook",
    title: over.id,
    updatedAt: 1,
    createdAt: 1,
    recipeCount: 3,
    coverThumbs: [],
    sections: [],
    ...over,
  } as PrintProjectSummary;
}

/** A summary carrying recipe ids, which is what fork detection compares. */
function book(id: string, updatedAt: number, itemIds: string[]): PrintProjectSummary {
  return summary({
    id,
    updatedAt,
    createdAt: updatedAt,
    sections: [{ id: "s1", itemIds } as PrintProjectSummary["sections"][number]],
  });
}

const paid = (...ids: string[]) => (id: string) => ids.includes(id);
const nonePaid = () => false;

describe("what is in the library", () => {
  it("lists the account's projects", () => {
    const listed = libraryProjects({
      accountProjects: [summary({ id: "a" }), summary({ id: "b" })],
      localProjects: [],
      isPaidCookbook: nonePaid,
    });
    expect(listed.map((p) => p.id).sort()).toEqual(["a", "b"]);
  });

  /* The bug this function exists for. */
  it("lists a paid, device-only cookbook even when signed in", () => {
    const listed = libraryProjects({
      accountProjects: [summary({ id: "in-account" })],
      localProjects: [summary({ id: "bought-signed-out" })],
      isPaidCookbook: paid("bought-signed-out"),
    });
    expect(listed.map((p) => p.id).sort()).toEqual(["bought-signed-out", "in-account"]);
  });

  it("still hides an unpaid device-only draft, signed in or out", () => {
    const local = [summary({ id: "draft" })];
    expect(
      libraryProjects({ accountProjects: [summary({ id: "a" })], localProjects: local, isPaidCookbook: nonePaid })
        .map((p) => p.id),
    ).toEqual(["a"]);
    // Signed out is the same call with no account projects.
    expect(
      libraryProjects({ accountProjects: [], localProjects: local, isPaidCookbook: nonePaid }),
    ).toEqual([]);
  });

  it("never lists recipe cards off the device shelf, paid or not", () => {
    const listed = libraryProjects({
      accountProjects: [],
      localProjects: [summary({ id: "cards", kind: "printProject" })],
      isPaidCookbook: paid("cards"),
    });
    expect(listed).toEqual([]);
  });

  it("lists a book the account already holds once, not twice", () => {
    const listed = libraryProjects({
      accountProjects: [summary({ id: "book" })],
      localProjects: [summary({ id: "book" })],
      isPaidCookbook: paid("book"),
    });
    expect(listed.map((p) => p.id)).toEqual(["book"]);
  });

  it("puts the newest first", () => {
    const listed = libraryProjects({
      accountProjects: [summary({ id: "old", updatedAt: 10 }), summary({ id: "new", updatedAt: 99 })],
      localProjects: [summary({ id: "middle", updatedAt: 50 })],
      isPaidCookbook: paid("middle"),
    });
    expect(listed.map((p) => p.id)).toEqual(["new", "middle", "old"]);
  });

  /* Every book the account holds is listed, and nothing on the way to the
     list deletes any. An automatic "duplicate" sweep used to hide and then
     delete a book made before 2026-08-15 whenever a newer book held 90% of
     its recipes, even when the newer one was a deliberate new book (the
     closeout review, B4). Its population was cleaned up long ago, so the
     sweep is gone and a cook's older book stays theirs. */
  it("lists a book even when a newer book holds the same recipes", () => {
    const recipeIds = ["r1", "r2", "r3"];
    const madeBeforeAugust = Date.UTC(2026, 6, 1);
    const listed = libraryProjects({
      accountProjects: [
        book("new-book", Date.UTC(2026, 11, 1), recipeIds),
        book("older-book", madeBeforeAugust, recipeIds),
        book("oldest-book", madeBeforeAugust - 1, recipeIds),
      ],
      localProjects: [],
      isPaidCookbook: nonePaid,
    });
    expect(listed.map((p) => p.id)).toEqual(["new-book", "older-book", "oldest-book"]);
  });
});

describe("projectListTitle", () => {
  it("shows the title a project has", () => {
    expect(projectListTitle({ title: "Nana’s Kitchen", kind: "cookbook" })).toBe("Nana’s Kitchen");
  });

  it("names an untitled project by what kind of thing it is", () => {
    expect(projectListTitle({ title: "", kind: "printProject" })).toBe("Untitled recipe cards");
    expect(projectListTitle({ title: "", kind: "cookbook" })).toBe("Untitled cookbook");
  });

  it("treats a summary with no kind as a cookbook, as the page always has", () => {
    expect(projectListTitle({ title: "" })).toBe("Untitled cookbook");
  });
});

describe("Which projects can be deleted", () => {
  // A cookbook someone paid for could be deleted from Projects like any other
  // (2026-11-30). A purchase is kept; only unpaid books and recipe cards go.
  it("never a purchased cookbook, whatever else is true of it", () => {
    const cases: Array<{ kind: "cookbook" | "printProject" | undefined; purchased: boolean; deletable: boolean }> = [
      { kind: "cookbook", purchased: true, deletable: false },
      { kind: undefined, purchased: true, deletable: false },
      { kind: "cookbook", purchased: false, deletable: true },
      { kind: undefined, purchased: false, deletable: true },
      { kind: "printProject", purchased: false, deletable: true },
    ];
    for (const { kind, purchased, deletable } of cases) {
      expect(projectDeletable({ kind }, purchased), `${kind ?? "book"} purchased=${purchased}`).toBe(deletable);
    }
  });
});

describe("cookbookPurchaseBadge", () => {
  // A Studio member saw "Not purchased" on their own books in Your projects
  // (Amelia, 2026-12-14): Studio holds every book, so nothing about it is
  // unpaid. A book bought before Studio still says it was bought.
  it("never tells a Studio member a cookbook is not purchased", () => {
    for (const purchased of [false, true]) {
      expect(cookbookPurchaseBadge({ purchased, ownsStudio: true })).not.toBe("not_purchased");
    }
    expect(cookbookPurchaseBadge({ purchased: true, ownsStudio: true })).toBe("purchased");
    expect(cookbookPurchaseBadge({ purchased: false, ownsStudio: false })).toBe("not_purchased");
  });
});
