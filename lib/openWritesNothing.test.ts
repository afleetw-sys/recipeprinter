// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import { stripUndefined } from "@/lib/firebase/stripUndefined";
import { assemblePrintProject, metaFromProject, projectContentFromMeta, type PrintLayoutSettings } from "@/lib/printProjects";
import { buildSections, normalizeProjectMeta, readMeta, syncedSections, type ProjectMeta } from "@/lib/project";
import type { PrintProject, QueueItem } from "@/types/recipe";
import { META_SESSION_KEY, QUEUE_SESSION_KEY, recoverWorkingDraft, saveWorkingDraft } from "@/lib/workingDraft";

/* Opening a book writes nothing to it.
 *
 * The page lays the opened recipes out into sections and writes the sections
 * back into the book's metadata whenever they differ from what it holds
 * (`syncSections`). The autosave took its baseline from the book as opened, so
 * a write-back here was an edit nobody made: the book was saved again,
 * unchanged, as a new revision, and every other tab holding it was told
 * "Newer version found" on its next save (2026-12-14: an empty cookbook's
 * section was stored with `showOpener: false`, and laid out again without it).
 *
 * So for every shape of book, opened every way a book opens, the sections it
 * opens with must already be what the layout would write. */

const LAYOUT: PrintLayoutSettings = {
  cardSize: "card-6x4",
  template: "bistro",
  doubleSided: false,
  showPhoto: true,
  showSourceUrl: true,
  showCutLines: true,
  showDescription: true,
};

function recipe(id: string): QueueItem {
  return {
    id,
    method: "manual",
    source: "test",
    status: "ready",
    title: id,
    addedAt: 0,
    recipe: { title: id, ingredients: [{ raw: "flour" }], instructions: [{ step: 1, text: "Bake." }] },
  } as QueueItem;
}

const BOOKS: { name: string; items: QueueItem[]; meta: ProjectMeta }[] = [
  {
    name: "a new cookbook with no recipes yet",
    items: [],
    meta: { projectId: "b1", cookbookMode: true, sections: [{ id: "s0", showOpener: false, numberAsChapter: false, itemIds: [] }] },
  },
  { name: "an empty card job", items: [], meta: { projectId: "b2", sections: [] } },
  {
    name: "recipes in one untitled section",
    items: [recipe("r1"), recipe("r2")],
    meta: { projectId: "b3", cookbookMode: true, sections: [{ id: "s0", showOpener: false, numberAsChapter: false, itemIds: ["r1", "r2"] }] },
  },
  {
    name: "titled chapters, one of them empty",
    items: [recipe("r1"), recipe("r2")],
    meta: {
      projectId: "b4",
      cookbookMode: true,
      sections: [
        { id: "s1", title: "Dinners", showOpener: true, numberAsChapter: true, intro: "Weeknights", itemIds: ["r1"] },
        { id: "s2", title: "Desserts", showOpener: true, numberAsChapter: false, itemIds: ["r2"] },
        { id: "s3", title: "Breads", showOpener: true, numberAsChapter: false, itemIds: [] },
      ],
    },
  },
  { name: "recipe cards with no sections", items: [recipe("r1"), recipe("r2")], meta: { projectId: "b5", sections: [] } },
];

/** What the account holds after the book was saved, as Firestore hands it back. */
function stored(book: (typeof BOOKS)[number]): PrintProject {
  const saved = assemblePrintProject({
    ...projectContentFromMeta(book.meta, LAYOUT),
    id: book.meta.projectId!,
    ownerUid: "user-1",
    sections: buildSections(book.items, book.meta),
  });
  return JSON.parse(JSON.stringify(stripUndefined(saved))) as PrintProject;
}

/** The book's metadata as each way of opening it reads it. */
const OPENS: { name: string; open: (project: PrintProject, items: QueueItem[]) => ProjectMeta }[] = [
  { name: "from a ?project= link", open: (project) => normalizeProjectMeta(metaFromProject(project)) },
  {
    name: "by reloading the tab",
    open: (project, items) => {
      sessionStorage.setItem(QUEUE_SESSION_KEY, JSON.stringify(items));
      sessionStorage.setItem(META_SESSION_KEY, JSON.stringify(normalizeProjectMeta(metaFromProject(project))));
      return readMeta();
    },
  },
  {
    name: "in a new tab from the device backup",
    open: (project, items) => {
      sessionStorage.setItem(QUEUE_SESSION_KEY, JSON.stringify(items));
      sessionStorage.setItem(META_SESSION_KEY, JSON.stringify(normalizeProjectMeta(metaFromProject(project))));
      saveWorkingDraft();
      sessionStorage.clear();
      recoverWorkingDraft();
      return readMeta();
    },
  },
];

describe("opening a book", () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it("writes nothing back to it, so it isn't saved again as a new revision", () => {
    for (const book of BOOKS) {
      const project = stored(book);
      const items = project.sections.flatMap((section) => section.items);
      for (const way of OPENS) {
        sessionStorage.clear();
        localStorage.clear();
        const meta = way.open(project, items);
        expect(syncedSections(meta.sections, buildSections(items, meta)), `${book.name}, opened ${way.name}`).toBeNull();
      }
    }
  });
});
