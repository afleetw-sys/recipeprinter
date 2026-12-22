"use client";

import { useRef, useState } from "react";
import { AnchoredMenu } from "@/components/AnchoredMenu";
import type { CollectRecipesEntry } from "@/components/import/CollectRecipesContext";
import { BookIcon, CloudCheckIcon, CloudUploadIcon, ICON_SIZE, MoreHorizontalIcon, PrintIcon, RedoIcon, SpinnerIcon, UndoIcon, UsersIcon } from "@/components/icons";
import { ProjectTitle } from "@/components/print/ProjectTitle";
import { savedAgo } from "@/lib/savedAgo";

/** Undo and redo, when the bar has folded them in here (`useHistoryFold`). */
export interface FoldedHistory {
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
}

/** The save cloud's rows, when the phone bar has folded it in here
    (`renderPhoneSaveControl`): Save while there is nothing kept yet, then
    what the cloud's own menu says. */
export interface FoldedSave {
  state: "unsaved" | "saving" | "saved";
  /** Unsaved: saves (signed in) or opens sign-in (signed out). */
  onSave: () => void;
  signedIn: boolean;
  /** Signed in with nothing to write yet (an empty card job). */
  disabled?: boolean;
  /** When the account copy was last written, if known. */
  savedAt: number | null;
  /** What the project is called in Projects. */
  name: string;
  onRename: (name: string) => void;
}

/**
 * The /print header's "⋯", desktop and phone: things to do with the whole
 * job that have no button of their own. Recipe cards' "Make a cookbook", a
 * cookbook's "Print as recipe cards", and on a phone, undo and redo when the
 * bar has no room for them.
 *
 * On a computer, saving is the cloud beside it (`SaveCloudButton`, Amelia,
 * 2026-11-22), so this only shows when it has one of the rows above to hold.
 * On a phone, saving lives in here for recipe cards and cookbooks alike
 * (Amelia, 2026-12-16): Save, or Sign in to save, until there is a copy in
 * Projects, then the project's name first, renamed in place with one tap
 * (ProjectTitle, 2026-12-20), and "Changes saved" under it. Only a failed
 * save stays in the bar, because it has to be read without pressing anything.
 */
export function PrintMoreMenu({
  size,
  history,
  printAsCards,
  makeCookbook,
  save,
  collectRecipes,
}: {
  /** The bar it sits in: `SiteHeader`'s 32px controls or the phone's 30px. */
  size: "header" | "compact";
  /** Present only when undo and redo have no room in the bar. */
  history?: FoldedHistory;
  /** A cookbook's "Print as recipe cards" (see PrintAsCardsDialog). */
  printAsCards?: () => void;
  /** Recipe cards' "Make a cookbook": a new book with these recipes. */
  makeCookbook?: () => void;
  /** Present only when the phone bar has no room for the save cloud. */
  save?: FoldedSave;
  /** A cookbook's "Collect recipes" (app/print/features/collect), with how
      many sent recipes are waiting. */
  collectRecipes?: CollectRecipesEntry;
}) {
  const [open, setOpen] = useState(false);
  const [openedAt, setOpenedAt] = useState(() => Date.now());
  const anchorRef = useRef<HTMLButtonElement | null>(null);
  const close = () => setOpen(false);
  const rule = <div className="rp-save-menu__rule" role="separator" />;

  return (
    <>
      <button
        ref={anchorRef}
        type="button"
        className={`icon-button rp-history-button rp-history-button--${size}`}
        aria-label="More"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpenedAt(Date.now());
          setOpen((value) => !value);
        }}
      >
        <MoreHorizontalIcon size={ICON_SIZE.md} />
      </button>
      {open && (
        <AnchoredMenu anchorRef={anchorRef} onClose={close} label="More" align="end" className="rp-save-menu">
          {/* Signed out, its name ("Untitled" until renamed) above Sign in
              to save, as the desktop bar shows it (Amelia, 2026-12-21). */}
          {save && save.state === "unsaved" && !save.signedIn && (
            <ProjectTitle name={save.name} onRename={save.onRename} menuItem />
          )}
          {save && save.state === "unsaved" && (
            <button
              type="button"
              role="menuitem"
              className="cp-menu__item cp-menu__item--stacked"
              disabled={save.disabled}
              onClick={() => {
                close();
                save.onSave();
              }}
            >
              <span className="rp-save-menu__label">
                <CloudUploadIcon size={ICON_SIZE.md} />
                {save.signedIn ? "Save to Projects" : "Sign in to save to Projects"}
              </span>
              {save.disabled && <span className="cp-menu__note">Add a recipe first.</span>}
            </button>
          )}
          {save && save.state !== "unsaved" && (
            <>
              {/* What the project is called, first, with a pencil: one tap
                  makes it a field (the phone's way to rename, as the desktop
                  bar's name is). */}
              <ProjectTitle name={save.name} onRename={save.onRename} menuItem />
              <div
                role="menuitem"
                aria-disabled="true"
                tabIndex={-1}
                className="cp-menu__item cp-menu__item--stacked rp-save-menu__row"
              >
                <span className="rp-save-menu__label">
                  {save.state === "saving" ? <SpinnerIcon size={ICON_SIZE.md} /> : <CloudCheckIcon size={ICON_SIZE.md} />}
                  {save.state === "saving" ? "Saving…" : "Changes saved"}
                </span>
                <span className="cp-menu__note">
                  {save.savedAt ? `Last saved ${savedAgo(save.savedAt, openedAt)}` : "Changes save automatically."}
                </span>
              </div>
            </>
          )}
          {history && (
            <>
              {save && rule}
              {/* Closes after, like any menu row; pressing again is one more
                  tap on ⋯, and ⌘Z still works without the menu. */}
              <button
                type="button"
                role="menuitem"
                className="cp-menu__item"
                disabled={!history.canUndo}
                onClick={() => {
                  close();
                  history.onUndo();
                }}
              >
                <UndoIcon size={ICON_SIZE.md} />
                Undo
              </button>
              <button
                type="button"
                role="menuitem"
                className="cp-menu__item"
                disabled={!history.canRedo}
                onClick={() => {
                  close();
                  history.onRedo();
                }}
              >
                <RedoIcon size={ICON_SIZE.md} />
                Redo
              </button>
            </>
          )}
          {makeCookbook && (
            <>
              {(save || history) && rule}
              <button
                type="button"
                role="menuitem"
                className="cp-menu__item cp-menu__item--stacked"
                onClick={() => {
                  close();
                  makeCookbook();
                }}
              >
                <span className="rp-save-menu__label">
                  <BookIcon size={ICON_SIZE.md} />
                  Make a cookbook
                </span>
                <span className="cp-menu__note">Start a cookbook with these recipes.</span>
              </button>
            </>
          )}
          {printAsCards && (
            <>
              {(save || history || makeCookbook) && rule}
              <button
                type="button"
                role="menuitem"
                className="cp-menu__item cp-menu__item--stacked"
                onClick={() => {
                  close();
                  printAsCards();
                }}
              >
                <span className="rp-save-menu__label">
                  <PrintIcon size={ICON_SIZE.md} />
                  Print as recipe cards
                </span>
                <span className="cp-menu__note">Choose recipes from this cookbook.</span>
              </button>
            </>
          )}
          {collectRecipes && (
            <>
              {(save || history || makeCookbook || printAsCards) && rule}
              <button
                type="button"
                role="menuitem"
                className="cp-menu__item cp-menu__item--stacked"
                onClick={() => {
                  close();
                  collectRecipes.open();
                }}
              >
                <span className="rp-save-menu__label">
                  <UsersIcon size={ICON_SIZE.md} />
                  Collect recipes
                  {collectRecipes.waitingCount > 0 ? ` (${collectRecipes.waitingCount} new)` : ""}
                </span>
                <span className="cp-menu__note">Send a link. Anyone can add a recipe.</span>
              </button>
            </>
          )}
        </AnchoredMenu>
      )}
    </>
  );
}
