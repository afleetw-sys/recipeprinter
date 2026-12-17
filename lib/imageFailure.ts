import { reportUnavailablePhoto } from "@/lib/photoUnavailableReport";

/** Replaces the browser's broken-image glyph with the shared unavailable-photo
    treatment supplied by the image's containing frame, and records which kind
    of photo it was (`photo_unavailable`). `original` is the photo's own link
    when the image was showing its preview. */
export function markImageUnavailable(image: HTMLImageElement, original?: string): void {
  if (!image.hidden) reportUnavailablePhoto(original || image.getAttribute("src"));
  image.hidden = true;
  image.parentElement?.classList.add("has-unavailable-photo");
}

export function markImageAvailable(image: HTMLImageElement): void {
  image.hidden = false;
  image.parentElement?.classList.remove("has-unavailable-photo");
}
