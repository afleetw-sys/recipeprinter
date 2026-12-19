"use client";

import type { CSSProperties } from "react";
import Image, { getImageProps } from "next/image";
import type { ProDialogImage } from "@/lib/proUpgradeCopy";

/**
 * The upgrade dialog's picture: the right side on a computer, a short band
 * across the top of the phone sheet. One picture, for what opened it, and
 * nothing to click (Amelia, 2026-12-19: no carousel controls). A list of
 * several shows the first.
 */
export function ProDialogArt({ images, className }: { images: ProDialogImage[]; className?: string }) {
  const image = images[0];
  if (!image) return null;
  return (
    <div className={`pro-dialog-art ${className ?? ""}`}>
      <div
        className="pro-dialog-art__slide is-active"
        style={
          image.backdrop
            ? ({ background: image.backdrop, "--pro-art-phone-shift": image.phoneShift } as CSSProperties)
            : undefined
        }
      >
        {image.phoneSrc ? (
          <PhoneAndWide image={image} className={className_(image)} />
        ) : (
          <Image src={image.src} alt={image.alt} fill sizes="(max-width: 640px) 100vw, 400px" priority className={className_(image)} />
        )}
      </div>
    </div>
  );
}

const className_ = (image: ProDialogImage) =>
  `pro-dialog-art__image${image.backdrop ? " is-whole" : ""}${image.phoneSrc ? " has-phone" : ""}`;

/** The tall picture beside the plan on a computer; its wide version fills
    the phone's short band. One <img>, so only the one shown loads. */
function PhoneAndWide({ image, className }: { image: ProDialogImage; className: string }) {
  const common = { alt: image.alt, fill: true, priority: true } as const;
  const { props: phone } = getImageProps({ ...common, src: image.phoneSrc!, sizes: "100vw" });
  const { props: wide } = getImageProps({ ...common, src: image.src, sizes: "400px" });
  return (
    <picture>
      <source media="(max-width: 639.98px)" srcSet={phone.srcSet} sizes={phone.sizes} />
      {/* eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text -- next/image's own props, art-directed */}
      <img {...wide} className={className} />
    </picture>
  );
}
