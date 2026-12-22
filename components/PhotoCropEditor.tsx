"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { startFocalDrag } from "@/lib/focalDrag";
import { IMAGE_ZOOM_MAX, IMAGE_ZOOM_MIN, clampImageZoom } from "@/lib/imageZoom";
import { photoTravel } from "@/lib/pageLooks";

/** A photo's crop: the focal point it's framed on, in percent, and its zoom
    about that point (1 is the cover fit). */
export interface PhotoCrop {
  focusX: number;
  focusY: number;
  zoom: number;
}

/** A photo's crop as the photo dialog edits it: the shape of the place it
    prints (width over height), the crop now, and where a change goes. */
export interface PhotoCropTarget {
  aspect: number;
  value: PhotoCrop;
  onChange: (crop: PhotoCrop) => void;
}

/**
 * The photo dialog's Edit photo view: the photo in a frame the shape of the
 * place it prints, dragged to reposition and zoomed in or out. Every change
 * goes straight to the page (`onChange`), the same crop a drag on the page
 * makes, so Done only has to go back.
 *
 * Drag works with a finger as well as a mouse here: unlike the page, the
 * frame has nothing to scroll. Zoom is the slider, or the wheel and a
 * trackpad pinch over the photo.
 */
export function PhotoCropEditor({
  url,
  aspect,
  crop,
  onChange,
  note,
}: {
  url: string;
  /** Which of the page's layouts this crop is for, when each keeps its own. */
  note?: string;
  /** Width over height of the place the photo prints. */
  aspect: number;
  crop: PhotoCrop;
  onChange: (crop: PhotoCrop) => void;
}) {
  const imageRef = useRef<HTMLImageElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ crop, onChange });
  latest.current = { crop, onChange };

  // The wheel has to be a non-passive listener to keep the dialog from
  // scrolling while it zooms, which React's onWheel can't be.
  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      const { crop, onChange } = latest.current;
      // A trackpad pinch arrives as a ctrl-wheel with small deltas; a mouse
      // wheel's notch is about 100. Both come out at a comfortable rate.
      const delta = -event.deltaY * (event.ctrlKey ? 0.01 : 0.002);
      const zoom = Math.round(clampImageZoom(crop.zoom + delta) * 100) / 100;
      if (zoom !== crop.zoom) onChange({ ...crop, zoom });
    };
    frame.addEventListener("wheel", onWheel, { passive: false });
    return () => frame.removeEventListener("wheel", onWheel);
  }, []);

  const { focusX, focusY, zoom } = crop;
  const fill = ((zoom - IMAGE_ZOOM_MIN) / (IMAGE_ZOOM_MAX - IMAGE_ZOOM_MIN)) * 100;
  // As large as the dialog allows, without a tall photo running off a short
  // screen.
  const frameStyle: CSSProperties = {
    aspectRatio: String(aspect),
    width: `min(100%, ${Math.round(46 * aspect * 10) / 10}vh)`,
  };

  return (
    <div className="photo-crop">
      <div
        ref={frameRef}
        className="photo-crop__frame"
        style={frameStyle}
        onPointerDown={(event) => {
          if (event.button !== 0 || !imageRef.current) return;
          const travel = photoTravel(imageRef.current, zoom);
          if (!travel) return;
          startFocalDrag(
            event,
            { x: focusX, y: focusY },
            (point) => latest.current.onChange({ ...latest.current.crop, focusX: Math.round(point.x), focusY: Math.round(point.y) }),
            travel,
          );
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={imageRef}
          referrerPolicy="no-referrer"
          src={url}
          alt=""
          draggable={false}
          className="photo-crop__image"
          style={{
            objectPosition: `${focusX}% ${focusY}%`,
            ...(zoom > 1 ? { transform: `scale(${zoom})`, transformOrigin: `${focusX}% ${focusY}%` } : {}),
          }}
        />
      </div>
      {note && <p className="photo-crop__hint photo-crop__note">{note}</p>}
      <p className="photo-crop__hint">Drag the photo to move it.</p>
      <label className="photo-crop__zoom">
        <span className="recipe-config-label">Zoom</span>
        <span className="recipe-text-size__slider" style={{ "--fill": `${fill}%` } as CSSProperties}>
          <input
            type="range"
            min={IMAGE_ZOOM_MIN}
            max={IMAGE_ZOOM_MAX}
            step={0.05}
            value={zoom}
            aria-valuetext={`${Math.round(zoom * 100)}%`}
            onChange={(event) => onChange({ ...crop, zoom: clampImageZoom(Number(event.target.value)) })}
          />
        </span>
      </label>
    </div>
  );
}
