import { beforeEach, describe, expect, it, vi } from "vitest";
import type { QueueItem, Recipe } from "@/types/recipe";
import { acceptOffer, applyRemoteFields, declineOffer, recipeToShare, undoneOffer } from "@/lib/linkedRecipes";
import type { LinkedRecipeRecord, ReconcileResult } from "@/lib/linkedRecipeStore";

/* Changes offered between projects, end to end through the record store. Firestore is an
   in-memory map and a transaction is a function call: what matters here is
   which recipe each copy ends up with, which documents get written, and that
   nothing is lost or duplicated, not what Firestore does with a write. */

const store = vi.hoisted(() => new Map<string, Record<string, unknown>>());
const writes = vi.hoisted(() => [] as string[]);

vi.mock("@/lib/firebase/db", () => ({ getDb: () => ({}) }));
vi.mock("firebase/firestore", () => {
  const snapOf = (path: string) => ({
    id: path.split("/").pop(),
    exists: () => store.has(path),
    data: () => (store.has(path) ? structuredClone(store.get(path)) : undefined),
  });
  return {
    doc: (_db: unknown, ...segments: string[]) => segments.join("/"),
    collection: (_db: unknown, ...segments: string[]) => segments.join("/"),
    where: (field: string, _op: string, value: unknown) => ({ field, value }),
    query: (path: string, filter: { field: string; value: unknown }) => ({ path, filter }),
    getDocFromServer: async (path: string) => snapOf(path),
    getDocsFromServer: async (target: string | { path: string; filter: { field: string; value: string } }) => {
      const path = typeof target === "string" ? target : target.path;
      const docs = Array.from(store.keys())
        .filter((key) => key.startsWith(`${path}/`) && !key.slice(path.length + 1).includes("/"))
        .filter((key) =>
          typeof target === "string"
            ? true
            : ((store.get(key)![target.filter.field] as string[]) ?? []).includes(target.filter.value),
        )
        .map(snapOf);
      return { docs };
    },
    runTransaction: async (_db: unknown, body: (transaction: unknown) => Promise<unknown>) =>
      body({
        get: async (path: string) => snapOf(path),
        set: (path: string, data: Record<string, unknown>) => {
          writes.push(path);
          store.set(path, structuredClone(data));
        },
        delete: (path: string) => {
          writes.push(path);
          store.delete(path);
        },
      }),
  };
});

import { leaveLinkedRecipes, linkedRecipeId, reconcileLinkedRecipes, shareRecipe } from "@/lib/linkedRecipeStore";

const UID = "cook";
const ROOT = `products/recipePrinter/users/${UID}/linkedRecipes`;

const pie: Recipe = {
  title: "Grandma's pie",
  ingredients: [{ name: "flour" } as Recipe["ingredients"][number]],
  instructions: [{ text: "Bake." } as Recipe["instructions"][number]],
  image: "https://site.example/pie.jpg",
};

function item(id: string, recipe: Recipe, link?: QueueItem["link"]): QueueItem {
  return { id, method: "url", source: "site.example", status: "ready", title: recipe.title, recipe, link, addedAt: 1 };
}

/** What a project does with a check's answer before the cook says anything:
    the same rule /print applies. */
function settle(items: QueueItem[], { updates }: ReconcileResult): QueueItem[] {
  return items.map((current) => {
    const update = updates.find((candidate) => candidate.itemId === current.id);
    if (!update || !current.recipe) return current;
    const next: QueueItem = { ...current, recipe: applyRemoteFields(current.recipe, update.settled) };
    if (update.link) next.link = update.link;
    else delete next.link;
    return next;
  });
}

/** One project, checking its records and answering what it's offered. */
function project(id: string | null, ...start: QueueItem[]) {
  let items = start;
  const self = {
    get recipe() {
      return items[0]!.recipe!;
    },
    get items() {
      return items;
    },
    edit(changes: Partial<Recipe>) {
      items = [{ ...items[0]!, recipe: { ...items[0]!.recipe!, ...changes } }, ...items.slice(1)];
    },
    async check() {
      const result = await reconcileLinkedRecipes(UID, id, items);
      items = settle(items, result);
      return result.offers;
    },
    async answer(take: boolean) {
      const offers = await self.check();
      const accepted = [];
      for (const { itemId, fields } of offers) {
        const current = items.find((candidate) => candidate.id === itemId)!;
        const taken = acceptOffer(current.recipe!, current.link!, fields);
        accepted.push(taken.accepted);
        const next = take
          ? { ...current, recipe: taken.recipe, link: taken.link }
          : { ...current, link: declineOffer(current.recipe!, current.link!, fields) };
        items = items.map((candidate) => (candidate.id === itemId ? next : candidate));
      }
      return accepted;
    },
    relink(link: QueueItem["link"]) {
      items = [{ ...items[0]!, link }, ...items.slice(1)];
    },
  };
  return self;
}

function record(id: string): LinkedRecipeRecord {
  return store.get(`${ROOT}/${id}`) as unknown as LinkedRecipeRecord;
}

/** A saved book with the pie in it, printed as a card: the card job's copy. */
async function printFromBook(bookId = "book", itemId = "b1", recipe: Recipe = pie) {
  const shared = await shareRecipe(UID, {
    projectId: bookId,
    member: true,
    itemId,
    recipe,
    shared: recipe,
  });
  return item("c1", shared.recipe, shared.link);
}

beforeEach(() => {
  store.clear();
  writes.length = 0;
});

describe("sharing a recipe", () => {
  it("makes one record per recipe, however many times it is shared", async () => {
    const first = await printFromBook();
    const second = await printFromBook();
    expect(first.link!.id).toBe(second.link!.id);
    expect(Array.from(store.keys())).toEqual([`${ROOT}/${linkedRecipeId("book", "b1")}`]);
    // A copy taken from a copy joins the same record rather than starting one.
    const fromCopy = await shareRecipe(UID, {
      projectId: "cards",
      member: false,
      itemId: first.id,
      recipe: first.recipe!,
      shared: first.recipe!,
      link: first.link,
    });
    expect(fromCopy.link.id).toBe(first.link!.id);
    expect(store.size).toBe(1);
  });
});

describe("a change is offered, never made", () => {
  it.each([
    ["the cards", "the book"],
    ["the book", "the cards"],
  ])("an edit in %s waits for a yes in %s", async (editedIn) => {
    const cards = project("cards", await printFromBook());
    const other = item("b2", { ...pie, title: "Bread" });
    const book = project("book", item("b1", pie), other);
    await cards.check();
    await book.check();
    const [from, to] = editedIn === "the cards" ? [cards, book] : [book, cards];

    from.edit({ servings: 6 });
    expect(await from.check()).toEqual([]);
    const before = to.recipe;
    const offers = await to.check();
    expect(offers).toMatchObject([{ fields: { servings: 6 }, from: editedIn === "the cards" ? "cards" : "book" }]);
    // However many times it is asked, nothing changes until the cook answers.
    expect(await to.check()).toEqual(offers);
    expect(to.recipe).toEqual(before);

    await to.answer(true);
    expect(to.recipe.servings).toBe(6);
    // Taken: neither side has anything left to say.
    expect(await to.check()).toEqual([]);
    expect(await from.check()).toEqual([]);
    expect(book.items[1]).toBe(other);
    expect(writes.every((path) => path.startsWith(ROOT))).toBe(true);
  });

  it("an unsaved card job's edit is offered too, and saving no project along the way", async () => {
    const card = await printFromBook();
    const cards = project(null, card);
    cards.edit({ title: "Pie" });
    await cards.check();
    expect(record(card.link!.id).projectIds).toEqual(["book"]);
    expect(await project("book", item("b1", pie)).check()).toMatchObject([{ fields: { title: "Pie" }, from: null }]);
  });

  it("turned down, it isn't asked again or sent back; a later change is", async () => {
    const cards = project("cards", await printFromBook());
    const book = project("book", item("b1", pie));
    await cards.check();
    await book.check();
    book.edit({ servings: 6 });
    await book.check();
    await cards.answer(false);
    expect(cards.recipe.servings).toBeUndefined();
    expect(await cards.check()).toEqual([]);

    // Other edits on either side say nothing about the one turned down.
    cards.edit({ title: "Pie" });
    expect(await cards.check()).toEqual([]);
    expect((await book.check()).map((offer) => offer.fields)).toEqual([{ title: "Pie" }]);
    expect(book.recipe.servings).toBe(6);

    book.edit({ servings: 12 });
    await book.check();
    expect((await cards.check()).map((offer) => offer.fields)).toEqual([{ servings: 12 }]);
  });

  it("the same field edited in both keeps each its own, and offers the later to the other", async () => {
    const cards = project("cards", await printFromBook());
    const book = project("book", item("b1", pie));
    await cards.check();
    await book.check();
    cards.edit({ title: "From the cards" });
    await cards.check();
    book.edit({ title: "From the book" });
    expect(await book.check()).toEqual([]);
    expect(book.recipe.title).toBe("From the book");
    expect(await cards.check()).toMatchObject([{ fields: { title: "From the book" } }]);
    expect(cards.recipe.title).toBe("From the cards");
  });

  it("undoing a change that was taken turns it down, rather than sending the old one back", async () => {
    const cards = project("cards", await printFromBook());
    const book = project("book", item("b1", pie));
    await cards.check();
    await book.check();
    book.edit({ title: "Pie" });
    await book.check();
    const [accepted] = await cards.answer(true);

    // Undo puts the recipe back and leaves the link alone (lib/editHistory).
    cards.edit({ title: pie.title });
    cards.relink(undoneOffer(cards.recipe, cards.items[0]!.link!, accepted!)!);
    expect(await cards.check()).toEqual([]);
    expect(await book.check()).toEqual([]);

    // Redo takes it again.
    cards.edit({ title: "Pie" });
    expect(await cards.check()).toEqual([]);
    expect(await book.check()).toEqual([]);
    expect(cards.recipe.title).toBe("Pie");
  });

  it("an edit made while the question was up is kept when the rest is taken", async () => {
    const card = await printFromBook();
    const taken = acceptOffer({ ...card.recipe!, title: "Mine" }, card.link!, { title: "Theirs", servings: 6 });
    expect(taken.recipe).toMatchObject({ title: "Mine", servings: 6 });
  });

  it("new cards show what the book shows, with what it turned down still turned down", async () => {
    const cards = project("cards", await printFromBook());
    const book = project("book", item("b1", pie));
    await cards.check();
    await book.check();
    cards.edit({ servings: 6 });
    await cards.check();
    await book.answer(false);

    const source = book.items[0]!;
    const again = await shareRecipe(UID, { projectId: "book", member: true, itemId: "b1", recipe: source.recipe!, shared: source.recipe!, link: source.link });
    expect(again.recipe.servings).toBeUndefined();
    expect(await project("more-cards", item("m1", again.recipe, again.link)).check()).toEqual([]);
  });

  it("a record written by the release before this one is still read, and offered from", async () => {
    const card = await printFromBook();
    const path = `${ROOT}/${card.link!.id}`;
    const { shared: _shared, ...origin } = record(card.link!.id).origin;
    store.set(path, { ...record(card.link!.id), origin, rev: 2, recipe: { ...pie, title: "Pie" } } as never);
    expect(await project("cards", card).check()).toMatchObject([{ fields: { title: "Pie" } }]);
  });
});

describe("removing a recipe", () => {
  it("from one project leaves every other copy alone", async () => {
    const card = await printFromBook();
    // A second cookbook uses the same recipe.
    const second = item("x1", card.recipe!, card.link);
    await reconcileLinkedRecipes(UID, "second", [second]);
    expect(record(card.link!.id).projectIds.sort()).toEqual(["book", "second"]);

    // The first book drops it.
    await reconcileLinkedRecipes(UID, "book", [item("b9", { ...pie, title: "Something else" })]);
    expect(record(card.link!.id).projectIds).toEqual(["second"]);
    // The second book and the card job still hold it, still linked, unchanged.
    const stillThere = await reconcileLinkedRecipes(UID, "second", [second]);
    expect(stillThere.updates.filter((update) => update.link === null)).toEqual([]);
    const cardResult = await reconcileLinkedRecipes(UID, null, [card]);
    expect(cardResult.updates.filter((update) => update.link === null)).toEqual([]);
  });

  it("from the last project deletes the record; a card job holding it keeps its recipe", async () => {
    const card = await printFromBook();
    await reconcileLinkedRecipes(UID, "book", []);
    expect(store.size).toBe(0);
    const result = await reconcileLinkedRecipes(UID, null, [card]);
    expect(result.updates).toEqual([{ itemId: "c1", settled: {}, link: null }]);
    expect(settle([card], result)[0]!.recipe).toEqual(card.recipe);
  });

  it("deleting a project is the same as removing all of its recipes", async () => {
    const card = await printFromBook();
    await reconcileLinkedRecipes(UID, "second", [item("x1", card.recipe!, card.link)]);
    await leaveLinkedRecipes(UID, "book");
    expect(record(card.link!.id).projectIds).toEqual(["second"]);
  });
});

describe("photos", () => {
  it("a photo chosen in a book of the cook's own photos goes with the cards, and isn't news to the book", async () => {
    const shared = recipeToShare(pie, { photoUrl: "https://storage.example/mine.jpg" }, true);
    const copy = await shareRecipe(UID, { projectId: "book", member: true, itemId: "b1", recipe: pie, shared });
    expect(copy.recipe).toMatchObject({ image: "https://storage.example/mine.jpg", imageChosen: true });

    const book = project("book", item("b1", pie));
    expect(await book.check()).toEqual([]);
    expect(book.recipe).toMatchObject({ image: "https://storage.example/mine.jpg", imageChosen: true });
  });

  it("a new photo picked on a card is offered to the book", async () => {
    const cards = project("cards", await printFromBook());
    const picked = { image: "https://storage.example/new.jpg", imageChosen: true };
    cards.edit(picked);
    await cards.check();
    const book = project("book", item("b1", pie));
    expect(await book.check()).toMatchObject([{ fields: picked }]);
    expect(book.recipe.image).toBe(pie.image);
  });

  it("a photo still uploading isn't offered, and cards made before it finished get the lasting one", async () => {
    const uploading = { ...pie, image: "blob:mine", imageChosen: true };
    const cards = project("cards", await printFromBook("book", "b1", uploading));
    const book = project("book", item("b1", uploading));
    await cards.check();
    await book.check();
    book.edit({ image: "blob:another" });
    await book.check();
    expect(await cards.check()).toEqual([]);
    book.edit({ image: "https://storage.example/mine.jpg" });
    await book.check();
    expect(await cards.check()).toEqual([]);
    expect(cards.recipe.image).toBe("https://storage.example/mine.jpg");
  });
});
