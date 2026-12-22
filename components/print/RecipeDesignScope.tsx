"use client";

import type { ReactNode } from "react";
import { Checkbox } from "@/components/Controls";
import { MenuSelect } from "@/components/MenuSelect";
import { EyeIcon, EyeOffIcon, ICON_SIZE, UndoIcon } from "@/components/icons";
import { PageTextField, type LookOption } from "@/components/print/PageSettings";
import { LayoutControl, RECIPE_PARTS, DesignRow } from "@/components/print/ThemeCustomizePanel";
import { SizeDropdown } from "@/components/print/TextFieldToolbar";
import { StudioCrown } from "@/components/print/StudioFieldGate";
import { ownPageElements, RECIPES_ADDRESS, type PageLooks } from "@/lib/pageLooks";
import type { PrintedWordKind, RecipeHeadingKind } from "@/lib/recipeHeadings";
import type { AutoLayoutOutcome, RecipeLayoutChoice } from "@/lib/recipeLayoutChoice";

/**
 * Recipe design's Layout for one recipe: the same choices as All recipes,
 * each set for this recipe alone (lib/book/recipeDesign.ts). A choice made
 * here overrides only itself; the rest keeps following the book, and each one
 * changed says so beside a way back to the book's.
 */
export function RecipeDesignScope({
  bookName,
  photo,
  link,
  layout,
  sizes,
  headings,
  customized,
  onResetAll,
}: {
  /** "the cookbook" or "all cards": what an override sits over. */
  bookName: string;
  photo: {
    value: string | null;
    options: LookOption[];
    onChange: (id: string) => void;
    changed: boolean;
    onReset: () => void;
    /** Choosing or changing the photo itself. */
    action?: ReactNode;
  } | null;
  link: { checked: boolean; onChange: (shown: boolean) => void; changed: boolean; onReset: () => void } | null;
  /** Its Ingredients and steps, over the book's. */
  layout: {
    value: RecipeLayoutChoice;
    onChange: (choice: RecipeLayoutChoice) => void;
    autoLayout: AutoLayoutOutcome;
    proMarked: boolean;
    changed: boolean;
    onReset: () => void;
  };
  sizes: {
    pageLooks: PageLooks | undefined;
    address: string;
    setSize: (part: string, size: number | undefined) => void;
    changed: boolean;
    onReset: () => void;
    proMarked: boolean;
  };
  headings: {
    fields: Array<{ kind: RecipeHeadingKind; label: string; value: string; placeholder: string; onCommit: (value: string) => void }>;
    changed: boolean;
    onReset: () => void;
  };
  customized: boolean;
  onResetAll: () => void;
}) {
  // A choice changed for this recipe offers its way back beside its name,
  // which is also what says it's changed; one left alone says nothing.
  const follow = (changed: boolean, onReset: () => void, what: string) =>
    changed ? (
      <button
        type="button"
        className="recipe-design-scope__follow"
        aria-label={`Use ${bookName}'s ${what}`}
        onClick={onReset}
      >
        <UndoIcon size={ICON_SIZE.sm} />
        Reset
      </button>
    ) : null;
  const own = ownPageElements(sizes.pageLooks, sizes.address);
  // The part's size for every recipe, which this recipe's sits over.
  const every = ownPageElements(sizes.pageLooks, RECIPES_ADDRESS);
  const drawn = (element: string) =>
    typeof document === "undefined"
      ? null
      : document.querySelector<HTMLElement>(
          `.recipe-page-canvas [data-element-page="${CSS.escape(sizes.address)}"][data-element="${element}"]`,
        );
  const parts = RECIPE_PARTS.filter((part) => drawn(part.element));
  return (
    <div className="recipe-config-section recipe-design-scope">
      {/* Where this recipe's photo goes: the same row as every recipe's
          Photo placement (Amelia's mockup, 2026-12-21). */}
      {photo && (
        <>
          <DesignRow label="Photo placement" extra={follow(photo.changed, photo.onReset, "photo")}>
            <MenuSelect<string>
              label="Photo placement"
              labelHidden
              placeholder=""
              value={photo.value}
              options={photo.options.map((option) => ({
                value: option.id,
                label: option.label,
                badge:
                  option.id === "full" || option.id === "above" ? (
                    <StudioCrown
                      tool="layout"
                      tooltip={option.id === "full" ? "Full-page photos are part of Studio" : "Photos above the recipe are part of Studio"}
                    />
                  ) : undefined,
              }))}
              onChange={(value) => value && photo.onChange(value)}
            />
          </DesignRow>
          {photo.action}
        </>
      )}

      <LayoutControl
        value={layout.value}
        onChange={layout.onChange}
        autoLayout={layout.autoLayout}
        proMarked={layout.proMarked && layout.value !== "auto"}
        action={follow(layout.changed, layout.onReset, "layout")}
      />

      {link && (
        <div className="recipe-config-section">
          <div className="recipe-design-scope__head">
            <span className="recipe-config-label">Recipe link</span>
            {follow(link.changed, link.onReset, "recipe link")}
          </div>
          <Checkbox label="Show the link on this recipe" checked={link.checked} onChange={(event) => link.onChange(event.target.checked)} />
        </div>
      )}

      {parts.length > 0 && (
        <div className="recipe-config-section">
          <div className="recipe-design-scope__head">
            <span className="recipe-config-label">Text sizes</span>
            {follow(sizes.changed, sizes.onReset, "text sizes")}
          </div>
          <div className="recipe-customize__part-rows">
            {parts.map((part) => (
              <div key={part.element} className="recipe-customize__part-row">
                <span className="recipe-customize__part-label">{part.label}</span>
                <SizeDropdown
                  partLabel={part.label}
                  partHeading={false}
                  getNode={() => drawn(part.element)}
                  defaultStyle={every?.[part.element]}
                  style={own?.[part.element]}
                  proMarked={sizes.proMarked}
                  onChange={(size) => sizes.setSize(part.element, size)}
                />
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="recipe-config-section">
        <div className="recipe-design-scope__head">
          <span className="recipe-config-label">Section headings</span>
          {follow(headings.changed, headings.onReset, "section headings")}
        </div>
        <div className="recipe-page-fields">
          {headings.fields.map((field) => (
            <PageTextField
              key={field.kind}
              field={{ id: `scope-${field.kind}`, label: field.label, value: field.value, placeholder: field.placeholder, onCommit: field.onCommit }}
            />
          ))}
        </div>
      </div>

      {customized && (
        <div className="recipe-customize__foot">
          <button type="button" className="btn-ghost btn-compact recipe-customize__reset" onClick={onResetAll}>
            <UndoIcon size={ICON_SIZE.sm} />
            Reset this recipe
          </button>
        </div>
      )}
    </div>
  );
}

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
  /** Absent where a switch above decides whether it prints ("continued"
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
      "continued"), above the words. */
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
      <p className="recipe-design-words__note">Rename or hide any word your recipes print.</p>
      {switches && <div className="recipe-design-words__switches">{switches}</div>}
      <div className="recipe-page-fields" role="group" aria-label="Words on every recipe">
        {[...headings, ...words].map((field) => (
          <BookWordRow key={field.kind} field={field} />
        ))}
      </div>
    </div>
  );
}
