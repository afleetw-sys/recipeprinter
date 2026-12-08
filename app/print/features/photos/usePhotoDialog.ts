/**
 * Which photo dialog to open, as a signal the photo controls and the config
 * panel watch (A-3, out of the print page). State only, no effects.
 */
import { useState } from "react";

export function usePhotoDialog() {
  /**
   * A placement chosen for a recipe that has no photo yet, as a counter the
   * card's picker watches. Choosing "In page" or "Full page" IS the request
   * for a photo — the placement on its own points at nothing, and the cook is
   * left to find the small button that would have supplied one. The counter
   * rather than a boolean so choosing the same placement twice still opens it.
   */
  const [photoDialog, setPhotoDialog] = useState<{ key: string; tick: number } | null>(null);
  /**
   * Open the photo dialog for one page from outside it.
   *
   * The dialog belongs to the toolbar button now, so everything else that
   * should open it — double-clicking the picture, or choosing a placement for a
   * recipe that has no photo yet — asks through here rather than growing a
   * second copy of the dialog. A counter rather than a boolean, so asking twice
   * in a row still opens it.
   */
  function openPhotoDialog(key: string) {
    setPhotoDialog((current) =>
      current?.key === key ? { key, tick: current.tick + 1 } : { key, tick: 1 },
    );
  }
  const photoDialogSignal = (key: string) =>
    photoDialog?.key === key ? photoDialog.tick : undefined;
  /**
   * Turns the signal back into a one-shot pulse once the picker has acted on
   * it. Left set, the same tick was still there the next time the deck
   * scrolled this page's picker back into view — a fresh mount with no memory
   * of ever having opened it — so the stale signal opened the dialog again on
   * every arrival, whether or not the cook had since closed it.
   */
  const clearPhotoDialogSignal = (key: string) =>
    setPhotoDialog((current) => (current?.key === key ? null : current));

  return { photoDialogSignal, clearPhotoDialogSignal, openPhotoDialog };
}
