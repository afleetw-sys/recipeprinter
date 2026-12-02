import { ImageIcon } from "@/components/icons";

/**
 * Where a chapter's photo page goes before the cook has added its photo.
 * Screen only; the export sets one to None before printing (see
 * `withoutEmptyPhotos` in lib/bookPhotos). Clicking it opens the photo picker,
 * like clicking any photo (PHOTO_SURFACES in PrintDeck).
 *
 * A recipe never shows one: a recipe with no photo yet lays out without it,
 * as it prints (see `photoOnFor` in usePrintSheets).
 *
 * It sits INSIDE the scaled page, so its type is divided by `--page-scale` to
 * come out at the workspace's own caption size on screen rather than shrinking
 * with the page.
 *
 * It also shows a button, so it reads as something to press and not only a
 * note (Amelia, 2026-11-04). Drawn, not a <button>: the whole placeholder is
 * already the click target, and the same page is drawn inside the rail's
 * thumbnail buttons, where a button can't nest. The page toolbar's Add photo
 * is the keyboard way in.
 */
export function PhotoPlaceholder() {
  return (
    <div className="photo-placeholder photo-placeholder--page no-print">
      <span className="photo-placeholder__icon">
        <ImageIcon size={18} />
      </span>
      <span className="photo-placeholder__title">Add a photo</span>
      <span className="photo-placeholder__note">Upload a photo of your own to make this book yours.</span>
      <span className="photo-placeholder__button" aria-hidden>
        Add photo
      </span>
    </div>
  );
}
