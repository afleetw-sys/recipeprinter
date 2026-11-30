"use client";

import { useRef, useState } from "react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import {
  CheckIcon,
  ChevronDownIcon,
  FilterIcon,
  ICON_SIZE,
  MoreHorizontalIcon,
  PlusIcon,
  SearchIcon,
  XIcon,
} from "@/components/icons";
import { ChapterNameInput } from "@/components/print/ChapterNameInput";
import { NOT_IN_A_CHAPTER_LABEL } from "@/lib/recipeMoveDestinations";
import {
  ORGANIZE_FILTER_OPTIONS,
  isOrganizeViewActive,
  matchesFilter,
  matchesOrganizeView,
  organizerPhoto,
  type OrganizeFilter,
  type OrganizeRecipeContext,
} from "@/lib/organizeFilter";
import type { NavItem } from "@/lib/usePrintSheets";
import type { RailSortMode, RecipePagePlacement, Section } from "@/types/recipe";

const SORT_OPTIONS: Array<{ value: RailSortMode; label: string }> = [
  { value: "custom", label: "Custom order" },
  { value: "title", label: "A–Z by title" },
];

/**
 * The phone's Organize (Amelia, 2026-11-30): the desktop organizer, made for a
 * thumb. Chapters and their recipes only: the contents, covers, dedication and
 * blank pages aren't things to organize, so they don't show. The same search,
 * sort and filters as the desktop organizer (lib/organizeFilter), chapters that
 * fold, a "+" per chapter for a new or existing recipe (Add chapter is in the
 * sheet's bottom bar, where a thumb reaches it), and moving
 * by ticking (then Move to chapter) or by holding a recipe to drag it.
 *
 * Dragging and the selection belong to MobilePagesPanel, which already runs
 * them for its own grid: rows carry the same `data-drop-recipe` and chapter
 * heads the same `data-drop-section`, so a row reorders exactly as a tile did.
 */
export function MobileOrganizer({
  sections,
  navItems,
  placements,
  ownPhotosOnly,
  websitePhotos,
  selected,
  onToggle,
  drop,
  dragging,
  onRenameChapter,
  onChapterMenu,
  onAddToChapter,
  sortMode,
  onSort,
}: {
  sections: Section[];
  navItems: NavItem[];
  placements?: Record<string, RecipePagePlacement>;
  ownPhotosOnly?: boolean;
  websitePhotos?: boolean;
  selected: string[];
  onToggle: (recipeId: string) => void;
  drop: { recipeId?: string; after?: boolean; sectionId?: string } | null;
  dragging: string | null;
  onRenameChapter: (sectionId: string, name: string) => void;
  onChapterMenu?: (point: { x: number; y: number }, sectionId: string) => void;
  onAddToChapter: (sectionId: string, from: "new" | "book") => void;
  sortMode: RailSortMode;
  onSort: (mode: RailSortMode) => void;
}) {
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<OrganizeFilter[]>([]);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [menu, setMenu] = useState<"filter" | "more" | { add: string } | null>(null);
  const filterRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLDivElement | null>(null);
  const addRefs = useRef(new Map<string, HTMLButtonElement>());

  const view = { query, filters };
  const filtering = isOrganizeViewActive(view);
  const named = sections.filter((section) => section.title?.trim());

  // What the search and filters read about each recipe, as on desktop.
  const pageCounts = new Map<string, number>();
  navItems.forEach((nav) => {
    if (nav.kind === "recipe") pageCounts.set(nav.recipeId, (pageCounts.get(nav.recipeId) ?? 0) + 1);
  });
  const contexts = new Map<string, OrganizeRecipeContext>();
  sections.forEach((section) =>
    section.items.forEach((item) => {
      if (item.pageKind) return;
      contexts.set(item.id, {
        item,
        chapterTitle: section.title ?? "",
        placement: placements?.[item.id],
        ownPhotosOnly,
        websitePhotos,
        pageCount: pageCounts.get(item.id) ?? 1,
      });
    }),
  );
  const filterCount = (filter: OrganizeFilter) =>
    Array.from(contexts.values()).filter((context) => matchesFilter(filter, context)).length;
  // A search or filter opens every chapter, so a match is never folded away.
  const folded = (sectionId: string) => collapsed.has(sectionId) && !filtering;
  const toggleFold = (sectionId: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(sectionId)) next.delete(sectionId);
      else next.add(sectionId);
      return next;
    });
  const canPickFromBook = (sectionId: string) =>
    sections.some(
      (section) => section.id !== sectionId && section.items.some((item) => !item.pageKind && item.status === "ready"),
    );

  let shownCount = 0;
  const groups = sections
    .map((section) => {
      const recipes = section.items.filter((item) => {
        const context = contexts.get(item.id);
        return context && (!filtering || matchesOrganizeView(view, context));
      });
      shownCount += recipes.length;
      return { section, recipes };
    })
    // Recipes in no chapter show under "Not in a chapter" once a book has
    // chapters; an untitled group with nothing in it isn't shown at all.
    .filter(({ section, recipes }) => section.title?.trim() || recipes.length > 0);

  return (
    <div className="mobile-organizer">
      <div className="mobile-organizer__toolbar">
        <label className="mobile-organizer__search">
          <SearchIcon size={ICON_SIZE.sm} />
          <input
            type="search"
            placeholder="Search recipes"
            aria-label="Search recipes"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {query && (
            <button type="button" className="icon-button icon-button--bare" aria-label="Clear search" onClick={() => setQuery("")}>
              <XIcon size={ICON_SIZE.sm} />
            </button>
          )}
        </label>
        <div ref={filterRef} className="mobile-organizer__menu-anchor">
          <button
            type="button"
            className={`icon-button ${filters.length > 0 || sortMode !== "custom" ? "is-selected" : ""}`}
            aria-label={filters.length > 0 ? `Sort and filter, ${filters.length} filters on` : "Sort and filter"}
            aria-haspopup="menu"
            aria-expanded={menu === "filter"}
            onClick={() => setMenu(menu === "filter" ? null : "filter")}
          >
            <FilterIcon size={ICON_SIZE.md} />
          </button>
          {filters.length > 0 && <span className="mobile-organizer__badge" aria-hidden>{filters.length}</span>}
        </div>
        {named.length > 0 && !filtering && (
          <div ref={moreRef} className="mobile-organizer__menu-anchor">
            <button
              type="button"
              className="icon-button"
              aria-label="More organize options"
              aria-haspopup="menu"
              aria-expanded={menu === "more"}
              onClick={() => setMenu(menu === "more" ? null : "more")}
            >
              <MoreHorizontalIcon size={ICON_SIZE.md} />
            </button>
          </div>
        )}
      </div>

      {menu === "filter" && (
        <AnchoredMenu anchorRef={filterRef} onClose={() => setMenu(null)} label="Sort and filter recipes" align="end">
          <p className="cp-menu__heading">Sort</p>
          {SORT_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemradio"
              aria-checked={sortMode === option.value}
              className={`cp-menu__item ${sortMode === option.value ? "is-active" : ""}`}
              onClick={() => {
                onSort(option.value);
                setMenu(null);
              }}
            >
              <span className="mobile-organizer__check">{sortMode === option.value && <CheckIcon size={ICON_SIZE.sm} />}</span>
              {option.label}
            </button>
          ))}
          <p className="recipe-organize-bar__sort-note">Within each chapter. Your chapters stay in the order you put them.</p>
          <p className="cp-menu__heading">Show recipes</p>
          {ORGANIZE_FILTER_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              role="menuitemcheckbox"
              aria-checked={filters.includes(option.value)}
              className={`cp-menu__item ${filters.includes(option.value) ? "is-active" : ""}`}
              onClick={() =>
                setFilters((current) =>
                  current.includes(option.value)
                    ? current.filter((entry) => entry !== option.value)
                    : [...current, option.value],
                )
              }
            >
              <span className="mobile-organizer__check">
                {filters.includes(option.value) && <CheckIcon size={ICON_SIZE.sm} />}
              </span>
              <span className="mobile-organizer__filter-label">{option.label}</span>
              <span className="mobile-organizer__filter-count">{filterCount(option.value)}</span>
            </button>
          ))}
          {filters.length > 0 && (
            <button type="button" className="cp-menu__item" onClick={() => setFilters([])}>
              <span className="mobile-organizer__check" />
              Clear filters
            </button>
          )}
        </AnchoredMenu>
      )}
      {menu === "more" && (
        <AnchoredMenu anchorRef={moreRef} onClose={() => setMenu(null)} label="More organize options" align="end">
          <button
            type="button"
            className="cp-menu__item"
            onClick={() => {
              setCollapsed(new Set(named.map((section) => section.id)));
              setMenu(null);
            }}
          >
            Collapse all chapters
          </button>
          <button
            type="button"
            className="cp-menu__item"
            onClick={() => {
              setCollapsed(new Set());
              setMenu(null);
            }}
          >
            Expand all chapters
          </button>
        </AnchoredMenu>
      )}

      {filtering && shownCount === 0 && (
        <p className="mobile-organizer__none">No recipes match.</p>
      )}

      {groups.map(({ section, recipes }) => {
        const title = section.title?.trim();
        const isFolded = Boolean(title) && folded(section.id);
        const count = section.items.filter((item) => contexts.has(item.id)).length;
        return (
          <section key={section.id} className="mobile-organizer__chapter">
            <div
              className={`mobile-organizer__chapter-head ${drop?.sectionId === section.id ? "is-drop-target" : ""}`}
              data-drop-section={section.id}
            >
              {title ? (
                <>
                  <button
                    type="button"
                    className="icon-button icon-button--bare mobile-organizer__fold"
                    aria-label={isFolded ? `Show ${title}` : `Fold ${title}`}
                    aria-expanded={!isFolded}
                    onClick={() => toggleFold(section.id)}
                  >
                    <ChevronDownIcon size={ICON_SIZE.sm} />
                  </button>
                  <ChapterNameInput
                    data-chapter-name-input={section.id}
                    className="mobile-organizer__chapter-name"
                    value={section.title ?? ""}
                    placeholder="Chapter name"
                    aria-label="Chapter name"
                    onRename={(value) => onRenameChapter(section.id, value)}
                  />
                  <span className="mobile-organizer__count">{count}</span>
                  <button
                    type="button"
                    ref={(element) => {
                      if (element) addRefs.current.set(section.id, element);
                      else addRefs.current.delete(section.id);
                    }}
                    className="icon-button icon-button--bare"
                    aria-label={`Add a recipe to ${title}`}
                    aria-haspopup={canPickFromBook(section.id) ? "menu" : undefined}
                    onClick={() =>
                      canPickFromBook(section.id) ? setMenu({ add: section.id }) : onAddToChapter(section.id, "new")
                    }
                  >
                    <PlusIcon size={ICON_SIZE.md} />
                  </button>
                  {onChapterMenu && (
                    <button
                      type="button"
                      className="icon-button icon-button--bare"
                      aria-label={`Actions for ${title}`}
                      onClick={(event) => {
                        const box = event.currentTarget.getBoundingClientRect();
                        onChapterMenu({ x: box.right - 200, y: box.bottom + 4 }, section.id);
                      }}
                    >
                      <MoreHorizontalIcon size={ICON_SIZE.md} />
                    </button>
                  )}
                </>
              ) : (
                <h3 className="mobile-organizer__loose">{named.length > 0 ? NOT_IN_A_CHAPTER_LABEL : "Recipes"}</h3>
              )}
            </div>
            {typeof menu === "object" && menu?.add === section.id && (
              <AnchoredMenu
                anchorRef={{ current: addRefs.current.get(section.id) ?? null }}
                onClose={() => setMenu(null)}
                label={`Add to ${title}`}
                align="end"
              >
                <button type="button" className="cp-menu__item" onClick={() => { setMenu(null); onAddToChapter(section.id, "new"); }}>
                  Add a new recipe
                </button>
                <button type="button" className="cp-menu__item" onClick={() => { setMenu(null); onAddToChapter(section.id, "book"); }}>
                  Add from this book
                </button>
              </AnchoredMenu>
            )}
            {!isFolded &&
              (recipes.length === 0 ? (
                <p className="mobile-organizer__empty" data-drop-section={section.id}>
                  {filtering ? "No matches here." : "No recipes yet. Drag one here or tap +."}
                </p>
              ) : (
                <ol className="mobile-organizer__rows">
                  {recipes.map((item) => {
                    const context = contexts.get(item.id)!;
                    const photo = organizerPhoto(context);
                    const picked = selected.includes(item.id);
                    const dropHere = drop?.recipeId === item.id;
                    return (
                      <li
                        key={item.id}
                        className={`${dropHere ? (drop?.after ? "is-drop-after" : "is-drop-before") : ""} ${
                          dragging === item.id ? "is-dragging-source" : ""
                        }`}
                      >
                        <button
                          type="button"
                          className={`mobile-organizer__row rp-long-press ${picked ? "is-selected" : ""}`}
                          data-drop-recipe={item.id}
                          data-drop-axis="y"
                          aria-pressed={picked}
                          onClick={() => onToggle(item.id)}
                        >
                          <span className={`mobile-organizer__tick ${picked ? "is-checked" : ""}`} aria-hidden>
                            {picked && <CheckIcon size={ICON_SIZE.sm} />}
                          </span>
                          <span className="mobile-organizer__photo" aria-hidden>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            {photo && <img src={photo} alt="" referrerPolicy="no-referrer" />}
                          </span>
                          <span className="mobile-organizer__title">{item.recipe?.title || item.title || "Untitled recipe"}</span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              ))}
          </section>
        );
      })}
    </div>
  );
}
