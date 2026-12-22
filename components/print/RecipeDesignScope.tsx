"use client";

import type { ReactNode } from "react";
import { Checkbox, SelectTile } from "@/components/Controls";
import { EyeIcon, EyeOffIcon, ICON_SIZE, SlidersIcon, UndoIcon } from "@/components/icons";
import { SidePanel, useSidePanel } from "@/components/print/SidePanel";
import { LookPreview, PageTextField, type LookOption } from "@/components/print/PageSettings";
import { LayoutControl, RECIPE_PARTS } from "@/components/print/ThemeCustomizePanel";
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
      {photo && (
        <div className="recipe-config-section">
          <div className="recipe-design-scope__head">
            <span className="recipe-config-label" id="recipe-design-scope-photo">
              Photo
            </span>
            {follow(photo.changed, photo.onReset, "photo")}
          </div>
          <div
            className="recipe-page-look"
            style={{ gridTemplateColumns: `repeat(${photo.options.length}, 1fr)` }}
            role="radiogroup"
            aria-labelledby="recipe-design-scope-photo"
          >
            {photo.options.map((option) => (
              <SelectTile key={option.id} selected={photo.value === option.id} className="recipe-page-look__tile">
                <input
                  type="radio"
                  name="recipe-design-scope-photo"
                  className="sr-only"
                  checked={photo.value === option.id}
                  onChange={() => photo.onChange(option.id)}
                />
                <LookPreview kind={option.preview} />
                <span className="recipe-page-look__label">{option.label}</span>
                {/* The same crowns as every recipe's Photos tiles. */}
                {(option.id === "full" || option.id === "above") && (
                  <StudioCrown
                    tool="layout"
                    variant="overlay"
                    tooltip={option.id === "full" ? "Full-page photos are part of Studio" : "Photos above the recipe are part of Studio"}
                  />
                )}
              </SelectTile>
            ))}
          </div>
          {photo.action}
        </div>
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
  onShownChange: (shown: boolean) => void;
};

function BookWordRow({ field }: { field: BookWordField }) {
  return (
    <div className="recipe-design-words__row">
      <PageTextField
        field={{
          id: `book-word-${field.kind}`,
          label: field.label,
          value: field.value,
          placeholder: field.hidden ? "Hidden" : field.placeholder,
          onCommit: field.onCommit,
        }}
      />
      <button
        type="button"
        className={`icon-button icon-button--bare recipe-design-words__eye${field.hidden ? " is-hidden" : ""}`}
        aria-label={field.hidden ? `Show ${field.label}` : `Hide ${field.label}`}
        title={field.hidden ? "Show" : "Hide"}
        aria-pressed={field.hidden}
        onClick={() => field.onShownChange(field.hidden)}
      >
        {field.hidden ? <EyeOffIcon size={ICON_SIZE.sm} /> : <EyeIcon size={ICON_SIZE.sm} />}
      </button>
    </div>
  );
}

export function BookWordFields({
  headings,
  words,
}: {
  /** In the sidebar: the words every recipe has. */
  headings: BookWordField[];
  /** Beside it, from the button at the title's end: the rest. */
  words: BookWordField[];
}) {
  const panel = useSidePanel();
  // Some word in the panel is changed: the button shows it, so it's never
  // hidden that something was changed where it can't be seen.
  const changed = words.some((field) => field.value !== "" || field.hidden);
  return (
    <div className="recipe-config-section recipe-design-headings recipe-design-words">
      <div className="recipe-text-size__head">
        <span className="recipe-config-label" id="book-words-label">
          Words on every recipe
        </span>
        <button
          type="button"
          className={`recipe-customize__parts-toggle ${panel.open || changed ? "is-on" : ""}`}
          {...panel.buttonProps}
          aria-label="More words"
          title="More words"
          onClick={panel.toggle}
        >
          <SlidersIcon size={ICON_SIZE.sm} />
        </button>
      </div>
      <p className="recipe-design-words__note">
        Change a word here and it changes everywhere it prints. Leave it empty for the usual word.
      </p>
      <div className="recipe-page-fields" role="group" aria-labelledby="book-words-label">
        {headings.map((field) => (
          <BookWordRow key={field.kind} field={field} />
        ))}
      </div>
      <SidePanel panel={panel} title="Words" closeLabel="Close words">
        <div className="recipe-design-words recipe-page-fields" role="group" aria-label="More words">
          {words.map((field) => (
            <BookWordRow key={field.kind} field={field} />
          ))}
        </div>
      </SidePanel>
    </div>
  );
}
