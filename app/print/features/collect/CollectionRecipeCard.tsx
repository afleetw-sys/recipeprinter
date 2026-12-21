"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { RecipeCardFace, type PrintCardSize } from "@/components/RecipeCardPrint";
import { PAGE_DIMS } from "@/lib/printGeometry";
import type { Recipe } from "@/types/recipe";

const SIZE: PrintCardSize = "card-6x4";
/** A 6x4 card holds the start of a recipe; the organizer gets all of it. */
const PREVIEW_INGREDIENTS = 8;
const PREVIEW_STEPS = 4;

/**
 * A submitted recipe drawn as a real RecipePrinter card, as it goes in the
 * book (`recipeFromSubmission`, its sender as Contributor) (classic theme), fit
 * to its container's width the way TemplateThumbnail does. Long recipes show
 * their beginning: a card preview, not the whole recipe. Used in the organizer's
 * inbox on /print, whose layout loads print.css.
 */
export function CollectionRecipeCard({ recipe }: { recipe: Recipe }) {
  const dims = PAGE_DIMS[SIZE];
  const ref = useRef<HTMLDivElement | null>(null);
  const [scale, setScale] = useState(0.5);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      if (el.clientWidth > 0) setScale(el.clientWidth / dims.w);
    };
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [dims.w]);

  const shown: Recipe = {
    ...recipe,
    ingredients: recipe.ingredients.slice(0, PREVIEW_INGREDIENTS),
    instructions: recipe.instructions.slice(0, PREVIEW_STEPS),
  };

  return (
    <div
      ref={ref}
      className="w-full overflow-hidden rounded-lg border border-line"
      style={{ aspectRatio: `${dims.w} / ${dims.h}` }}
      aria-hidden
    >
      <div
        className="recipe-page-scaler"
        style={{ "--page-scale": scale, "--page-w": `${dims.w}px`, "--page-h": `${dims.h}px` } as CSSProperties}
      >
        <div className="recipe-page-scaler__inner">
          <div className={`recipe-print-preview recipe-print-preview--${SIZE}`}>
            <div className={`recipe-card-set recipe-card-set--${SIZE} recipe-template--classic`}>
              <div className="recipe-card-page recipe-card-page--front">
                <RecipeCardFace
                  recipe={shown}
                  ingredients={shown.ingredients}
                  instructions={shown.instructions}
                  side="front"
                  showHeader
                  layout="standard"
                  hasBackFace={false}
                  showImage={false}
                  template="classic"
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
