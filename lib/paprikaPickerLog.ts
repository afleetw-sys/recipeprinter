// ─────────────────────────────────────────────────────────────────────────────
// What happened when someone tried to open a Paprika export, step by step.
//
// Kurt (Mac Safari, 2026-12-07) opened the file window five times and no pick
// ever reached the page, and nothing on record said what he chose or how the
// window closed. Every step now sends one `paprika_picker` event sharing an
// `attempt` id: the window opening, what came back (a pick, a cancel, or
// nothing at all and the page being used again), a drop, and what reading it
// gave. Logging only: nothing here changes what the buttons do.
// ─────────────────────────────────────────────────────────────────────────────

import { track, truncateReason } from "@/lib/analytics";
import { uid } from "@/lib/ids";

export type PaprikaPickerKind = "file" | "folder";
export type PaprikaPickerSurface = "card" | "dropzone" | "library";

interface Pending {
  attempt: string;
  kind: PaprikaPickerKind;
  surface: PaprikaPickerSurface;
  openedAt: number;
  stop: () => void;
}

let pending: Pending | null = null;
/** The attempt the next "read" belongs to. */
let current: { attempt: string; kind: PaprikaPickerKind; surface: PaprikaPickerSurface; openedAt: number } | null = null;

function since(openedAt: number): number {
  return Math.round(performance.now() - openedAt);
}

function extensionOf(name: string): string | undefined {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase().slice(0, 24) : undefined;
}

function settle(): Pending | null {
  const was = pending;
  pending = null;
  was?.stop();
  return was;
}

/**
 * Call right before clicking the hidden input. Watches for the window closing
 * without a pick: the input's `cancel` event where the browser has one, else
 * the page getting focus, a press or a key again.
 */
export function pickerOpened(
  input: HTMLInputElement | null,
  kind: PaprikaPickerKind,
  surface: PaprikaPickerSurface,
): void {
  const previous = settle();
  if (previous) {
    track("paprika_picker", {
      step: "closed_without_pick",
      attempt: previous.attempt,
      kind: previous.kind,
      surface: previous.surface,
      openMs: since(previous.openedAt),
      closedBy: "reopened",
    });
  }

  const attempt = uid();
  const openedAt = performance.now();
  current = { attempt, kind, surface, openedAt };
  track("paprika_picker", {
    step: "opened",
    attempt,
    kind,
    surface,
    inputFound: Boolean(input),
    inputConnected: input?.isConnected ?? false,
  });

  let timer: ReturnType<typeof setTimeout> | undefined;
  const closedWithoutPick = (closedBy: "focus" | "pointer" | "key" | "pagehide") => {
    if (pending?.attempt !== attempt) return;
    settle();
    track("paprika_picker", { step: "closed_without_pick", attempt, kind, surface, openMs: since(openedAt), closedBy });
  };
  // A pick's change event can land just after focus comes back, so wait a
  // moment before calling it closed.
  const later = (closedBy: "focus" | "pointer" | "key") => () => {
    if (timer === undefined) timer = setTimeout(() => closedWithoutPick(closedBy), 1500);
  };
  const onCancel = () => {
    if (pending?.attempt !== attempt) return;
    settle();
    track("paprika_picker", { step: "cancelled", attempt, kind, surface, openMs: since(openedAt) });
  };
  const onFocus = later("focus");
  const onPointer = later("pointer");
  const onKey = later("key");
  const onPageHide = () => closedWithoutPick("pagehide");

  input?.addEventListener("cancel", onCancel);
  // Listeners go on after this click has finished, or the click that opened
  // the window would count as the page being used again.
  const arm = setTimeout(() => {
    window.addEventListener("focus", onFocus);
    document.addEventListener("pointerdown", onPointer, true);
    document.addEventListener("keydown", onKey, true);
  }, 0);
  window.addEventListener("pagehide", onPageHide);

  pending = {
    attempt,
    kind,
    surface,
    openedAt,
    stop: () => {
      clearTimeout(arm);
      if (timer !== undefined) clearTimeout(timer);
      input?.removeEventListener("cancel", onCancel);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("pointerdown", onPointer, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("pagehide", onPageHide);
    },
  };
}

/** What a pick or a drop handed over, without any recipe page's name. */
function describe(files: File[], folderName?: string) {
  if (folderName !== undefined || files.length > 1) {
    let htmlCount = 0;
    let imageCount = 0;
    let otherCount = 0;
    let hasIndex = false;
    let bytes = 0;
    for (const file of files) {
      const path = (file.webkitRelativePath || file.name).toLowerCase();
      bytes += file.size;
      if (/\.html?$/.test(path)) {
        htmlCount += 1;
        if (/(^|\/)index\.html?$/.test(path)) hasIndex = true;
      } else if (/\.(jpe?g|png|gif|webp|heic)$/.test(path)) imageCount += 1;
      else otherCount += 1;
    }
    const top = folderName ?? (files[0]?.webkitRelativePath || "").split("/")[0];
    return { fileCount: files.length, name: top ? truncateReason(top) : undefined, bytes, htmlCount, imageCount, otherCount, hasIndex };
  }
  const file = files[0];
  if (!file) return { fileCount: 0 };
  return {
    fileCount: 1,
    name: truncateReason(file.name),
    extension: extensionOf(file.name),
    mimeType: file.type || "(none)",
    bytes: file.size,
    modifiedDaysAgo: file.lastModified ? Math.round((Date.now() - file.lastModified) / 86_400_000) : undefined,
  };
}

/** The input's change event, with what it gave. */
export function pickerPicked(files: File[], kind: PaprikaPickerKind, surface: PaprikaPickerSurface): void {
  const was = settle();
  const attempt = was?.attempt ?? current?.attempt ?? uid();
  const openedAt = was?.openedAt ?? current?.openedAt;
  current = { attempt, kind, surface, openedAt: openedAt ?? performance.now() };
  track("paprika_picker", {
    step: "picked",
    attempt,
    kind,
    surface,
    openMs: openedAt === undefined ? undefined : since(openedAt),
    ...describe(files, kind === "folder" ? (files[0]?.webkitRelativePath || "").split("/")[0] : undefined),
  });
}

/** A file or folder dropped on the drop zone: its own attempt. */
export function pickerDropped(files: File[], kind: PaprikaPickerKind, folderName?: string): void {
  settle();
  const attempt = uid();
  current = { attempt, kind, surface: "dropzone", openedAt: performance.now() };
  track("paprika_picker", { step: "dropped", attempt, kind, surface: "dropzone", ...describe(files, folderName) });
}

/** The first bytes of a file as hex, to tell what it really is. */
export async function magicOf(file: Blob): Promise<string | undefined> {
  try {
    const bytes = new Uint8Array(await file.slice(0, 8).arrayBuffer());
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  } catch {
    return undefined;
  }
}

/** What reading the pick or drop gave. */
export function pickerRead(
  result:
    | { ok: true; recipes: number; photos: number; skipped: number }
    | { ok: false; category: string; reason: string; magic?: string },
): void {
  const at = current;
  if (!at) return;
  track("paprika_picker", {
    step: "read",
    attempt: at.attempt,
    kind: at.kind,
    surface: at.surface,
    openMs: since(at.openedAt),
    ...(result.ok
      ? { ok: true, recipes: result.recipes, photos: result.photos, skipped: result.skipped }
      : { ok: false, category: result.category, reason: truncateReason(result.reason), magic: result.magic }),
  });
}
