"use client";

import { useState } from "react";
import { PlusIcon, ICON_SIZE } from "@/components/icons";
import type { RecipeStackPicture, StackRecipe } from "@/lib/proUpgradeCopy";

/**
 * The Pro dialog's picture of the cook's own recipes (lib/proUpgradeCopy
 * `recipeStackPicture`), drawn live in the style of the stock "several
 * recipes" mockup it replaces: the "+ Add more recipes" button over a
 * numbered stack, on the mockups' backdrop (Amelia, 2026-12-15).
 *
 * - "panel": the dialog's right half on a computer, where `ProDialogArt` sits.
 * - "row": a phone, where there's no picture otherwise: one compact row about
 *   80px tall under the title.
 *
 * A picture, not controls: one image to a screen reader, named by `alt`.
 */
export function RecipeStackArt({
  stack,
  variant,
  className,
}: {
  stack: RecipeStackPicture;
  variant: "panel" | "row";
  className?: string;
}) {
  const row = variant === "row";
  const slots = Array.from({ length: stack.openSlots }, (_, i) => stack.recipes.length + i + 1);
  return (
    <div
      role="img"
      aria-label={stack.alt}
      data-recipe-stack={stack.kind}
      className={`${row ? "rounded-xl px-cp-3 py-cp-2" : "items-center justify-center p-cp-6"} ${className ?? ""}`}
      style={{ background: stack.backdrop }}
    >
      <div aria-hidden className={row ? "flex h-16 items-center gap-cp-2 overflow-hidden" : "flex w-full max-w-[300px] flex-col gap-cp-2"}>
        <span
          className={`inline-flex shrink-0 items-center justify-center gap-1 rounded-full bg-brand font-bold text-white ${
            row ? "h-9 px-cp-3 text-cp-small" : "mb-cp-2 h-11 px-cp-4 text-cp-body"
          }`}
        >
          <PlusIcon size={ICON_SIZE.sm} />
          {row ? "Add more" : "Add more recipes"}
        </span>
        {stack.recipes.map((recipe, i) => (
          <StackCard key={`${i}-${recipe.title}`} recipe={recipe} number={i + 1} row={row} />
        ))}
        {slots.map((number) => (
          <div
            key={`slot-${number}`}
            data-open-slot
            className={`flex shrink-0 items-center gap-cp-2 rounded-lg border-2 border-dashed border-[color:var(--cp-line-strong)] text-ink-soft ${
              row ? "h-14 w-28 px-cp-2" : "h-14 px-cp-3"
            }`}
          >
            <StackNumber value={number} />
            <span className={`${row ? "text-cp-caption leading-tight" : "text-cp-small"}`}>Your next recipe</span>
          </div>
        ))}
        {stack.more > 0 && (
          <span className={`shrink-0 font-bold text-ink-soft ${row ? "px-cp-1 text-cp-small" : "px-cp-3 text-cp-small"}`}>
            +{stack.more} more
          </span>
        )}
      </div>
    </div>
  );
}

function StackNumber({ value }: { value: number }) {
  return (
    <span
      className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-cp-caption font-extrabold text-white"
      style={{ background: "var(--cp-accent-warm)" }}
    >
      {value}
    </span>
  );
}

/** One recipe: its number, its photo if it has one (or if it loads), its title. */
function StackCard({ recipe, number, row }: { recipe: StackRecipe; number: number; row: boolean }) {
  const [photoFailed, setPhotoFailed] = useState(false);
  const photo = recipe.image && !photoFailed ? recipe.image : undefined;
  return (
    <div
      data-stack-recipe
      className={`flex shrink-0 items-center gap-cp-2 rounded-lg border border-line bg-card ${
        row ? "h-14 w-36 px-cp-2" : "h-14 px-cp-3"
      }`}
    >
      <StackNumber value={number} />
      {photo && (
        // A recipe's photo can be any site's, a local blob or a data URL:
        // a plain <img>, no-referrer like the card's own.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photo}
          alt=""
          referrerPolicy="no-referrer"
          decoding="async"
          onError={() => setPhotoFailed(true)}
          className={`shrink-0 rounded object-cover ${row ? "h-9 w-9" : "h-10 w-10"}`}
        />
      )}
      <span className={`min-w-0 font-bold text-ink line-clamp-2 ${row ? "text-cp-caption leading-tight" : "text-cp-small leading-snug"}`}>
        {recipe.title}
      </span>
    </div>
  );
}
