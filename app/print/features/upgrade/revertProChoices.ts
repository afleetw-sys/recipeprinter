import type { PrintCardSize, RecipePrintTemplate } from "@/components/RecipeCardPrint";
import { DEFAULT_FONT_SCALE } from "@/lib/fontScale";
import { DEFAULT_ART_SCALE } from "@/lib/artScale";
import { DEFAULT_PHOTO_SCALE } from "@/lib/photoScale";
import type { ProjectMeta } from "@/lib/project";
import { ownLayoutChoice } from "@/lib/recipeLayoutChoice";
import type { RecipePagePlacement } from "@/types/recipe";
import { withLook, type ThemeLooks } from "@/lib/themeLooks";
import type { ToastAction } from "@/lib/useToast";

type ElementStyle = { textSize?: number; partScale?: number };

/**
 * The Pro dialog's "go back to free" link (Amelia, 2026-12-07): puts back
 * exactly the Pro choices that stopped Print or download, so the next press
 * goes through. A Pro theme becomes Document, 4×6 becomes Full page, and
 * Customize theme's Pro changes and any part's own text size go back to
 * normal; the theme's free background choice stays. Never recipes: more
 * than one recipe gets no link (lib/proUpgradeCopy `lockRevertLabel`).
 *
 * It doesn't print by itself: on an iPhone Print only works inside the
 * cook's own press (lib/printGesture), and this press changed the deck.
 * The toast says it's ready and carries Undo, which puts every one back.
 */
export function revertProChoices({
  template,
  cardSize,
  themeLooks,
  locks: { themeLocked, cardSizeLocked, fontScaleLocked },
  meta,
  setElementStyle,
  setItemPlacement,
  pickTemplate,
  setCardSize,
  setThemeLooks,
  trigger,
  close,
  showToast,
}: {
  template: RecipePrintTemplate;
  cardSize: PrintCardSize;
  themeLooks: ThemeLooks;
  locks: { themeLocked: boolean; cardSizeLocked: boolean; fontScaleLocked: boolean };
  meta: ProjectMeta;
  setElementStyle: (page: string, element: string, style: ElementStyle) => void;
  /** A recipe's own layout off Auto is Pro too (lib/recipeLayoutChoice). */
  setItemPlacement: (itemId: string, placement: RecipePagePlacement) => void;
  pickTemplate: (template: RecipePrintTemplate) => void;
  setCardSize: (size: PrintCardSize) => void;
  setThemeLooks: (change: ThemeLooks | ((looks: ThemeLooks) => ThemeLooks)) => void;
  trigger: string;
  close: () => void;
  showToast: (message: string, action?: ToastAction | null) => void;
}) {
  const before = { template, cardSize, themeLooks };
  const resizedParts: Array<{ page: string; element: string; size: ElementStyle }> = [];
  const ownLayouts: Array<{ id: string; layout: RecipePagePlacement["layout"] }> = [];
  if (fontScaleLocked) {
    for (const [id, placement] of Object.entries(meta.itemPlacements ?? {})) {
      const own = ownLayoutChoice(placement);
      if (own && own !== "auto") ownLayouts.push({ id, layout: own });
    }
    for (const [page, look] of Object.entries(meta.pageLooks ?? {})) {
      for (const [element, style] of Object.entries(look.elements ?? {})) {
        if ((style.textSize !== undefined && style.textSize !== 1) || (style.partScale !== undefined && style.partScale !== 1)) {
          resizedParts.push({ page, element, size: { textSize: style.textSize, partScale: style.partScale } });
        }
      }
    }
  }
  const freeLook = {
    fontScale: DEFAULT_FONT_SCALE,
    photoScale: DEFAULT_PHOTO_SCALE,
    artScale: DEFAULT_ART_SCALE,
    accent: null,
    posterColor: null,
    utensil: null,
    stacked: false,
    sideBySide: false,
    titleFont: null,
    textFont: null,
  };
  const nextTemplate: RecipePrintTemplate = themeLocked ? "document" : template;
  if (themeLocked) pickTemplate(nextTemplate);
  if (cardSizeLocked) setCardSize("letter");
  // The theme the deck ends on, so a Document look someone once customized
  // can't put a new lock in place of the old one.
  if (fontScaleLocked || themeLocked) setThemeLooks((looks) => withLook(looks, nextTemplate, freeLook));
  for (const part of resizedParts) setElementStyle(part.page, part.element, { textSize: undefined, partScale: undefined });
  for (const own of ownLayouts) setItemPlacement(own.id, { layout: undefined });
  close();
  const verb = trigger === "download_button" ? "download" : "print";
  showToast(`Back to free settings. Ready to ${verb}.`, {
    label: "Undo",
    run: () => {
      if (before.template !== nextTemplate) pickTemplate(before.template);
      setCardSize(before.cardSize);
      setThemeLooks(before.themeLooks);
      for (const part of resizedParts) setElementStyle(part.page, part.element, part.size);
      for (const own of ownLayouts) setItemPlacement(own.id, { layout: own.layout });
    },
  });
}
