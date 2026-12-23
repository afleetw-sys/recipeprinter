"use client";

import type { ReactNode } from "react";
import { EyeIcon, EyeOffIcon, ICON_SIZE } from "@/components/icons";
import { PageTextField } from "@/components/print/PageSettings";
import type { PrintedWordKind, RecipeHeadingKind } from "@/lib/recipeHeadings";


/**
 * Recipe design's Layout, All recipes: every word a recipe prints that isn't
 * its own text, the section headings first, then "on back", "continued",
 * "Serves"... (lib/recipeHeadings.ts `BookHeadings`, `BookWords`). One group
 * with one note, so it reads as what it is: change a word here and it changes
 * everywhere it prints (Amelia, 2026-12-21). Each is reworded in its field, or
 * hidden with the eye at its end; nothing printed is forced. An empty field
 * prints the default, translated where the card translates it; typing into a
 * hidden word shows it again as typed.
 */
type BookWordField = {
  kind: PrintedWordKind | RecipeHeadingKind;
  label: string;
  value: string;
  placeholder: string;
  hidden: boolean;
  onCommit: (value: string) => void;
  /** Absent where a switch below decides whether it prints ("continued"
      and the other run-on words, PrintedExtrasFields): its row keeps a
      blank where the eye would be, so the fields line up. */
  onShownChange?: (shown: boolean) => void;
};

function BookWordRow({ field }: { field: BookWordField }) {
  return (
    // A hidden word keeps its usual placeholder, dimmed and not editable
    // until its eye turns it back on (Amelia, 2026-12-21: "Hidden" in the
    // field read oddly).
    <div className={`recipe-design-words__row${field.hidden ? " is-hidden" : ""}`}>
      <PageTextField
        field={{
          id: `book-word-${field.kind}`,
          label: field.label,
          value: field.value,
          placeholder: field.placeholder,
          onCommit: field.onCommit,
          disabled: field.hidden,
        }}
      />
      {field.onShownChange ? (
        <button
          type="button"
          className={`icon-button icon-button--bare recipe-design-words__eye${field.hidden ? " is-hidden" : ""}`}
          aria-label={field.hidden ? `Show ${field.label}` : `Hide ${field.label}`}
          title={field.hidden ? "Show" : "Hide"}
          aria-pressed={field.hidden}
          onClick={() => field.onShownChange?.(field.hidden)}
        >
          {field.hidden ? <EyeOffIcon size={ICON_SIZE.sm} /> : <EyeIcon size={ICON_SIZE.sm} />}
        </button>
      ) : (
        <span className="recipe-design-words__eye" aria-hidden />
      )}
    </div>
  );
}

export function BookWordFields({
  headings,
  words,
  switches,
}: {
  /** The book's switches for what it prints on its own (page numbers,
      the chapter name beside them), below the words (Amelia, 2026-12-23). */
  switches?: ReactNode;
  /** The words every recipe has, first. */
  headings: BookWordField[];
  /** Then every other word a recipe prints. All of them show: they have
      Recipe headings & fields to themselves (Amelia, 2026-12-21), so
      nothing waits behind a button and the section needs no title. */
  words: BookWordField[];
}) {
  return (
    <div className="recipe-config-section recipe-design-headings recipe-design-words">
      <div className="recipe-page-fields" role="group" aria-label="Words on every recipe">
        {[...headings, ...words].map((field) => (
          <BookWordRow key={field.kind} field={field} />
        ))}
      </div>
      {switches && <div className="recipe-design-words__switches">{switches}</div>}
    </div>
  );
}
