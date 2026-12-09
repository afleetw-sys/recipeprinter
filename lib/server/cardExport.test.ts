import { describe, expect, it } from "vitest";
import { planCardExport } from "./cardExport";
import { PREMIUM_TEMPLATE_ENTITLEMENTS } from "@/lib/premiumTemplates";
import { RECIPEPRINTER_PRO_ENTITLEMENT_ID } from "@/lib/proProduct";
import { cardDownloadProject } from "@/lib/cardExport";
import type { ProjectMeta } from "@/lib/project";
import type { PrintLayoutSettings } from "@/lib/printProjects";
import type { QueueItem, Section } from "@/types/recipe";

// A download is a print the browser can't stop, so the server has to refuse
// what the print page refuses: a premium theme, the 4×6 size and more than one
// recipe all need Pro, and only Pro drops the branding. Whatever the request
// says, the caller's own entitlements decide.

// A theme once sold on its own, so a legacy purchase of it can be tested too.
const [premium, premiumEntitlement] = Object.entries(PREMIUM_TEMPLATE_ENTITLEMENTS)[0];
const recipe = (id: string) => ({ id, recipe: { title: id, ingredients: [], instructions: [] } });
const request = (settings: Record<string, unknown>, count = 1) => ({
  output: "pdf",
  // A request that claims to hide the branding is ignored.
  brandHidden: true,
  project: { settings, sections: [{ id: "s", items: Array.from({ length: count }, (_, i) => recipe(`r${i}`)) }] },
});
const locks = (body: unknown, entitlements: string[]) => {
  const plan = planCardExport(body, entitlements);
  return plan.ok ? [] : plan.kind === "locked" ? plan.reasons : ["invalid"];
};

describe("planCardExport", () => {
  it("refuses each Pro lock to a free account, lifts them all for Pro, and only Pro drops the branding", () => {
    const free: string[] = [];
    const pro = [RECIPEPRINTER_PRO_ENTITLEMENT_ID];

    expect(locks(request({ template: premium }), free)).toEqual(["theme"]);
    expect(locks(request({ cardSize: "card-6x4" }), free)).toEqual(["card_size"]);
    expect(locks(request({}, 2), free)).toEqual(["multi_recipe"]);
    expect(locks(request({ fontScale: 1.2 }), free)).toEqual(["font_size"]);
    // Normal, or anything that isn't a step, is no lock: it prints at Normal.
    expect(locks(request({ fontScale: 1 }), free)).toEqual([]);
    expect(locks(request({ fontScale: 7 }), free)).toEqual([]);
    expect(locks(request({ template: premium, cardSize: "card-6x4", fontScale: 0.85 }, 3), pro)).toEqual([]);
    const sized = planCardExport(request({ fontScale: 1.1 }), pro);
    expect(sized.ok && sized.payload.project.settings.fontScale).toBe(1.1);

    // A legacy theme purchase unlocks that theme and nothing else.
    const themeOwner = [premiumEntitlement];
    expect(locks(request({ template: premium }), themeOwner)).toEqual([]);
    expect(locks(request({ template: premium, cardSize: "card-6x4" }), themeOwner)).toEqual(["card_size"]);

    const freePlan = planCardExport(request({}), free);
    const proPlan = planCardExport(request({}), pro);
    expect(freePlan.ok && freePlan.payload.brandHidden).toBe(false);
    expect(proPlan.ok && proPlan.payload.brandHidden).toBe(true);
  });

  // The Pro check reads the theme's look; the download must print the same
  // sizes. A request whose top-level size disagrees with its look passed the
  // check at Normal and printed at its own size (found during A-4).
  it("prints a free card at the sizes its Pro check saw, whatever else the request says", () => {
    const looks = { document: { fontScale: 1, photoScale: 1 } };
    for (const [fontScale, photoScale] of [
      [1.2, 1],
      [1, 1.1],
      [0.85, 0.9],
    ]) {
      const plan = planCardExport(request({ themeLooks: looks, fontScale, photoScale }), []);
      expect(plan.ok, `${fontScale}/${photoScale}`).toBe(true);
      const settings = plan.ok ? plan.payload.project.settings : null;
      expect([settings?.fontScale, settings?.photoScale], `${fontScale}/${photoScale}`).toEqual([1, 1]);
    }
  });

  // A website that blocks the renderer costs a card its photo, not the
  // download. Only this route asks for that; a cookbook export never does.
  it("lets a card download leave off photos the renderer cannot load", () => {
    const plan = planCardExport(request({}), []);
    expect(plan.ok && plan.payload.skipUnavailablePhotos).toBe(true);
  });

  // A download is the deck the cook sees. It used to send only the theme and
  // size settings, and the route kept only those, so a card's own text sizes,
  // its photo crop and the book's photo position printed and didn't download.
  // Every setting the export page reads for a card has to reach it, and a
  // card's own text size is Pro there exactly as it is on the print page.
  it("downloads every card setting the print page draws, and locks a card's own text size like a print", () => {
    const layout: PrintLayoutSettings = {
      cardSize: "letter",
      template: "document",
      doubleSided: true,
      showPhoto: true,
      showSourceUrl: false,
      showCutLines: false,
    };
    const items = [recipe("r0"), recipe("r1")] as unknown as QueueItem[];
    const sections: Section[] = [{ id: "s", title: "", items }];
    const drawn: Partial<ProjectMeta> = {
      pageLooks: {
        "recipe:r0": { elements: { title: { textSize: 1.25 }, photo: { focusX: 20, focusY: 80, zoom: 1.5 } } },
      },
      photoAbove: true,
      fieldSwitches: { description: false, oven: true },
    };
    const pro = [RECIPEPRINTER_PRO_ENTITLEMENT_ID];
    const download = (meta: Partial<ProjectMeta>, entitlements: string[]) =>
      planCardExport(
        { output: "pdf", project: cardDownloadProject({ sections, meta: { sections: [], ...meta } as ProjectMeta, layout }) },
        entitlements,
      );

    const plan = download(drawn, pro);
    expect(plan.ok).toBe(true);
    const settings = plan.ok ? (plan.payload.project.settings as unknown as Record<string, unknown>) : {};
    for (const [key, value] of Object.entries(drawn)) expect([key, settings[key]]).toEqual([key, value]);

    // A text size on a card, or on every recipe's part, is Pro on a download.
    // A crop is not, and neither is a size left behind by a deleted recipe.
    const sized = (address: string) => ({ pageLooks: { [address]: { elements: { steps: { textSize: 1.1 } } } } });
    const single = (meta: Partial<ProjectMeta>) =>
      locks({ output: "pdf", project: { ...cardDownloadProject({ sections, meta: { sections: [], ...meta } as ProjectMeta, layout }), sections: [{ id: "s", items: [items[0]] }] } }, []);
    expect(single(sized("recipe:r0"))).toEqual(["font_size"]);
    expect(single(sized("recipes"))).toEqual(["font_size"]);
    expect(single(sized("recipe:gone"))).toEqual([]);
    expect(single({ pageLooks: { "recipe:r0": { elements: { photo: { focusX: 10, focusY: 10 } } } } })).toEqual([]);
  });
});
