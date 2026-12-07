import { describe, expect, it } from "vitest";
import { renderContext, renderSettingsFromSaved, type RenderSettings } from "@/lib/render/context";
import { projectContentFromMeta, type PrintLayoutSettings } from "@/lib/printProjects";
import type { PhotoStyle, ProjectMeta } from "@/lib/project";
import type { QueueItem, RecipePrintTemplate } from "@/types/recipe";

/* A-4: the print page draws a book from live state, /export (cookbook PDFs,
 * the cover wrap, card downloads) from the saved project. Both ask
 * renderContext, and this pins that a book saved from the page is drawn on
 * paper exactly as the screen drew it, for every combination that changes
 * what's drawn. On 2026-12-01 the page stopped turning photos on for a book
 * of the cook's own photos with none added and /export didn't: that's one of
 * the combinations below. */

const recipe = (id: string, extra: Record<string, unknown> = {}): QueueItem =>
  ({ id, method: "url", source: "example.com", status: "ready", title: id, addedAt: 0, recipe: { title: id, ingredients: [{ raw: "1 egg" }], instructions: [], ...extra } }) as QueueItem;

const CONTENTS: { name: string; items: QueueItem[] }[] = [
  { name: "no photos or links", items: [recipe("a"), recipe("b")] },
  { name: "website photos and links", items: [recipe("a", { image: "https://example.com/a.jpg", sourceUrl: "https://example.com/a" }), recipe("b")] },
];

function liveSettings(meta: ProjectMeta, layout: PrintLayoutSettings): RenderSettings {
  return {
    cardSize: layout.cardSize,
    template: layout.template,
    cookbookMode: Boolean(meta.cookbookMode),
    doubleSided: layout.doubleSided,
    showPhoto: layout.showPhoto,
    showSourceUrl: layout.showSourceUrl,
    showDescription: layout.showDescription ?? true,
    themeLooks: layout.themeLooks ?? {},
    photoStyle: meta.photoStyle,
    photoAbove: meta.photoAbove,
    ownPhotosOnly: meta.ownPhotosOnly,
    websitePhotos: meta.websitePhotos,
    fieldSwitches: meta.fieldSwitches,
    pageLooks: meta.pageLooks,
    quietTheme: meta.quietTheme,
    tableOfContents: meta.tableOfContents,
  };
}

describe("one render context for the screen and the paper", () => {
  it("draws a saved book on paper exactly as the page drew it", () => {
    const differences: string[] = [];
    for (const { name, items } of CONTENTS) {
      for (const cookbookMode of [false, true]) {
        for (const photoStyle of ["card", "full", "none"] as PhotoStyle[]) {
          for (const ownPhotosOnly of [false, true]) {
            for (const showPhoto of [false, true]) {
              for (const template of ["document", "poster"] as RecipePrintTemplate[]) {
                const themeLooks = { [template]: { fontScale: 1.2, photoScale: 1.1, background: true } };
                const layout: PrintLayoutSettings = {
                  cardSize: "letter",
                  template,
                  doubleSided: true,
                  showPhoto,
                  showSourceUrl: true,
                  showDescription: false,
                  showCutLines: false,
                  fontScale: 1.2,
                  photoScale: 1.1,
                  themeLooks,
                };
                const meta: ProjectMeta = {
                  sections: [],
                  cookbookMode,
                  photoStyle,
                  ownPhotosOnly,
                  photoAbove: true,
                  quietTheme: true,
                  tableOfContents: true,
                  fieldSwitches: { note: false },
                  pageLooks: { "recipe:a": { elements: { title: { textSize: 1.5 } } } },
                };
                const screen = renderContext(liveSettings(meta, layout), items);
                const paper = renderContext(renderSettingsFromSaved(projectContentFromMeta(meta, layout).settings), items);
                if (JSON.stringify(screen) !== JSON.stringify(paper)) {
                  differences.push(`${name}, book ${cookbookMode}, ${photoStyle}, own ${ownPhotosOnly}, photo ${showPhoto}, ${template}`);
                }
              }
            }
          }
        }
      }
    }
    expect(differences).toEqual([]);
  });

  it("a book of the cook's own photos with none added draws no photo space, on screen or paper", () => {
    const meta: ProjectMeta = { sections: [], cookbookMode: true, photoStyle: "card", ownPhotosOnly: true };
    const layout: PrintLayoutSettings = { cardSize: "letter", template: "document", doubleSided: true, showPhoto: true, showSourceUrl: true, showCutLines: false };
    const items = CONTENTS[1].items;
    expect(renderContext(liveSettings(meta, layout), items).photosOn).toBe(false);
    expect(renderContext(renderSettingsFromSaved(projectContentFromMeta(meta, layout).settings), items).photosOn).toBe(false);
  });
});
