"use client";

import { createContext, useContext, useMemo, useRef, useState } from "react";
import { partialAddMessage } from "@/lib/importSelection";

/**
 * A recipe app's list (Paprika, CookPilot) where a tick is what adds the
 * recipe, with no Add button after it: the new cookbook's last step
 * (components/CookbookWelcomeRecipes.tsx), the way its RecipePrinter tile
 * already picks (Amelia, 2026-12-21).
 *
 * A ticked recipe goes into the book straight away. Unticking one doesn't
 * take it out there and then: it joins the step's own unticked recipes, which
 * Create cookbook leaves out, so ticking it again keeps it without reading it
 * from the app a second time.
 */
export interface LibraryTickAdds {
  /** Recipes in the book that this step can still leave out. */
  inBook: ReadonlySet<string>;
  /** Of those, the ones the cook has unticked. */
  unticked: ReadonlySet<string>;
  /** Ticks (`on`) or unticks recipes already in the book. */
  onToggleInBook: (ids: string[], on: boolean) => void;
}

export const LibraryTickAddsContext = createContext<LibraryTickAdds | null>(null);

/** What a list draws while ticks add: rows the step can leave out are
    tickboxes rather than "Added", ticked unless unticked, and recipes on
    their way in are ticked already. */
export function tickAddsView(
  addedIds: ReadonlySet<string>,
  adding: ReadonlySet<string>,
  tickAdds: LibraryTickAdds,
): { addedIds: Set<string>; selectedIds: Set<string> } {
  const added = new Set<string>();
  const selected = new Set(adding);
  addedIds.forEach((id) => {
    if (!tickAdds.inBook.has(id)) added.add(id);
    else if (!tickAdds.unticked.has(id)) selected.add(id);
  });
  return { addedIds: added, selectedIds: selected };
}

/**
 * The list's picking while ticks add, or null where the list keeps its own
 * selection and Add button. `add` reads the given recipes and adds them,
 * answering the ids that couldn't be read. Adds run one after another, so the
 * book counts each against its free size before the next.
 */
export function useLibraryTickAdds({
  addedIds,
  add,
  onError,
}: {
  addedIds: ReadonlySet<string>;
  add: (ids: string[]) => Promise<{ added: number; failed: string[] }>;
  onError: (message: string | null) => void;
}) {
  const tickAdds = useContext(LibraryTickAddsContext);
  const [adding, setAdding] = useState<Set<string>>(() => new Set());
  const addingRef = useRef(new Set<string>());
  const chain = useRef<Promise<void>>(Promise.resolve());
  const view = useMemo(
    () => (tickAdds ? tickAddsView(addedIds, adding, tickAdds) : null),
    [tickAdds, addedIds, adding],
  );
  if (!tickAdds || !view) return null;
  const context = tickAdds;

  function addNow(ids: string[]) {
    const fresh = ids.filter((id) => !addedIds.has(id) && !addingRef.current.has(id));
    if (fresh.length === 0) return;
    fresh.forEach((id) => addingRef.current.add(id));
    setAdding(new Set(addingRef.current));
    onError(null);
    chain.current = chain.current.then(async () => {
      let result: { added: number; failed: string[] };
      try {
        result = await add(fresh);
      } catch {
        result = { added: 0, failed: fresh };
      }
      fresh.forEach((id) => addingRef.current.delete(id));
      setAdding(new Set(addingRef.current));
      if (result.failed.length > 0) onError(partialAddMessage(result.added, result.failed.length));
    });
  }

  return {
    ...view,
    toggle(id: string) {
      if (context.inBook.has(id)) context.onToggleInBook([id], context.unticked.has(id));
      else addNow([id]);
    },
    /** Every one of `ids` ticked (added if it isn't in the book yet), or with
        `on` false every one in the book unticked. */
    setAll(ids: string[], on: boolean) {
      const inBook = ids.filter((id) => context.inBook.has(id));
      if (inBook.length > 0) context.onToggleInBook(inBook, on);
      if (on) addNow(ids.filter((id) => !context.inBook.has(id)));
    },
  };
}
