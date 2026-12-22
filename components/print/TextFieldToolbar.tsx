"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";
import { BulletListIcon, CheckIcon, ChevronDownIcon, ICON_SIZE, MoreVerticalIcon, NumberListIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { BoldGlyph, ItalicGlyph } from "@/components/RecipeCardPrint";
import { TextStyleControl } from "@/components/print/TextStyleControl";
import { textBarScale } from "@/lib/deckZoom";
import { readLineSelection } from "@/lib/lineSelection";
import { readFocusedRichField } from "@/lib/richTextField";
import { isAllCaps, isTitleCase, toAllCaps, toTitleCase } from "@/lib/titleCase";
import { useFloatingBarPlacement } from "@/lib/useFloatingBarPlacement";
import { useMenuDismiss } from "@/lib/useMenuDismiss";
import { isDeckMobile } from "@/lib/useDeckScroller";
import type { RecipeCardInlineEdit } from "@/lib/recipeCardLayout";
import type { ListStyle } from "@/types/recipe";
import type { RecipeList } from "@/lib/recipeLists";
import { ProBadge } from "@/components/ProBadge";
import { DEFAULT_FONT_SCALE } from "@/lib/fontScale";
import { BYLINE_FIELDS, onSameLine, sameLineSwitch, type BylineField } from "@/lib/recipeFields";
import { useFieldSwitches } from "@/lib/recipeFieldsContext";
import { useProjectMetaStore } from "@/app/print/state/stores";
import {
  CHAPTERS_ADDRESS,
  MAX_TEXT_SIZE,
  MIN_TEXT_SIZE,
  RECIPES_ADDRESS,
  ownPageElements,
  partScaleOf,
  type ElementStyle,
  type PageLooks,
} from "@/lib/pageLooks";

/**
 * The card's inline fields, and nothing else on the page.
 *
 * Every rich field is a `contentEditable` div (`InlineRichField`) and is
 * unambiguous on its own. The plain `<textarea>`/`<input>` fields are only the
 * card's when they are inside one — the settings panel and the add-recipe
 * dialog are full of inputs this bar has no business following.
 */
/** Where a toolbar dropdown opens: under its button (`y`), or over it
    (`above`, the button's top) when there is no room under it. */
type MenuAnchor = { x: number; y: number; above?: number };

/**
 * The dropdown's top, inside what is VISIBLE: on a phone the bar sits just
 * above the keyboard, so "below the button" is behind the keys, and the
 * window's own height (which Safari doesn't shrink for the keyboard) can't
 * say so. Under the button when it fits, else over it.
 */
function menuTop(anchor: MenuAnchor, height: number): number {
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const bottom = top + (viewport?.height ?? window.innerHeight);
  if (anchor.y + height <= bottom - 8 || anchor.above === undefined) {
    return Math.max(top + 8, Math.min(anchor.y, bottom - height - 8));
  }
  return Math.max(top + 8, anchor.above - height);
}

function inlineFieldFrom(node: EventTarget | null): HTMLElement | null {
  if (!(node instanceof HTMLElement)) return null;
  if (node.isContentEditable) return node;
  // Words with no field of their own (an added page's lines, a caption, the
  // contents entries): focusable only so this bar can size them.
  if (node.matches("[data-element][tabindex='-1']")) return node;
  if (node instanceof HTMLTextAreaElement || node instanceof HTMLInputElement) {
    return node.closest(".recipe-card") ? node : null;
  }
  return null;
}

/**
 * Formatting for the line being typed, floating directly above that line.
 *
 * These two groups — body/heading and bold/italic — used to APPEAR inside the
 * page toolbar while a field was open. One bar, two jobs: it changed shape and
 * width the moment text was clicked into, so Delete and Move slid sideways
 * under the cursor and the controls that act on the whole page looked like
 * they had been replaced by controls that act on four words. People read that
 * as the toolbar breaking.
 *
 * So there are two bars now, each anchored to what it acts on. The page
 * toolbar holds still above the card and never changes with the selection.
 * This one belongs to the field, appears with it, and sits where the text is —
 * which is also where the eye already is.
 *
 * Positioned from the field's own rect rather than rendered beside it: the
 * card is drawn at print scale, so app chrome mounted INSIDE it lands at about
 * a third of a legible size. Fixed to the viewport through a portal, it is
 * drawn at full size wherever the field happens to be.
 */
export function TextFieldToolbar({
  inlineEdit,
  zoom = 1,
  introReset,
  elementSize,
}: {
  inlineEdit?: RecipeCardInlineEdit;
  /** The deck's zoom. The bar grows with it — see `textBarScale`. */
  zoom?: number;
  /** The way back from a chapter's own description to the line built from its
      recipes' names. Present only while there is something to go back from; it
      is offered on that one field and nowhere else. */
  introReset?: { derived: string; onReset: () => void };
  /** The Size control: the element the field belongs to, at its own size or
      the book's (lib/pageLooks.tsx). Absent = no Size on this bar. */
  elementSize?: ElementSizeWiring;
}) {
  // Own line / Same line, on Contributor, Source and Category: the book's
  // choice of where that fact prints, kept with its other field switches.
  const fieldSwitches = useFieldSwitches();
  const projectMeta = useProjectMetaStore();
  const [field, setField] = useState<HTMLElement | null>(null);
  const barRef = useRef<HTMLDivElement | null>(null);
  // Focus moving BETWEEN two fields blurs the first before it focuses the
  // second — and a body→heading switch replaces the field outright. Clearing on
  // the blur alone flickers the bar out and back in on both. Held for a frame
  // instead, and cancelled by whatever takes focus next.
  const blurTimer = useRef<number | null>(null);

  useEffect(() => {
    const cancelPendingClear = () => {
      if (blurTimer.current === null) return;
      window.clearTimeout(blurTimer.current);
      blurTimer.current = null;
    };
    const onFocusIn = (event: FocusEvent) => {
      const next = inlineFieldFrom(event.target);
      if (!next) return;
      cancelPendingClear();
      setField(next);
    };
    const onFocusOut = () => {
      cancelPendingClear();
      blurTimer.current = window.setTimeout(() => {
        blurTimer.current = null;
        // Into the bar itself (its size box): the bar stays with the element
        // it was showing, even though that element's field has closed.
        if (barRef.current?.contains(document.activeElement)) return;
        setField(inlineFieldFrom(document.activeElement));
      }, 0);
    };
    // A field may already be open when this mounts (the deck remounts around
    // an edit in progress more often than it looks).
    setField(inlineFieldFrom(document.activeElement));
    document.addEventListener("focusin", onFocusIn);
    document.addEventListener("focusout", onFocusOut);
    return () => {
      cancelPendingClear();
      document.removeEventListener("focusin", onFocusIn);
      document.removeEventListener("focusout", onFocusOut);
    };
  }, []);

  /**
   * A drag across several lines belongs to the other bar.
   *
   * The field it started in blurs on the way out, but not always before the
   * drag ends, so both bars could be up at once over the same three lines —
   * one offering to bold a selection the browser will not let it touch. Two
   * floating bars over one card is the muddle this pair was split up to end.
   */
  const [spansLines, setSpansLines] = useState(false);
  useEffect(() => {
    const read = () => setSpansLines(readLineSelection().length > 1);
    read();
    document.addEventListener("selectionchange", read);
    return () => document.removeEventListener("selectionchange", read);
  }, []);

  // The element the bar is about, by address, so it can be found again after
  // its field closes and is redrawn as text (typing a size into the bar's own
  // box takes the focus, which closes the field).
  // `index` tells apart the copies one element can have on a page (each
  // section heading of a list is the list's headings).
  const addressRef = useRef<{ page: string; element: string; index: number } | null>(null);
  const copiesOf = (page: string, element: string) =>
    Array.from(
      document.querySelectorAll<HTMLElement>(
        `.recipe-page-canvas [data-element-page="${CSS.escape(page)}"][data-element="${CSS.escape(element)}"]`,
      ),
    ).filter((copy) => !copy.closest("[aria-hidden='true'], [data-preview-hidden='true']"));
  const elementByAddress = (): HTMLElement | null => {
    const address = addressRef.current;
    if (!address) return null;
    const copies = copiesOf(address.page, address.element);
    return copies[address.index] ?? copies[0] ?? null;
  };
  // Where the line being edited sat inside its element. Once the field
  // closes (the size box took the focus), the bar stays over that same spot,
  // not over the whole element: anchoring to the ingredients or steps as a
  // block jumped the bar up the page the moment a size was clicked.
  const lineOffsetRef = useRef<{ dx: number; dy: number; width: number; height: number } | null>(null);
  const getAnchorRect = useCallback(
    () => {
      if (!field) return null;
      if (field.isConnected) {
        const rect = field.getBoundingClientRect();
        const block = field.closest("[data-element]")?.getBoundingClientRect();
        lineOffsetRef.current = block
          ? { dx: rect.left - block.left, dy: rect.top - block.top, width: rect.width, height: rect.height }
          : null;
        return rect;
      }
      const block = elementByAddress()?.getBoundingClientRect();
      if (!block) return null;
      const line = lineOffsetRef.current;
      return line ? new DOMRect(block.left + line.dx, block.top + line.dy, line.width, line.height) : block;
    },
    // elementByAddress reads a ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [field],
  );
  // Typing wraps the line onto a second row, which moves everything under it,
  // so the field is watched as well as the viewport.
  useFloatingBarPlacement({
    barRef,
    getAnchorRect,
    observe: field,
    active: Boolean(field),
    dockAboveKeyboard: true,
    keyless: Boolean(
      field && !field.isContentEditable && !(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement),
    ),
  });

  if (!field || spansLines) return null;

  // The element this field is part of: a recipe's ingredients, a cover's
  // title. Every element on every page carries its address.
  const elementNode = field.isConnected
    ? field.closest<HTMLElement>("[data-element][data-element-page]")
    : elementByAddress();
  const elementPage = elementNode?.dataset.elementPage;
  const elementName = elementNode?.dataset.element;
  if (field.isConnected && elementNode && elementPage && elementName) {
    addressRef.current = {
      page: elementPage,
      element: elementName,
      index: Math.max(0, copiesOf(elementPage, elementName).indexOf(elementNode)),
    };
  }
  const sizeGroup =
    elementSize && elementNode && elementPage && elementName ? (
        <SizeDropdown
          partLabel={ELEMENT_LABELS[elementName]}
          // Looked up on every draw, not handed over once: typing in the size
          // box closes the field, and the element is redrawn as text.
          getNode={() =>
            field.isConnected ? field.closest<HTMLElement>("[data-element][data-element-page]") : elementByAddress()
          }
          style={ownPageElements(elementSize.styles, elementPage)?.[elementName]}
          // A recipe page's Default is the size every recipe's part has, and a
          // chapter page's every chapter's (Customize theme's Fine-tune
          // sizes), when one is set.
          defaultStyle={
            elementPage.startsWith("recipe:")
              ? ownPageElements(elementSize.styles, RECIPES_ADDRESS)?.[elementName]
              : elementPage.startsWith("section:")
                ? ownPageElements(elementSize.styles, CHAPTERS_ADDRESS)?.[elementName]
                : undefined
          }
          proMarked={elementSize.proMarked}
          onChange={(size) => elementSize.onChange(elementPage, elementName, size)}
        />
    ) : null;

  // On a phone, wherever the bar offers a size it offers a trash can too:
  // selecting a whole line to delete it is fiddly with a thumb (Amelia,
  // 2026-12-03). It empties the field and closes it, and an emptied line is
  // a deleted one everywhere (a row goes, a book page's line comes back from
  // its "+" menu). Not on a recipe's title, which keeps its name when emptied,
  // nor on words with no field of their own (contents entries, captions).
  const deleteGroup =
    sizeGroup &&
    isDeckMobile() &&
    field.isConnected &&
    (field.isContentEditable || field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) &&
    inlineEdit?.editingTarget?.kind !== "title" ? (
        <button
          type="button"
          className="recipe-page-toolbar__btn recipe-page-toolbar__btn--icon"
          aria-label={ELEMENT_LABELS[elementName ?? ""] ? `Delete ${ELEMENT_LABELS[elementName ?? ""].toLowerCase()}` : "Delete"}
          title="Delete"
          onMouseDown={(event) => {
            event.preventDefault();
            deleteFieldText(field);
          }}
        >
          <TrashIcon size={ICON_SIZE.sm} />
        </button>
    ) : null;

  // A chapter's description is a plain textarea with no formatting to offer, so
  // the bar it gets holds the one thing that is specific to it.
  if (field.classList.contains("recipe-card__chapter-intro")) {
    if (!introReset && !sizeGroup) return null;
    return (
      <TextBar
        barRef={barRef}
        label="Chapter description"
        zoom={zoom}
        items={[
          introReset && {
            key: "intro-reset",
            label: "Chapter description",
            priority: PRIORITY.introReset,
            node: (
              <button
                type="button"
                className="recipe-page-toolbar__btn"
                title={introReset.derived}
                // On mousedown with the default prevented, like every control on
                // this bar: a click would blur the field first and close it.
                onMouseDown={(event) => {
                  event.preventDefault();
                  introReset.onReset();
                }}
              >
                Use recipe names
              </button>
            ),
            menu: [{ label: "Use recipe names" }],
          },
          sizeItem(sizeGroup),
          deleteItem(deleteGroup),
        ]}
      />
    );
  }

  // Only a line has a kind to change. The title, the times, the description and the
  // link are themselves and cannot become headings.
  const target = inlineEdit?.editingTarget ?? null;
  const lineKind =
    target &&
    (target.kind === "ingredient" ||
      target.kind === "step" ||
      target.kind === "ingredientSection" ||
      target.kind === "instructionSection" ||
      target.kind === "noteLine" ||
      target.kind === "noteSection")
      ? target
      : null;
  const isHeading =
    lineKind?.kind === "ingredientSection" ||
    lineKind?.kind === "instructionSection" ||
    lineKind?.kind === "noteSection";
  // Bold and italic are `execCommand` on a rich field. A section heading is a
  // plain textarea, where they have nothing to act on.
  const richText = field.isContentEditable;

  // The title's own switch, in the same place and the same shape as a line's
  // body/heading pair: a lot of titles are imported in capitals.
  const isTitle = target?.kind === "title";

  // Contributor, Source or Category, its value or its label being typed in:
  // where it prints is the book's choice (Amelia, 2026-12-15), under the time
  // and servings or on their line, dropping under it when the line is full.
  const targetField = target?.kind === "field" ? target.field : target?.kind === "label" ? target.label : null;
  const bylineField = (BYLINE_FIELDS as readonly string[]).includes(targetField ?? "") ? (targetField as BylineField) : null;

  if (!lineKind && !richText && !isTitle && !sizeGroup && !bylineField) return null;

  /**
   * Only where there is something to style.
   *
   * These sat in the bar permanently disabled on a section heading, to keep the
   * bar one width on every line: removing them meant pressing H shrank the bar
   * under the cursor that had just pressed it. But a heading is a plain
   * textarea and always will be, so that bought a steady width with two
   * controls that could never do anything on any heading, ever. A control that
   * is never available is not a disabled control, it is a control that does not
   * belong to this field.
   *
   * The bar is centred on the field, so it now narrows evenly around the line
   * rather than sliding off to one side. The description has no line-kind
   * switch either, for the same reason in the other direction: it is not
   * lines and can never become a heading. The notes are lines, as the steps
   * are (lib/noteLines.ts), so a note line has one.
   */
  const styleGroup = richText ? <TextStyleControl /> : null;

  // The list the field is part of, whose markers the list button sets: an
  // ingredient or step line, a section heading in one, or the notes at the
  // foot. Not a cookbook page's notes still under the title: they're one
  // paragraph with the description.
  const list: RecipeList | null = (() => {
    switch (target?.kind) {
      case "ingredient":
      case "ingredientSection":
        return "ingredients";
      case "step":
      case "instructionSection":
        return "steps";
      case "noteLine":
      case "noteSection":
        return "note";
      default:
        return null;
    }
  })();
  const listGroup =
    inlineEdit && list ? (
        <ListControl
          key={list}
          style={inlineEdit.lists?.[list] ?? null}
          fallback={list === "steps" ? "number" : "bullet"}
          onPick={(style) => inlineEdit.onSetList(list, style, readFocusedRichField() ?? undefined)}
        />
    ) : null;

  // A new row under whatever line is being typed in: an ingredient or step,
  // a section title (its first row), or the Ingredients / Steps heading (the
  // list's first row). This is the only Add below for a list that has rows:
  // the card's own hover "+ Add below" pills are gone (Amelia, 2026-11-13),
  // and only an EMPTY list keeps its "+ Add ingredient" prompt on the card. On
  // press, like the card's was: the insert commits the line being typed
  // itself, a section title's new name included, so it's passed as that row's
  // section rather than read back from the recipe.
  const addBelow = (() => {
    if (!inlineEdit || !target) return null;
    switch (target.kind) {
      case "ingredient":
        return () => inlineEdit.onInsertIngredient(target.index + 1);
      case "step":
        return () => inlineEdit.onInsertStep(target.index + 1);
      case "ingredientSection":
        return () => inlineEdit.onInsertIngredient(target.index, inlineEdit.value.trim() || undefined);
      case "instructionSection":
        return () => inlineEdit.onInsertStep(target.index, inlineEdit.value.trim() || undefined);
      case "ingredientsHeading":
        return () => inlineEdit.onInsertIngredient(0);
      case "stepsHeading":
        return () => inlineEdit.onInsertStep(0);
      // A note's section title is a line of its own, so the new line goes
      // under it, as under any note.
      case "noteLine":
      case "noteSection":
        return () => inlineEdit.onInsertNote(target.index + 1);
      case "notesHeading":
        return () => inlineEdit.onInsertNote(0);
      default:
        return null;
    }
  })();

  return (
    <TextBar
      barRef={barRef}
      label="Text formatting"
      zoom={zoom}
      items={[
        lineKind &&
          inlineEdit && {
            key: "line-type",
            label: "Line type",
            priority: PRIORITY.lineType,
            node: (
              <LineKindSelect
                isHeading={isHeading}
                onPick={(kind) => inlineEdit.onSetLineKind(lineKind, kind, readFocusedRichField() ?? undefined)}
              />
            ),
            menu: [{ label: "Line type", detail: isHeading ? "Heading" : "Body" }],
          },
        // The size beside the line's kind (Body / Heading): both say what the
        // text is set as, so they sit together, ahead of bold and italic.
        sizeItem(sizeGroup),
        bylineField && {
            key: "same-line",
            label: "Line",
            priority: PRIORITY.sameLine,
            node: (
              <>
                {/* Pressed, like All caps: the fill says which. */}
                {([false, true] as const).map((on) => {
                  const pressed = onSameLine(fieldSwitches, bylineField) === on;
                  return (
                    <button
                      key={on ? "same" : "own"}
                      type="button"
                      className={`recipe-page-toolbar__btn ${pressed ? "is-active" : ""}`}
                      aria-pressed={pressed}
                      title={on ? "On the same line as the cook time and servings" : "On a line of its own"}
                      onMouseDown={(event) => {
                        event.preventDefault();
                        if (!pressed)
                          projectMeta.setFieldShown(sameLineSwitch(bylineField), on, Boolean(projectMeta.meta.cookbookMode));
                      }}
                    >
                      {on ? "Same line" : "Own line"}
                    </button>
                  );
                })}
              </>
            ),
            menu: [{ label: "Own line" }, { label: "Same line", button: 1 }],
          },
        isTitle &&
          inlineEdit && {
            key: "title-case",
            label: "Title case",
            priority: PRIORITY.titleCase,
            node: (
              <>
                {/* Rewrites the text rather than styling it: Title Case can't be
                    drawn from capitals (CSS `capitalize` raises "and" and "of" too),
                    and a rewrite prints the way it reads here and saves like any
                    other edit to the title. */}
                <button
                  type="button"
                  className={`recipe-page-toolbar__btn recipe-page-toolbar__btn--icon ${
                    isAllCaps(inlineEdit.value) ? "is-active" : ""
                  }`}
                  aria-label="All caps"
                  aria-pressed={isAllCaps(inlineEdit.value)}
                  title="All caps"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    inlineEdit.onValueChange(toAllCaps(inlineEdit.value));
                  }}
                >
                  <span className="recipe-card__line-kind-glyph" aria-hidden>AA</span>
                </button>
                <button
                  type="button"
                  className={`recipe-page-toolbar__btn recipe-page-toolbar__btn--icon ${
                    isTitleCase(inlineEdit.value) ? "is-active" : ""
                  }`}
                  aria-label="Title case"
                  aria-pressed={isTitleCase(inlineEdit.value)}
                  title="Title case"
                  onMouseDown={(event) => {
                    event.preventDefault();
                    inlineEdit.onValueChange(toTitleCase(inlineEdit.value));
                  }}
                >
                  <span className="recipe-card__line-kind-glyph" aria-hidden>Aa</span>
                </button>
              </>
            ),
            menu: [
              { icon: <span className="recipe-card__line-kind-glyph" aria-hidden>AA</span> },
              { icon: <span className="recipe-card__line-kind-glyph" aria-hidden>Aa</span>, button: 1 },
            ],
          },
        styleGroup && {
          key: "style",
          label: "Text style",
          priority: PRIORITY.style,
          node: styleGroup,
          menu: [
            { label: "Bold", icon: <BoldGlyph /> },
            { label: "Italic", icon: <ItalicGlyph />, button: 1 },
          ],
        },
        listGroup && {
          key: "list",
          label: "List",
          priority: PRIORITY.list,
          node: listGroup,
          // The list's own name, as its button says it now ("Bulleted list").
          menu: [{}, { label: "List style", button: 1 }],
        },
        addBelow && {
          key: "add-below",
          label: "Add below",
          priority: PRIORITY.addBelow,
          className: "recipe-text-toolbar__add-below",
          node: (
            <button
              type="button"
              className="recipe-page-toolbar__btn"
              onMouseDown={(event) => {
                event.preventDefault();
                addBelow();
              }}
            >
              <PlusIcon size={ICON_SIZE.sm} />
              Add below
            </button>
          ),
          menu: [{ label: "Add below", icon: <PlusIcon size={ICON_SIZE.sm} /> }],
        },
        deleteItem(deleteGroup),
      ]}
    />
  );
}

/**
 * Which controls stay on the bar longest when it runs out of room: the
 * higher, the longer. The lowest goes into More first.
 *
 * What the text IS (its size, and body or heading) comes first: it is what
 * the bar is opened for most, the contents' and captions' only reason to have
 * a bar at all, and the controls that open lists of their own. Then how the
 * words look (title case, bold, italic), then the list's markers, then the
 * actions that change the recipe rather than the line's look (Add below,
 * Delete), which still work the same from More.
 */
const PRIORITY = {
  size: 8,
  lineType: 7,
  sameLine: 7,
  introReset: 6,
  titleCase: 5,
  style: 4,
  list: 3,
  addBelow: 2,
  delete: 1,
} as const;

function sizeItem(node: ReactNode): TextBarItem | null {
  if (!node) return null;
  return {
    key: "size",
    label: "Text size",
    priority: PRIORITY.size,
    node,
    menu: [{ label: "Text size", detailFrom: ".recipe-text-toolbar__size-value" }],
  };
}

function deleteItem(node: ReactNode): TextBarItem | null {
  if (!node) return null;
  return {
    key: "delete",
    label: "Delete",
    priority: PRIORITY.delete,
    node,
    menu: [{ label: "Delete", icon: <TrashIcon size={ICON_SIZE.sm} />, danger: true }],
  };
}

/** A row in the bar's More menu. Pressing it presses one of its group's own
    buttons (`button`, 0 by default), so it does exactly what that button
    does on the bar, and a list that button opens opens beside More. */
interface TextBarRow {
  /** Defaults to the button's own name, so a row whose button renames
      itself ("Bulleted list", "Numbered list") says what it says now. */
  label?: string;
  icon?: ReactNode;
  /** A value shown after the label: given, or read from the group. */
  detail?: string;
  detailFrom?: string;
  button?: number;
  danger?: boolean;
}

interface TextBarItem {
  key: string;
  /** The group's name for screen readers. */
  label: string;
  priority: number;
  className?: string;
  node: ReactNode;
  menu: TextBarRow[];
}

/**
 * The text bar's frame: one row of groups that never scrolls sideways and
 * never runs off the screen. When its groups don't all fit, the
 * lowest-priority ones (PRIORITY) go into a More menu at the end of the bar,
 * as many as it takes, the way the page toolbar's do (PageToolbar). The room
 * is what is on screen (the visual viewport, so a pinch-zoomed phone counts
 * the part it is showing), at the bar's own scale, so the bar keeps fitting
 * as the window narrows, the page is zoomed or the browser is.
 *
 * A group in More stays mounted, parked invisibly where the More button is
 * (print.css, `[data-overflowed]`): the size and line-type lists open from
 * their own button's rect, so opened from the menu they open beside More.
 */
function TextBar({
  barRef,
  label,
  zoom,
  items: maybeItems,
}: {
  barRef: RefObject<HTMLDivElement | null>;
  label: string;
  zoom: number;
  items: Array<TextBarItem | null | false | undefined | 0 | "">;
}) {
  const items = maybeItems.filter((item): item is TextBarItem => Boolean(item));
  const moreGroupRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const [collapsedCount, setCollapsedCount] = useState(0);
  const [menuAt, setMenuAt] = useState<MenuAnchor | null>(null);
  // Ties go to the one further along the bar.
  const collapseOrder = items
    .map((item, index) => ({ item, index }))
    .sort((a, b) => a.item.priority - b.item.priority || b.index - a.index)
    .map(({ item }) => item.key);
  const collapsed = new Set(collapseOrder.slice(0, collapsedCount));
  const shape = items.map((item) => item.key).join(" ");

  const measure = () => {
    const bar = barRef.current;
    if (!bar) return;
    // The bar's own scale (`textBarScale`, none when docked): widths are
    // read unscaled, so the room is too.
    const scale = bar.offsetWidth > 0 ? bar.getBoundingClientRect().width / bar.offsetWidth || 1 : 1;
    const viewWidth = Math.min(window.innerWidth, window.visualViewport?.width ?? Infinity);
    const room = (viewWidth - 2 * BAR_MARGIN) / scale;
    bar.setAttribute("data-measuring", "");
    const style = getComputedStyle(bar);
    const available = room - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const widths = new Map<string, number>();
    let total = 0;
    for (const group of Array.from(bar.querySelectorAll<HTMLElement>(":scope > [data-text-bar-item]"))) {
      const width = group.offsetWidth;
      widths.set(group.dataset.textBarItem ?? "", width);
      total += width;
    }
    const moreWidth = moreGroupRef.current?.offsetWidth ?? 0;
    bar.removeAttribute("data-measuring");
    let count = 0;
    if (total > available + 0.5) {
      let need = total + moreWidth;
      while (count < collapseOrder.length && need > available + 0.5) {
        need -= widths.get(collapseOrder[count]) ?? 0;
        count += 1;
      }
    }
    setCollapsedCount(count);
  };
  const measureRef = useRef(measure);
  measureRef.current = measure;
  // Every render: what is on the bar changes with the line being edited. It
  // settles at once, the second pass measuring the same widths.
  useLayoutEffect(() => measureRef.current());
  useEffect(() => {
    const remeasure = () => measureRef.current();
    window.addEventListener("resize", remeasure);
    window.visualViewport?.addEventListener("resize", remeasure);
    return () => {
      window.removeEventListener("resize", remeasure);
      window.visualViewport?.removeEventListener("resize", remeasure);
    };
  }, []);
  // A different set of controls is a different bar: its menu closes.
  useEffect(() => setMenuAt(null), [shape]);

  const press = (key: string, row: TextBarRow) => {
    setMenuAt(null);
    const button = barRef.current
      ?.querySelector(`:scope > [data-text-bar-item="${CSS.escape(key)}"]`)
      ?.querySelectorAll<HTMLButtonElement>("button")[row.button ?? 0];
    button?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, cancelable: true, view: window }));
  };

  const menuItems = items.filter((item) => collapsed.has(item.key));

  return createPortal(
    <div
      ref={barRef}
      className="recipe-page-toolbar recipe-text-toolbar no-print"
      style={{ "--rp-text-bar-scale": textBarScale(zoom) } as CSSProperties}
      role="toolbar"
      aria-label={label}
      // The buttons each do this for themselves; the bar's own padding needs it
      // too, or a press that lands between two of them commits the edit.
      onMouseDown={keepFieldFocus}
    >
      {items.map((item) => (
        <div
          key={item.key}
          className={`recipe-page-toolbar__group ${item.className ?? ""}`}
          role="group"
          aria-label={item.label}
          data-text-bar-item={item.key}
          data-overflowed={collapsed.has(item.key) ? "" : undefined}
          aria-hidden={collapsed.has(item.key) ? true : undefined}
        >
          {item.node}
        </div>
      ))}
      {/* Always rendered so its width is known before it is needed; shown only
          when something is in it. */}
      <div ref={moreGroupRef} className="recipe-page-toolbar__group recipe-page-toolbar__more" hidden={menuItems.length === 0}>
        <button
          ref={moreRef}
          type="button"
          className={`recipe-page-toolbar__btn recipe-page-toolbar__btn--icon ${menuAt ? "is-active" : ""}`}
          aria-haspopup="menu"
          aria-expanded={menuAt ? true : undefined}
          aria-label="More"
          title="More"
          onMouseDown={(event) => {
            event.preventDefault();
            if (menuAt) {
              setMenuAt(null);
              return;
            }
            const rect = event.currentTarget.getBoundingClientRect();
            setMenuAt({ x: rect.right, y: rect.bottom + 4, above: rect.top - 4 });
          }}
        >
          <MoreVerticalIcon size={ICON_SIZE.md} />
        </button>
      </div>
      {menuAt && menuItems.length > 0 && (
        <TextBarMenu
          anchor={menuAt}
          triggerRef={moreRef}
          barRef={barRef}
          items={menuItems}
          onPress={press}
          onClose={() => setMenuAt(null)}
        />
      )}
    </div>,
    document.body,
  );
}

/** The space kept between the bar and the screen's edges (useFloatingBarPlacement's MARGIN). */
const BAR_MARGIN = 8;

function TextBarMenu({
  anchor,
  triggerRef,
  barRef,
  items,
  onPress,
  onClose,
}: {
  anchor: MenuAnchor;
  triggerRef: RefObject<HTMLButtonElement | null>;
  barRef: RefObject<HTMLDivElement | null>;
  items: TextBarItem[];
  onPress: (key: string, row: TextBarRow) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Right-aligned under More (over it, above a phone's keyboard), on screen.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    node.style.left = `${Math.max(8, Math.min(anchor.x - rect.width, window.innerWidth - rect.width - 8))}px`;
    node.style.top = `${menuTop(anchor, rect.height)}px`;
  }, [anchor]);
  useMenuDismiss([ref, triggerRef], onClose);
  // The rows read their parked buttons as they are now: a toggle's state, a
  // button's current name, the size it shows.
  const groupOf = (key: string) =>
    barRef.current?.querySelector<HTMLElement>(`:scope > [data-text-bar-item="${CSS.escape(key)}"]`) ?? null;
  return createPortal(
    <div
      ref={ref}
      className="cp-menu rail-tile-menu add-line-menu text-bar-more-menu no-print"
      role="menu"
      aria-label="More"
      style={{ top: anchor.y, left: anchor.x }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {items.flatMap((item) =>
        item.menu.map((row, index) => {
          const group = groupOf(item.key);
          const button = group?.querySelectorAll<HTMLButtonElement>("button")[row.button ?? 0];
          const pressed = button?.getAttribute("aria-pressed");
          const detail = row.detail ?? (row.detailFrom ? group?.querySelector(row.detailFrom)?.textContent : undefined);
          const text = row.label ?? button?.getAttribute("aria-label") ?? button?.textContent ?? "";
          return (
            <button
              key={`${item.key}-${index}`}
              type="button"
              role={pressed != null ? "menuitemcheckbox" : "menuitem"}
              aria-checked={pressed != null ? pressed === "true" : undefined}
              className={`cp-menu__item text-bar-more-menu__item ${row.danger ? "cp-menu__item--danger" : ""} ${
                pressed === "true" ? "is-active" : ""
              }`}
              onMouseDown={(event) => {
                event.preventDefault();
                onPress(item.key, row);
              }}
            >
              <span className="text-bar-more-menu__icon" aria-hidden>
                {row.icon}
              </span>
              <span>{text}</span>
              {detail && <span className="text-bar-more-menu__detail">{detail}</span>}
            </button>
          );
        }),
      )}
    </div>,
    document.body,
  );
}

export interface ElementSizeWiring {
  styles: PageLooks | undefined;
  /** `undefined` = back to the book's size. */
  onChange: (page: string, element: string, size: number | undefined) => void;
  proMarked: boolean;
}

/** Presses on the bar don't take focus from the field being edited, so the
    edit isn't ended by them. The size box is the one exception: it has to
    take focus to be typed in. */
function keepFieldFocus(event: ReactMouseEvent) {
  if ((event.target as HTMLElement).closest("input")) return;
  event.preventDefault();
}

/** Empties the field being edited and closes it, which commits it empty.
    Through the browser's own editing (select all, delete), so a rich field
    and a controlled textarea both see a real input event; the commit is an
    ordinary edit, so the page's Undo brings the words back. */
function deleteFieldText(field: HTMLElement) {
  if (field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) field.select();
  else document.execCommand("selectAll");
  document.execCommand("delete");
  field.blur();
}

/** Text that labels or prompts rather than being the element's words: a
    list's "Steps" heading, a step's number, "+ Add below", a fact's label. */
const NOT_MAIN_TEXT = "button, [data-field-prompt], [class*='__label'], [class*='add-line'], [class*='step-number']";

/**
 * The printed size, in points, of the text most of an element is written in:
 * an ingredients list's lines rather than its heading, a step's words rather
 * than its number. That's the size the cook is choosing; everything else in
 * the element keeps its size relative to it. Measured by characters, so a
 * heading that a theme sets bigger than the lines doesn't stand in for them.
 */
function printedPoints(node: HTMLElement): number {
  const chars = new Map<number, number>();
  const count = (el: Element, length: number) => {
    const size = parseFloat(getComputedStyle(el).fontSize);
    if (Number.isFinite(size) && length > 0) chars.set(size, (chars.get(size) ?? 0) + length);
  };
  // A line being typed in is a field, whose words are its value.
  // Only this element's own words: a list's headings are an element of
  // their own inside it, with a size of their own.
  const own = (el: Element) => el.closest("[data-element]") === node || el === node;
  const fields = node.matches("textarea, input") ? [node] : Array.from(node.querySelectorAll("textarea, input"));
  for (const field of fields) if (own(field)) count(field, (field as HTMLTextAreaElement).value.trim().length);
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  for (let text = walker.nextNode(); text; text = walker.nextNode()) {
    const parent = text.parentElement;
    const length = text.textContent?.trim().length ?? 0;
    if (!parent || !length || !own(parent) || parent.closest(NOT_MAIN_TEXT)) continue;
    count(parent, length);
  }
  let px = 0;
  let most = 0;
  chars.forEach((length, size) => {
    if (length > most || (length === most && size > px)) {
      most = length;
      px = size;
    }
  });
  if (px === 0) px = parseFloat(getComputedStyle(node).fontSize) || 0;
  // CSS px are 1/96in, points 1/72in. The deck is scaled with a transform,
  // which computed sizes don't see, so this is the size on paper.
  return px * 0.75;
}

function roundHalf(points: number): number {
  return Math.round(points * 2) / 2;
}

/** What each element is called on the size control. Every element a page
    marks (lib/pageLooks.tsx) is named here; one that isn't shows no label. */
const ELEMENT_LABELS: Record<string, string> = {
  title: "Title",
  notes: "Notes",
  "facts-values": "Time and servings",
  "facts-labels": "Time and servings labels",
  "byline-values": "Contributor and source",
  "byline-labels": "Contributor and source labels",
  source: "Source",
  ingredients: "Ingredients",
  steps: "Steps",
  "ingredients-headings": "Ingredients headings",
  "steps-headings": "Steps headings",
  subtitle: "Subtitle",
  intro: "Description",
  caption: "Caption",
  kicker: "Label",
  entries: "Contents",
  "cover-kicker": "Subtitle",
  "cover-title": "Title",
  "cover-byline": "Author",
  "cover-edition": "Edition",
  "dedication-heading": "Heading",
  "dedication-text": "Message",
  "dedication-signature": "Signature",
  "back-blurb": "Message",
  "back-credit": "Credit",
};

/** The sizes the list offers, as multiples of the element's Default: as many
    steps down as up, each pair the same distance apart (a fifth smaller is a
    quarter bigger), so a part that starts small isn't offered nine sizes up
    and two down, as a list of fixed points sizes did. Any size between the
    limits can still be typed. */
const SIZE_STEPS = [0.5, 0.67, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 2];

/**
 * This element's text size, the way a design app sets one: a box showing the
 * size in points, which takes a typed size, and a chevron opening a list of
 * sizes. The list marks the current size with a check and the element's
 * Default (what it is with no size of its own: the book's Text size for it)
 * with the word Default; picking Default puts the element back to following
 * the book.
 *
 * Points because that's what a printed size is measured in, the number Word
 * and Google Docs show. Stored as a multiple of the book's Text size
 * (`partScale`, lib/pageLooks.tsx), so Text size still moves a part with a
 * size of its own, and everything inside the element (a step's number) grows
 * with its main text. A list's headings are sized apart (lib/pageLooks.tsx).
 */
export function SizeDropdown({
  partLabel,
  partHeading = true,
  getNode,
  defaultStyle,
  style,
  maxScale = MAX_TEXT_SIZE,
  proMarked,
  onChange,
}: {
  /** What the size applies to ("Steps", "Title"), said at the top of the list:
      the size is the whole part's, not just the line being typed in. */
  partLabel?: string;
  /** Say `partLabel` at the top of the list. Off where the part is already
      named beside the dropdown (Customize theme's Fine-tune sizes). */
  partHeading?: boolean;
  getNode: () => HTMLElement | null;
  /** The style that sets this element's size when it has none of its own,
      where that isn't simply what it inherits from around it: the part's
      size for every recipe, or every chapter. */
  defaultStyle?: ElementStyle;
  /** The element's own style, whose size this sets. */
  style: ElementStyle | undefined;
  /** The biggest it can go, as a multiple of the book's Text size, where a
      part has less room than MAX_TEXT_SIZE (the page footer's). */
  maxScale?: number;
  proMarked: boolean;
  onChange: (size: number | undefined) => void;
}) {
  // The element as drawn: its biggest text, and the multiple of the book's
  // Text size it's drawn at. Their ratio is its size at 1x, which stays true
  // while a change is still on its way to the page. The book's Text size is
  // on the page (`--recipe-book-font-scale`); a part's size is its own, the
  // one set for every recipe or chapter, or else the book's (a list's
  // headings carry a part scale of 1, so they don't take the list's).
  const node = getNode();
  const numberVar = (el: Element | null | undefined, name: string) =>
    el ? parseFloat(getComputedStyle(el).getPropertyValue(name)) || undefined : undefined;
  const bookScale = numberVar(node, "--recipe-book-font-scale") ?? 1;
  const own = partScaleOf(style, bookScale);
  const defaultPart = partScaleOf(defaultStyle, bookScale) ?? numberVar(node, "--recipe-part-scale") ?? 1;
  const drawnPart = own ?? defaultPart;
  const unitPoints = node ? printedPoints(node) / drawnPart : 0;
  const shownPoints = roundHalf(unitPoints * drawnPart);
  const defaultPoints = roundHalf(unitPoints * defaultPart);
  const minPoints = roundHalf(unitPoints * MIN_TEXT_SIZE);
  const maxPoints = roundHalf(unitPoints * maxScale);

  const [draft, setDraft] = useState<string | null>(null);
  const [openAt, setOpenAt] = useState<MenuAnchor | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  const setPoints = (points: number) => {
    if (!Number.isFinite(points) || unitPoints <= 0) return;
    // The Default size is following the book, not a size of its own.
    if (roundHalf(points) === defaultPoints) {
      onChange(undefined);
      return;
    }
    const scale = Math.min(maxScale, Math.max(MIN_TEXT_SIZE, points / unitPoints));
    onChange(Math.round(scale * 1000) / 1000);
  };
  const commitDraft = () => {
    if (draft === null) return;
    const typed = parseFloat(draft.replace(",", "."));
    setDraft(null);
    if (Number.isFinite(typed) && roundHalf(typed) !== shownPoints) setPoints(roundHalf(typed));
  };

  const sizes = Array.from(
    new Set([
      ...SIZE_STEPS.map((step) => roundHalf(defaultPoints * step)).filter((points) => points >= minPoints && points <= maxPoints),
      defaultPoints,
      shownPoints,
    ]),
  ).sort((a, b) => a - b);

  // While the list is open, typing a size types it here, not into the line
  // the cook is editing: the line keeps the focus (so the bar stays exactly
  // as it was), and its keys are taken before they reach it. Enter applies a
  // typed size, Escape closes the list without ending the edit.
  const open = Boolean(openAt);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const applyDraftRef = useRef(commitDraft);
  applyDraftRef.current = commitDraft;
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      const typed = draftRef.current;
      if (/^[0-9.,]$/.test(event.key) && !event.metaKey && !event.ctrlKey && !event.altKey) {
        setDraft((typed ?? "") + event.key);
      } else if (event.key === "Backspace" && typed !== null) {
        setDraft(typed.slice(0, -1));
      } else if (event.key === "Enter") {
        if (typed) applyDraftRef.current();
        setOpenAt(null);
      } else if (event.key === "Escape") {
        setDraft(null);
        setOpenAt(null);
      } else {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
    };
    // Text that arrives without a key press (a phone keyboard, dictation,
    // autofill) is input, not keydown: taken the same way, so nothing typed
    // while the list is open ever lands in the recipe.
    const onInput = (event: InputEvent) => {
      if (!event.inputType.startsWith("insert") && !event.inputType.startsWith("delete")) return;
      event.preventDefault();
      event.stopPropagation();
      const digits = (event.data ?? "").replace(/[^0-9.,]/g, "");
      if (event.inputType.startsWith("delete")) setDraft((current) => (current === null ? null : current.slice(0, -1)));
      else if (digits) setDraft((current) => (current ?? "") + digits);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("beforeinput", onInput, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("beforeinput", onInput, true);
    };
  }, [open]);

  const toggle = (event: ReactMouseEvent<HTMLButtonElement>) => {
    // Never takes the focus: the line being edited keeps it, so nothing
    // else on the bar changes when the list opens.
    event.preventDefault();
    setDraft(null);
    if (openAt) {
      setOpenAt(null);
      return;
    }
    const box = event.currentTarget.getBoundingClientRect();
    setOpenAt({ x: box.left, y: box.bottom + 4, above: box.top - 4 });
  };

  return (
    <>
      {/* The dropdown and its crown are one control, so wherever it is laid
          out (a row spreading its children apart, in Customize theme) the
          crown stays beside the size it marks. */}
      <span className="recipe-text-toolbar__size-control">
        {/* One control, opened by one press anywhere on it: the number and the
            chevron are the same button. */}
        <button
          ref={triggerRef}
          type="button"
          className="recipe-text-toolbar__size"
          aria-haspopup="menu"
          aria-expanded={openAt ? true : undefined}
          aria-label={`${partLabel ? `${partLabel} text size` : "Text size"}: ${shownPoints} points`}
          title="Text size"
          onMouseDown={toggle}
          onKeyDown={(event) => {
            // Reached by keyboard (the field closed on the way here), Enter or
            // Space opens it too.
            if ((event.key === "Enter" || event.key === " ") && !openAt) {
              event.preventDefault();
              const box = event.currentTarget.getBoundingClientRect();
              setOpenAt({ x: box.left, y: box.bottom + 4, above: box.top - 4 });
            }
          }}
        >
          <span className={`recipe-text-toolbar__size-value ${draft !== null ? "is-typing" : ""}`}>
            {draft ?? String(shownPoints)}
          </span>
          <ChevronDownIcon size={ICON_SIZE.xs} aria-hidden />
        </button>
        {proMarked && own !== undefined && own !== DEFAULT_FONT_SCALE && (
          <ProBadge variant="inline" label={false} tooltip="This text size is Pro" />
        )}
      </span>
      {openAt && (
        <SizeMenu
          anchor={openAt}
          triggerRef={triggerRef}
          partLabel={partLabel}
          partHeading={partHeading}
          sizes={sizes}
          current={shownPoints}
          defaultPoints={defaultPoints}
          freePoints={proMarked ? [defaultPoints, roundHalf(unitPoints)] : null}
          onPick={(points) => {
            setOpenAt(null);
            setDraft(null);
            setPoints(points);
          }}
          onClose={() => setOpenAt(null)}
        />
      )}
    </>
  );
}

function SizeMenu({
  anchor,
  triggerRef,
  partLabel,
  partHeading,
  sizes,
  current,
  defaultPoints,
  freePoints,
  onPick,
  onClose,
}: {
  anchor: MenuAnchor;
  triggerRef: RefObject<HTMLButtonElement | null>;
  partLabel?: string;
  partHeading: boolean;
  sizes: number[];
  current: number;
  defaultPoints: number;
  /** On a free recipe card: the sizes that cost nothing (Default, and the
      theme's Normal). Every other size is crowned, so the list says so
      before one is picked, not only the closed control after (Amelia,
      2026-11-19). Null where sizes aren't Pro. */
  freePoints: number[] | null;
  onPick: (points: number) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    node.style.left = `${Math.max(8, Math.min(anchor.x, window.innerWidth - rect.width - 8))}px`;
    node.style.top = `${menuTop(anchor, rect.height)}px`;
    // Opens on the size in use, not at the top of a long list.
    node.querySelector<HTMLElement>("[aria-checked='true']")?.scrollIntoView({ block: "center" });
  }, [anchor]);
  useMenuDismiss([ref, triggerRef], onClose);
  return createPortal(
    <div
      ref={ref}
      className="cp-menu rail-tile-menu add-line-menu text-size-menu no-print"
      role="menu"
      aria-label={partLabel ? `${partLabel} text size` : "Text size"}
      style={{ top: anchor.y, left: anchor.x }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {/* Which part these sizes are for, held at the top while the sizes
          scroll under it. */}
      {partLabel && partHeading && (
        <p className="text-size-menu__part" aria-hidden>
          {partLabel}
        </p>
      )}
      {sizes.map((points) => {
        const active = points === current;
        return (
          <button
            key={points}
            type="button"
            role="menuitemradio"
            aria-checked={active}
            className={`cp-menu__item text-size-menu__item ${active ? "is-active" : ""}`}
            onMouseDown={(event) => {
              event.preventDefault();
              onPick(points);
            }}
          >
            <span className="text-size-menu__check" aria-hidden>
              {active && <CheckIcon size={ICON_SIZE.sm} />}
            </span>
            <span className="text-size-menu__points">{points}</span>
            {points === defaultPoints && <span className="text-size-menu__default">Default</span>}
            {freePoints && !freePoints.includes(points) && (
              <ProBadge variant="inline" label={false} tooltip="This text size is Pro" className="text-size-menu__crown" />
            )}
          </button>
        );
      })}
    </div>,
    document.body,
  );
}

/**
 * Body or heading, as a dropdown naming what the line is now ("Body ⌄"), the
 * way a document editor's text-style menu does. It was a pair of glyph
 * buttons, H and Aa, which said nothing until hovered.
 *
 * Everything here acts on `mousedown` with the default prevented, like the
 * rest of the bar: a click would blur the field first and end the edit.
 */
function LineKindSelect({
  isHeading,
  onPick,
}: {
  isHeading: boolean;
  onPick: (kind: "body" | "heading") => void;
}) {
  const [openAt, setOpenAt] = useState<MenuAnchor | null>(null);
  // Part of the menu as far as closing goes: a press on it is not "outside",
  // or that press closed the menu and then, as the same press, opened it again.
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const label = isHeading ? "Heading" : "Body";
  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className="recipe-page-toolbar__btn recipe-text-toolbar__select"
        aria-haspopup="menu"
        aria-expanded={openAt ? true : undefined}
        aria-label={`Line type: ${label}`}
        onMouseDown={(event) => {
          event.preventDefault();
          if (openAt) {
            setOpenAt(null);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setOpenAt({ x: rect.left, y: rect.bottom + 4, above: rect.top - 4 });
        }}
      >
        <span>{label}</span>
        <ChevronDownIcon size={ICON_SIZE.xs} aria-hidden />
      </button>
      {openAt && (
        <LineKindMenu
          anchor={openAt}
          triggerRef={triggerRef}
          isHeading={isHeading}
          onPick={(kind) => {
            setOpenAt(null);
            if ((kind === "heading") !== isHeading) onPick(kind);
          }}
          onClose={() => setOpenAt(null)}
        />
      )}
    </>
  );
}

function LineKindMenu({
  anchor,
  triggerRef,
  isHeading,
  onPick,
  onClose,
}: {
  anchor: MenuAnchor;
  triggerRef: RefObject<HTMLButtonElement | null>;
  isHeading: boolean;
  onPick: (kind: "body" | "heading") => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  // Each row is set in the card's own type for that kind of line, read off
  // the card being edited, so "Heading" looks like this card's headings.
  const [looks] = useState(() => cardLooks());
  // Opens under its button, and comes back inside the window near an edge.
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    node.style.left = `${Math.max(8, Math.min(anchor.x, window.innerWidth - rect.width - 8))}px`;
    node.style.top = `${menuTop(anchor, rect.height)}px`;
  }, [anchor]);
  useMenuDismiss([ref, triggerRef], onClose);
  const item = (kind: "body" | "heading", text: string) => {
    const active = (kind === "heading") === isHeading;
    return (
      <button
        type="button"
        role="menuitemradio"
        aria-checked={active}
        className={`cp-menu__item line-kind-menu__item line-kind-menu__item--${kind} ${active ? "is-active" : ""}`}
        style={looks[kind]}
        onMouseDown={(event) => {
          event.preventDefault();
          onPick(kind);
        }}
      >
        {text}
      </button>
    );
  };
  return createPortal(
    <div
      ref={ref}
      className="cp-menu rail-tile-menu add-line-menu line-kind-menu no-print"
      role="menu"
      aria-label="Line type"
      style={{ top: anchor.y, left: anchor.x }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {item("body", "Body")}
      {item("heading", "Heading")}
    </div>,
    document.body,
  );
}

const LIST_NAMES: Record<ListStyle, string> = { bullet: "Bulleted list", number: "Numbered list" };

function ListGlyph({ style }: { style: ListStyle }) {
  return style === "number" ? <NumberListIcon size={ICON_SIZE.md} /> : <BulletListIcon size={ICON_SIZE.md} />;
}

/**
 * A list's markers, the way a document editor's list button works: the
 * button turns them on and off, and its arrow picks bullets or numbers.
 * Turned back on, it's the last kind picked here, else the list's own
 * (`fallback`: numbers for steps, bullets otherwise).
 */
function ListControl({
  style,
  fallback,
  onPick,
}: {
  style: ListStyle | null;
  fallback: ListStyle;
  onPick: (style: ListStyle | null) => void;
}) {
  const [openAt, setOpenAt] = useState<MenuAnchor | null>(null);
  const [last, setLast] = useState<ListStyle>(style ?? fallback);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const shown = style ?? last;
  const pick = (next: ListStyle | null) => {
    if (next) setLast(next);
    onPick(next);
  };
  return (
    <>
      <button
        type="button"
        className={`recipe-page-toolbar__btn recipe-page-toolbar__btn--icon ${style ? "is-active" : ""}`}
        aria-label={LIST_NAMES[shown]}
        aria-pressed={Boolean(style)}
        title={LIST_NAMES[shown]}
        onMouseDown={(event) => {
          event.preventDefault();
          pick(style ? null : last);
        }}
      >
        <ListGlyph style={shown} />
      </button>
      <button
        ref={triggerRef}
        type="button"
        className="recipe-page-toolbar__btn recipe-text-toolbar__list-kind"
        aria-haspopup="menu"
        aria-expanded={openAt ? true : undefined}
        aria-label="List style"
        title="List style"
        onMouseDown={(event) => {
          event.preventDefault();
          if (openAt) {
            setOpenAt(null);
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          setOpenAt({ x: rect.left, y: rect.bottom + 4, above: rect.top - 4 });
        }}
      >
        <ChevronDownIcon size={ICON_SIZE.xs} aria-hidden />
      </button>
      {openAt && (
        <ListMenu
          anchor={openAt}
          triggerRef={triggerRef}
          style={style}
          onPick={(next) => {
            setOpenAt(null);
            if (next !== style) pick(next);
          }}
          onClose={() => setOpenAt(null)}
        />
      )}
    </>
  );
}

function ListMenu({
  anchor,
  triggerRef,
  style,
  onPick,
  onClose,
}: {
  anchor: MenuAnchor;
  triggerRef: RefObject<HTMLButtonElement | null>;
  style: ListStyle | null;
  onPick: (style: ListStyle) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const rect = node.getBoundingClientRect();
    node.style.left = `${Math.max(8, Math.min(anchor.x, window.innerWidth - rect.width - 8))}px`;
    node.style.top = `${menuTop(anchor, rect.height)}px`;
  }, [anchor]);
  useMenuDismiss([ref, triggerRef], onClose);
  return createPortal(
    <div
      ref={ref}
      className="cp-menu rail-tile-menu add-line-menu list-style-menu no-print"
      role="menu"
      aria-label="List style"
      style={{ top: anchor.y, left: anchor.x }}
      onMouseDown={(event) => event.preventDefault()}
    >
      {(["bullet", "number"] as const).map((kind) => (
        <button
          key={kind}
          type="button"
          role="menuitemradio"
          aria-checked={style === kind}
          aria-label={LIST_NAMES[kind]}
          className={`cp-menu__item list-style-menu__item ${style === kind ? "is-active" : ""}`}
          onMouseDown={(event) => {
            event.preventDefault();
            onPick(kind);
          }}
        >
          {/* The glyph says which it is (Amelia, 2026-12-05); its name is
              for screen readers and the hover title. */}
          <ListGlyph style={kind} />
        </button>
      ))}
    </div>,
    document.body,
  );
}

/**
 * The card's own type for a body line and a section heading: family, weight,
 * slant, case and spacing, read from the card that has the caret (its section
 * heading, or failing that its "Ingredients" label, and its first line). Not
 * the size: the card is drawn small to fit, and the menu is read at the app's
 * size.
 */
function cardLooks(): Record<"body" | "heading", CSSProperties | undefined> {
  const card = document.activeElement?.closest(".recipe-card") ?? null;
  const look = (el: Element | null | undefined): CSSProperties | undefined => {
    if (!el) return undefined;
    const style = getComputedStyle(el);
    return {
      fontFamily: style.fontFamily,
      fontWeight: style.fontWeight,
      fontStyle: style.fontStyle,
      textTransform: style.textTransform as CSSProperties["textTransform"],
      letterSpacing: style.letterSpacing,
    };
  };
  return {
    body: look(card?.querySelector(".recipe-card__editable-line")),
    heading: look(card?.querySelector(".recipe-card__section-title") ?? card?.querySelector(".recipe-card__label")),
  };
}
