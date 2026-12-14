"use client";

import { useEffect, useState } from "react";
import { AnchoredTip } from "@/components/AnchoredTip";

/**
 * The Change recipe tip, beside the button it points at. Loaded on demand, so
 * it is handed what it needs: reading the stores would pull most of the page
 * into its chunk.
 */
export function ChangeRecipeTipCard({ recipeId, onClose }: { recipeId: string; onClose: (how: "close" | "escape") => void }) {
  const [button, setButton] = useState<HTMLElement | null>(null);
  useEffect(() => {
    // The deck renders the button; find it once it has (it never folds into
    // More while the tip points at it).
    let frame = 0;
    const find = () => {
      const found = document.querySelector<HTMLElement>(`[data-change-recipe-for="${CSS.escape(recipeId)}"]`);
      if (found) setButton(found);
      else frame = requestAnimationFrame(find);
    };
    find();
    return () => cancelAnimationFrame(frame);
  }, [recipeId]);
  if (!button || !button.isConnected) return null;
  return (
    <AnchoredTip target={button} id="change-recipe-tip" title="Printing another recipe?" onClose={onClose}>
      Use Change recipe to replace your current recipe in one step.
    </AnchoredTip>
  );
}
