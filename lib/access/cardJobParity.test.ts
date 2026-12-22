import type { CustomerInfo } from "@revenuecat/purchases-js";
import { describe, expect, it } from "vitest";
import { cardLooksCustomized } from "@/lib/access/cardJob";
import { recipePageAddress } from "@/lib/pageLookRules";
import { RECIPEPRINTER_PRO_ENTITLEMENT_ID } from "@/lib/proProduct";
import { activeProLockReasons, computeProLocks } from "@/lib/recipePrinterPurchases";
import { planCardExport } from "@/lib/server/cardExport";
import { lookFor, normalizeThemeLooks } from "@/lib/themeLooks";
import type { PrintCardSize, RecipePrintTemplate } from "@/types/recipe";

/* The browser decides a card job needs Pro (computeProLocks, then the
 * upgrade dialog); /api/card-export decides it again on the server
 * (planCardExport), where the browser can't change the answer. They are two
 * implementations of one rule. When they disagree a cook is told "go ahead"
 * and then refused (`card_download_failed` with `needs_pro`), or refused by
 * the page for a job the server would make. This pins them together for every
 * combination of what a customer owns and what a card job uses (roadmap P-1,
 * docs/print-architecture.md step 1). */

type Owns = { name: string; browser: CustomerInfo | null; server: string[] };

function customer(active: Record<string, Date | null>): CustomerInfo {
  const entitlements = Object.fromEntries(
    Object.entries(active).map(([id, expirationDate]) => [id, { identifier: id, isActive: true, expirationDate }]),
  );
  return { entitlements: { active: entitlements, all: entitlements } } as unknown as CustomerInfo;
}

const PAST = new Date(Date.now() - 86_400_000);
const FUTURE = new Date(Date.now() + 30 * 86_400_000);

const OWNERSHIP: Owns[] = [
  { name: "nothing (signed out or free)", browser: null, server: [] },
  { name: "the Heirloom theme alone", browser: customer({ template_heirloom: null }), server: ["template_heirloom"] },
  { name: "Pro", browser: customer({ [RECIPEPRINTER_PRO_ENTITLEMENT_ID]: FUTURE }), server: [RECIPEPRINTER_PRO_ENTITLEMENT_ID] },
  // The server's mirror drops an ended entitlement (lib/server/printPass.ts);
  // the browser checks the end date itself (hasProEntitlement).
  { name: "Pro that has ended", browser: customer({ [RECIPEPRINTER_PRO_ENTITLEMENT_ID]: PAST }), server: [] },
  {
    name: "Pro and the Heirloom theme",
    browser: customer({ [RECIPEPRINTER_PRO_ENTITLEMENT_ID]: FUTURE, template_heirloom: null }),
    server: [RECIPEPRINTER_PRO_ENTITLEMENT_ID, "template_heirloom"],
  },
];

const TEMPLATES: RecipePrintTemplate[] = ["document", "heirloom", "poster", "supper"];
const ACCENT: Partial<Record<RecipePrintTemplate, string>> = { document: "navy", heirloom: "oxblood" };

type Customization = { name: string; look?: Record<string, unknown>; pageLooks?: Record<string, unknown>; placements?: Record<string, unknown>; only?: RecipePrintTemplate };
const CUSTOMIZATIONS: Customization[] = [
  { name: "nothing" },
  { name: "text size", look: { fontScale: 1.1 } },
  { name: "photo size", look: { photoScale: 1.1 } },
  { name: "accent", look: { accent: "ACCENT" } },
  { name: "poster band colour", look: { posterColor: 1 }, only: "poster" },
  { name: "supper utensil", look: { utensil: "fork" }, only: "supper" },
  { name: "stacked layout", look: { stacked: true } },
  // One recipe's own layout (2026-12-21): Pro off Auto, as the book's is.
  { name: "one recipe stacked", placements: { r1: { layout: "stacked" } } },
  { name: "one recipe on Auto", placements: { r1: { layout: "auto" } } },
  { name: "a deleted recipe's layout", placements: { gone: { layout: "side" } } },
  { name: "title font", look: { titleFont: "playfair" } },
  { name: "text font", look: { textFont: "manrope" } },
  { name: "one card's title size", pageLooks: { [recipePageAddress("r1")]: { elements: { title: { textSize: 1.2 } } } } },
  { name: "every recipe's step size", pageLooks: { recipes: { elements: { steps: { textSize: 0.9 } } } } },
  { name: "a deleted recipe's size", pageLooks: { [recipePageAddress("gone")]: { elements: { title: { textSize: 1.2 } } } } },
  { name: "a photo crop only", pageLooks: { [recipePageAddress("r1")]: { elements: { photo: { focusX: 20, focusY: 40 } } } } },
];

function item(id: string) {
  return { id, method: "url", status: "ready", recipe: { title: id, ingredients: [{ raw: "1 egg" }], instructions: [{ step: 1, text: "Cook." }] } };
}

function browserReasons(owns: Owns, settings: Record<string, unknown>, template: RecipePrintTemplate, cardSize: PrintCardSize, ids: string[], placements?: Record<string, unknown>) {
  // What app/print/page.tsx does: its theme looks and page looks, through
  // cardLooksCustomized, into computeProLocks.
  const locks = computeProLocks({
    customerInfo: owns.browser,
    cookbookMode: false,
    template,
    cardSize,
    recipeCount: ids.length,
    customized: cardLooksCustomized({
      look: lookFor(normalizeThemeLooks(settings.themeLooks, {}), template),
      pageLooks: settings.pageLooks as never,
      recipeIds: ids,
      itemPlacements: placements as never,
    }),
  });
  return activeProLockReasons(locks, "print_button");
}

function serverReasons(owns: Owns, settings: Record<string, unknown>, ids: string[], placements?: Record<string, unknown>) {
  const plan = planCardExport(
    { output: "pdf", project: { settings, sections: [{ id: "s", items: ids.map(item) }], ...(placements ? { itemPlacements: placements } : {}) } },
    owns.server,
  );
  if (plan.ok) return [];
  if (plan.kind === "invalid") throw new Error(`invalid job: ${plan.error}`);
  return plan.reasons;
}

describe("a card job needs Pro for the same reasons in the browser and on the server", () => {
  it("agrees for every ownership × theme × customization × size × recipe count", () => {
    const disagreements: string[] = [];
    let cases = 0;
    let locked = 0;
    for (const owns of OWNERSHIP) {
      for (const template of TEMPLATES) {
        for (const custom of CUSTOMIZATIONS) {
          if (custom.only && custom.only !== template) continue;
          const lookChange = Object.fromEntries(
            Object.entries(custom.look ?? {}).map(([key, value]) => [key, value === "ACCENT" ? ACCENT[template] : value]),
          );
          if (custom.look?.accent && !ACCENT[template]) continue;
          for (const cardSize of ["letter", "card-6x4"] as PrintCardSize[]) {
            for (const ids of [["r1"], ["r1", "r2"]]) {
              const settings = {
                template,
                cardSize,
                ...(custom.look ? { themeLooks: { [template]: lookChange } } : {}),
                ...(custom.pageLooks ? { pageLooks: custom.pageLooks } : {}),
              };
              const browser = browserReasons(owns, settings, template, cardSize, ids, custom.placements);
              const server = serverReasons(owns, settings, ids, custom.placements);
              cases += 1;
              if (server.length) locked += 1;
              if (JSON.stringify(browser) !== JSON.stringify(server)) {
                disagreements.push(
                  `${owns.name} | ${template} | ${custom.name} | ${cardSize} | ${ids.length} recipe(s): browser ${JSON.stringify(browser)}, server ${JSON.stringify(server)}`,
                );
              }
            }
          }
        }
      }
    }
    expect(disagreements).toEqual([]);
    // The matrix really exercised both answers.
    expect(cases).toBeGreaterThan(300);
    expect(locked).toBeGreaterThan(50);
    expect(cases - locked).toBeGreaterThan(20);
  });

  it("a few answers spelled out, so the matrix above can't agree on nonsense", () => {
    const settings = (template: RecipePrintTemplate, extra: Record<string, unknown> = {}) => ({ template, cardSize: "letter", ...extra });
    expect(serverReasons(OWNERSHIP[0], settings("document"), ["r1"])).toEqual([]);
    expect(serverReasons(OWNERSHIP[0], settings("heirloom"), ["r1"])).toEqual(["theme"]);
    expect(serverReasons(OWNERSHIP[1], settings("heirloom"), ["r1"])).toEqual([]);
    expect(serverReasons(OWNERSHIP[1], settings("poster"), ["r1"])).toEqual(["theme"]);
    expect(serverReasons(OWNERSHIP[1], settings("heirloom", { themeLooks: { heirloom: { fontScale: 1.1 } } }), ["r1"])).toEqual(["font_size"]);
    expect(serverReasons(OWNERSHIP[0], settings("document"), ["r1"], { r1: { layout: "side" } })).toEqual(["font_size"]);
    expect(serverReasons(OWNERSHIP[0], settings("document"), ["r1"], { r1: { layout: "auto" } })).toEqual([]);
    expect(serverReasons(OWNERSHIP[0], settings("document"), ["r1"], { gone: { layout: "side" } })).toEqual([]);
    expect(serverReasons(OWNERSHIP[0], settings("document"), ["r1", "r2"])).toEqual(["multi_recipe"]);
    expect(serverReasons(OWNERSHIP[3], { template: "poster", cardSize: "card-6x4" }, ["r1", "r2"])).toEqual(["theme", "card_size", "multi_recipe"]);
    expect(serverReasons(OWNERSHIP[2], { template: "poster", cardSize: "card-6x4", themeLooks: { poster: { stacked: true } } }, ["r1", "r2"])).toEqual([]);
  });
});
