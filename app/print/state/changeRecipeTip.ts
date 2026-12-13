"use client";

/**
 * The Change recipe tip's state: earned when a cook replaces their one recipe
 * by hand (lib/replaceIntent), then showing, pointed at that recipe's Change
 * recipe button, until it is answered. The effects that earn and show it are
 * the deck feature's (`useChangeRecipeTip`); the deck reads `showing` here to
 * keep the button out of More while the tip points at it.
 */
import { useCallback, useContext, useRef, useState, type Context } from "react";
import { track, type ChangeRecipeSource } from "@/lib/analytics";
import type { ReplaceRoute } from "@/lib/replaceIntent";

export type ChangeRecipeTipAnswer = "change_recipe" | "close" | "escape" | "gone";

export function useChangeRecipeTipState() {
  const [earned, setEarned] = useState<ReplaceRoute | null>(null);
  const [showing, setShowingState] = useState<{ route: ReplaceRoute; recipeId: string } | null>(null);
  // Read by the callbacks, so they keep their identity.
  const showingRef = useRef(showing);
  const setShowing = useCallback((next: { route: ReplaceRoute; recipeId: string } | null) => {
    showingRef.current = next;
    setShowingState(next);
  }, []);

  const answer = useCallback(
    (how: ChangeRecipeTipAnswer) => {
      const current = showingRef.current;
      if (!current) return;
      track("change_recipe_tip_answered", { route: current.route, accepted: how === "change_recipe", how });
      setShowing(null);
    },
    [setShowing],
  );

  /** Change recipe pressed, from anywhere. A toolbar press while the tip shows is the tip taken. */
  const pressed = useCallback(
    (source: ChangeRecipeSource, recipeCount: number) => {
      const fromTip = source === "toolbar" && showingRef.current !== null;
      if (fromTip) answer("change_recipe");
      track("print_different_recipe_clicked", { recipeCount, source: fromTip ? "tip" : source });
      // Loaded when needed: none of lib/replaceIntent is in /print's first load.
      void import("@/lib/replaceIntent").then((intent) => intent.noteChangeRecipeUsed());
    },
    [answer],
  );

  return { earned, setEarned, showing, setShowing, answer, pressed };
}

export type ChangeRecipeTipStore = ReturnType<typeof useChangeRecipeTipState>;

/** The recipe the tip points at, or null; also null outside the print page's stores. */
export function useChangeRecipeTipTarget(context: Context<ChangeRecipeTipStore | null>): string | null {
  return useContext(context)?.showing?.recipeId ?? null;
}
