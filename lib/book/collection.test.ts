import { describe, expect, it, vi } from "vitest";
import {
  approveSubmission,
  approvedItem,
  collectionItemId,
  inboxOf,
  recipeFromSubmission,
  recipeFromSubmissionForm,
  submissionFormComplete,
  submissionFormFrom,
  submissionFromStored,
  submittedFieldsOf,
  type CollectionSubmission,
} from "@/lib/book/collection";
import type { QueueItem, Recipe } from "@/types/recipe";

const submission = (over: Partial<CollectionSubmission> = {}): CollectionSubmission => ({
  id: "s1",
  itemId: "col-s1",
  recipe: { title: "Nana's rolls", ingredients: [{ raw: "flour" }], instructions: [{ step: 1, text: "Bake" }], note: "Read off the card." },
  contributorName: "  Aunt Ruth ",
  note: "She made these every Sunday.",
  photoUrls: ["https://storage.example/waiting.jpg"],
  method: "photo",
  status: "pending",
  createdAtMs: 1,
  ...over,
});

describe("a submission as the book's recipe", () => {
  it("credits the sender as Contributor, never as the recipe's Source", () => {
    const recipe = recipeFromSubmission(submission(), { includeNote: false, photoUrls: [] });
    expect(recipe.contributedBy).toBe("Aunt Ruth");
    expect(recipe.contributor).toBeUndefined();
    expect(recipe.sourceName).toBeUndefined();
  });

  it("uses the organizer's own photo copy, never the waiting one", () => {
    const own = "https://storage.example/users/u1/collections/s1-0.jpg";
    const recipe = recipeFromSubmission(submission(), { includeNote: false, photoUrls: [own] });
    expect(recipe).toMatchObject({ image: own, imageChosen: true });
    expect(JSON.stringify(recipeFromSubmission(submission(), { includeNote: false, photoUrls: [] }))).not.toContain("waiting");
  });

  it("adds the sender's note only when the organizer ticks it", () => {
    expect(recipeFromSubmission(submission(), { includeNote: false, photoUrls: [] }).note).toBe("Read off the card.");
    expect(recipeFromSubmission(submission(), { includeNote: true, photoUrls: [] }).note).toBe(
      "Read off the card.\n\nShe made these every Sunday.",
    );
    expect(
      recipeFromSubmission(submission({ recipe: { title: "A", ingredients: [], instructions: [] } }), {
        includeNote: true,
        photoUrls: [],
      }).note,
    ).toBe("She made these every Sunday.");
  });

  it("becomes one book item under its fixed id", () => {
    const item = approvedItem(submission(), { title: "", ingredients: [], instructions: [] }, 5);
    expect(item).toMatchObject({ id: "col-s1", method: "shared", status: "ready", title: "Untitled recipe", addedAt: 5 });
    expect(collectionItemId("s1")).toBe("col-s1");
  });
});

describe("the inbox", () => {
  it("sorts every submission into waiting, declined or added, and repairs a lost approval", () => {
    const all = [
      submission({ id: "old", itemId: "col-old", createdAtMs: 1 }),
      submission({ id: "new", itemId: "col-new", createdAtMs: 9 }),
      submission({ id: "no", itemId: "col-no", status: "declined" }),
      submission({ id: "yes", itemId: "col-yes", status: "approved" }),
      // Added to the book, then its status write was lost (a closed tab).
      submission({ id: "lost", itemId: "col-lost" }),
      // Approved, then removed from the book: stays added, never comes back.
      submission({ id: "removed", itemId: "col-removed", status: "approved" }),
    ];
    const inbox = inboxOf(all, new Set(["col-yes", "col-lost", "col-other"]));
    expect(inbox.waiting.map((s) => s.id)).toEqual(["new", "old"]);
    expect(inbox.declined.map((s) => s.id)).toEqual(["no"]);
    expect(inbox.added.map((s) => s.id).sort()).toEqual(["lost", "removed", "yes"]);
    expect(inbox.toMarkApproved).toEqual(["lost"]);
  });
});

describe("reading stored submissions", () => {
  it("reads what the callable wrote and refuses one with no recipe", () => {
    const read = submissionFromStored("s9", {
      recipe: { title: "Soup" },
      contributorName: "Ruth",
      photoUrls: ["u", 3],
      method: "url",
      status: "approved",
      createdAt: { toMillis: () => 42 },
    });
    expect(read).toEqual({
      id: "s9",
      itemId: "col-s9",
      recipe: { title: "Soup", ingredients: [], instructions: [] },
      contributorName: "Ruth",
      photoUrls: ["u"],
      method: "url",
      status: "approved",
      createdAtMs: 42,
    });
    expect(submissionFromStored("s0", { contributorName: "x" })).toBeNull();
    expect(submissionFromStored("s0", { recipe: "nope" })).toBeNull();
  });
});

describe("the contributor's form", () => {
  const read: Recipe = {
    title: "Rolls",
    description: "Soft.",
    ingredients: [
      { raw: "2 cups flour", section: "Dough" },
      { raw: "butter", section: "Glaze" },
    ],
    instructions: [{ step: 1, text: "Mix", section: "Dough" }],
    servings: 12,
    cookTime: "15 min",
    ovenTemp: "350°F",
    sourceUrl: "https://example.com/rolls",
    image: "https://example.com/site-photo.jpg",
    tags: ["bread"],
  };

  it("sends a read recipe's own fields, never its website photo or extras", () => {
    const fields = submittedFieldsOf(read);
    expect(fields).toEqual({
      title: "Rolls",
      description: "Soft.",
      ingredients: read.ingredients,
      instructions: read.instructions,
      servings: "12",
      cookTime: "15 min",
      ovenTemp: "350°F",
      sourceUrl: "https://example.com/rolls",
    });
  });

  it("keeps everything as read when the contributor changes nothing, chapters included", () => {
    const fields = submittedFieldsOf(read);
    expect(recipeFromSubmissionForm(submissionFormFrom(fields), fields)).toEqual(fields);
  });

  it("takes their lines as typed for a list they changed, and keeps the rest", () => {
    const fields = submittedFieldsOf(read);
    const form = { ...submissionFormFrom(fields), ingredients: "3 cups flour\nbutter", time: "1 hr" };
    const sent = recipeFromSubmissionForm(form, fields);
    expect(sent.ingredients).toEqual([{ raw: "3 cups flour" }, { raw: "butter" }]);
    expect(sent.instructions).toEqual(read.instructions);
    expect(sent).toMatchObject({ totalTime: "1 hr", ovenTemp: "350°F", description: "Soft." });
    expect(sent.cookTime).toBeUndefined();
  });

  it("builds a typed recipe from the form alone", () => {
    const sent = recipeFromSubmissionForm({ title: " Soup ", ingredients: "water\n\nsalt", steps: "Boil", servings: "", time: "" });
    expect(sent).toEqual({
      title: "Soup",
      ingredients: [{ raw: "water" }, { raw: "salt" }],
      instructions: [{ step: 1, text: "Boil" }],
    });
  });

  it("is complete with a title and either half", () => {
    const empty = { title: "", ingredients: "", steps: "", servings: "", time: "" };
    expect(submissionFormComplete({ ...empty, title: "A", ingredients: "x" })).toBe(true);
    expect(submissionFormComplete({ ...empty, title: "A", steps: "x" })).toBe(true);
    expect(submissionFormComplete({ ...empty, title: "A" })).toBe(false);
    expect(submissionFormComplete({ ...empty, ingredients: "x" })).toBe(false);
  });
});

describe("approving", () => {
  function book(opts: { adopt?: () => Promise<string[] | null>; add?: (items: QueueItem[]) => Promise<number> } = {}) {
    const items: QueueItem[] = [];
    const marked: string[] = [];
    const deps = {
      adoptPhotos: vi.fn(opts.adopt ?? (async () => ["https://storage.example/users/u1/collections/s1-0.jpg"])),
      addToBook: vi.fn(
        opts.add ??
          (async (next: QueueItem[]) => {
            const fresh = next.filter((item) => !items.some((have) => have.id === item.id));
            items.push(...fresh);
            return fresh.length;
          }),
      ),
      bookHas: (id: string) => items.some((item) => item.id === id),
      markApproved: vi.fn(async (id: string) => void marked.push(id)),
      now: () => 7,
    };
    return { items, marked, deps };
  }

  it("adds the recipe once with the organizer's photo, however often it is pressed", async () => {
    const { items, marked, deps } = book();
    const [first, second] = await Promise.all([
      approveSubmission(submission(), { includeNote: false }, deps),
      approveSubmission(submission(), { includeNote: false }, deps),
    ]);
    expect([first, second].sort()).toEqual(["added", "already"]);
    expect(await approveSubmission(submission(), { includeNote: false }, deps)).toBe("already");
    expect(items).toHaveLength(1);
    expect(items[0]!.recipe!.image).toBe("https://storage.example/users/u1/collections/s1-0.jpg");
    expect(new Set(marked)).toEqual(new Set(["s1"]));
  });

  it("puts nothing in the book when the photos can't be copied, and tries again cleanly", async () => {
    let refuse = true;
    const { items, deps } = book({ adopt: async () => (refuse ? null : ["https://storage.example/own.jpg"]) });
    expect(await approveSubmission(submission(), { includeNote: false }, deps)).toBe("failed");
    expect(items).toHaveLength(0);
    expect(deps.markApproved).not.toHaveBeenCalled();
    refuse = false;
    expect(await approveSubmission(submission(), { includeNote: false }, deps)).toBe("added");
  });

  it("asks nothing of storage for a typed recipe, and keeps it added when the status write fails", async () => {
    const { items, deps } = book();
    deps.markApproved.mockRejectedValueOnce(new Error("offline"));
    expect(await approveSubmission(submission({ photoUrls: [] }), { includeNote: true }, deps)).toBe("added");
    expect(deps.adoptPhotos).not.toHaveBeenCalled();
    expect(items[0]!.recipe!.image).toBeUndefined();
  });

  it("says so when the book refuses it", async () => {
    const { deps } = book({ add: async () => 0 });
    expect(await approveSubmission(submission(), { includeNote: false }, deps)).toBe("failed");
    expect(deps.markApproved).not.toHaveBeenCalled();
  });
});
