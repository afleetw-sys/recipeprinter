"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { fieldsKey, type FieldSwitches } from "@/lib/recipeFields";
import type { BookHeadings, BookWords } from "@/lib/recipeHeadings";

/* The current theme's field switches (lib/recipeFields.ts) for every face on a
   page. Apart from that file because it is client-only: the server's card
   export reads the switches' logic too, and a "use client" module hands the
   server references, not functions. */
const RecipeFieldsContext = createContext<FieldSwitches | undefined>(undefined);
/* The book's own section headings (lib/recipeHeadings.ts `BookHeadings`), the
   same way: every face and measurer prints them. */
const BookHeadingsContext = createContext<BookHeadings | undefined>(undefined);
/* And its printed words ("on back", "continued", "Serves"...). */
const BookWordsContext = createContext<BookWords | undefined>(undefined);

/** Around a whole page (the print page, the export), the way ThemeArtProvider
    is, so every face and measurer reads the current theme's switches and the
    book's headings. */
export function RecipeFieldsProvider({
  value,
  headings,
  words,
  children,
}: {
  value: FieldSwitches | undefined;
  headings?: BookHeadings;
  words?: BookWords;
  children: ReactNode;
}) {
  // By value, so a page that reads the switches afresh each render (the
  // export) doesn't redraw every face each time.
  const key = fieldsKey(value);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stable = useMemo(() => value, [key]);
  const headingsKey = JSON.stringify(headings ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableHeadings = useMemo(() => headings, [headingsKey]);
  const wordsKey = JSON.stringify(words ?? null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableWords = useMemo(() => words, [wordsKey]);
  return (
    <RecipeFieldsContext.Provider value={stable}>
      <BookHeadingsContext.Provider value={stableHeadings}>
        <BookWordsContext.Provider value={stableWords}>{children}</BookWordsContext.Provider>
      </BookHeadingsContext.Provider>
    </RecipeFieldsContext.Provider>
  );
}

export function useFieldSwitches(): FieldSwitches | undefined {
  return useContext(RecipeFieldsContext);
}

export function useBookHeadings(): BookHeadings | undefined {
  return useContext(BookHeadingsContext);
}

export function useBookWords(): BookWords | undefined {
  return useContext(BookWordsContext);
}
