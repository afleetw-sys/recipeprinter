import { AlertIcon } from "@/components/icons";
import { usePhotoWarnings, type PrintResolution } from "@/lib/printResolution";

/** What to tell the cook about a photo that may print soft. */
export function softPhotoMessage(resolution: Pick<PrintResolution, "needWidth" | "needHeight">): string {
  // Non-breaking, so the size never splits across lines.
  const size = `${resolution.needWidth.toLocaleString()} × ${resolution.needHeight.toLocaleString()} pixels`;
  return `This photo may print blurry at this size. For a sharp print, use one at least ${size}.`;
}

/**
 * A corner mark on a photo with too few pixels for the size it prints at
 * (lib/printResolution). Screen only, and only in the deck being edited.
 *
 * A full-page photo has room to say so. An in-page photo is often under an
 * inch, so it shows the mark alone; hovering it says the rest, and clicking
 * the photo opens its photo dialog, which always says the rest, with the
 * size to use. It sits inside the scaled page, so its sizes are divided by
 * `--page-scale` to land at the workspace's own size on screen.
 */
export function PrintResolutionBadge({
  resolution,
  variant,
}: {
  resolution: PrintResolution | null;
  variant: "page" | "inline";
}) {
  const show = usePhotoWarnings();
  if (!show || !resolution?.soft) return null;
  const message = softPhotoMessage(resolution);
  return (
    <span
      className={`print-res-badge print-res-badge--${variant} no-print`}
      role="img"
      aria-label={message}
      title={message}
    >
      <AlertIcon size={14} />
      {variant === "page" && <span className="print-res-badge__text">May print blurry</span>}
    </span>
  );
}
