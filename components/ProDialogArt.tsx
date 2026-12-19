"use client";

import type { CSSProperties } from "react";
import Image from "next/image";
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
        <Image
          src={image.src}
          alt={image.alt}
          fill
          sizes="(max-width: 640px) 100vw, 400px"
          priority
          className={image.backdrop ? "pro-dialog-art__image is-whole" : "pro-dialog-art__image"}
        />
      </div>
    </div>
  );
}
