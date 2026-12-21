/**
 * Put text on the clipboard. Resolves true when it got there.
 *
 * The async Clipboard API first. Where it is missing or refused (an old
 * browser, an embedded web view), a hidden textarea and `execCommand("copy")`,
 * which still works from a tap or click. Callers keep the press that started
 * it as the user gesture, so call this straight from the handler.
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the textarea.
  }
  try {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.top = "0";
    area.style.left = "0";
    area.style.opacity = "0";
    document.body.appendChild(area);
    const previous = document.activeElement as HTMLElement | null;
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    previous?.focus?.({ preventScroll: true });
    return copied;
  } catch {
    return false;
  }
}
