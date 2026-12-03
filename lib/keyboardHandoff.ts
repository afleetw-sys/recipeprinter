/**
 * Opens a field that doesn't exist yet, keyboard and all, on a phone.
 *
 * iOS Safari only raises the keyboard for a focus made inside the tap's own
 * handler. A field that appears a render later (a chapter just made, then
 * opened) can't be focused from the tap, and focusing it from an effect or
 * a frame later does nothing at all: "New chapter" sat there unselected.
 *
 * So the tap focuses a stand-in field at once, which brings the keyboard up,
 * and the real field takes the focus over when it's ready. Moving focus
 * between fields while the keyboard is already up is allowed.
 */
export function holdKeyboard(): { handTo: (field: HTMLInputElement | HTMLTextAreaElement | null) => void } {
  const stand = document.createElement("input");
  stand.type = "text";
  stand.setAttribute("aria-hidden", "true");
  stand.tabIndex = -1;
  // 16px or Safari zooms the page to it. Kept on screen (an off-screen field
  // scrolls the page to itself) but invisible and untouchable.
  stand.style.cssText =
    "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px;border:0;padding:0;pointer-events:none;";
  document.body.appendChild(stand);
  stand.focus({ preventScroll: true });
  let done = false;
  const release = () => {
    if (done) return;
    done = true;
    stand.remove();
  };
  // Never left behind if the field it waits for never comes.
  window.setTimeout(release, 2000);
  return {
    handTo(field) {
      if (field) {
        field.focus({ preventScroll: true });
        field.select();
      }
      release();
    },
  };
}
