"use client";

import { useEffect, useRef, useState } from "react";
import { ICON_SIZE, PauseIcon, PlayIcon } from "@/components/icons";
import {
  COOKBOOK_DEMO,
  COOKBOOK_DEMO_TITLES,
  cookbookDemoBeatAt,
  type CookbookDemoBeat,
} from "@/lib/cookbookDemo";

/**
 * The cookbook designer at work, for anyone who wants to see it (Amelia,
 * 2026-12-11): a recipe imported from a link, a chapter, a theme and its
 * colour, and the finished spread. It rests on that spread and
 * plays only when asked, from a quiet "See how it works" button: nothing on
 * the tab moves by itself, and the start button under it is the one thing
 * the tab asks for. It holds no button of its own to start a book.
 *
 * While it plays, a caption on its corner names each beat, so nobody has to
 * follow the pointer to know what happened; the titles are page text
 * (lib/cookbookDemo.ts), never part of the video. The opposite corner pauses
 * and resumes. When it ends it is back on the finished spread, which is its
 * last frame, with the play button again.
 *
 * Nothing but the poster loads until play is pressed (`preload="none"`), and
 * it only exists on the Cookbook tab, so the Recipe cards tab never
 * downloads it.
 */
export function CookbookDemo() {
  const demo = COOKBOOK_DEMO;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  // Under way: started and not yet ended, whether playing or paused part way.
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState<CookbookDemoBeat>("import");

  // Follow the playhead while playing: timeupdate alone fires only about four
  // times a second, late enough to see a step change after its action.
  useEffect(() => {
    if (!playing) return;
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const tick = () => {
      setBeat(cookbookDemoBeatAt(video.currentTime));
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  function play() {
    const video = videoRef.current;
    if (!video) return;
    if (video.ended) video.currentTime = 0;
    video.play().catch(() => undefined);
  }

  function togglePause() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => undefined);
    else video.pause();
  }

  const caption = running && beat !== "done" ? COOKBOOK_DEMO_TITLES[beat] : null;

  return (
    <figure className="rp-cookbook-demo-figure">
      <div
        className="rp-cookbook-demo"
        style={{ aspectRatio: `${demo.width} / ${demo.height}` }}
      >
        <video
          ref={videoRef}
          className="rp-cookbook-demo__video"
          src={demo.src}
          poster={demo.poster}
          width={demo.width}
          height={demo.height}
          muted
          playsInline
          preload="none"
          disablePictureInPicture
          disableRemotePlayback
          aria-label="The RecipePrinter cookbook designer: a recipe imported from a link becomes a cookbook page, a recipe is moved into a Holidays chapter, and the Classic theme and a green accent restyle the finished spread."
          onPlay={() => {
            setBeat(cookbookDemoBeatAt(videoRef.current?.currentTime ?? 0));
            setPlaying(true);
            setRunning(true);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setRunning(false);
          }}
        />
        {running ? (
          <button
            type="button"
            className="rp-cookbook-demo__pause"
            onClick={togglePause}
            aria-label={playing ? "Pause" : "Play"}
          >
            {playing ? <PauseIcon size={ICON_SIZE.sm} /> : <PlayIcon size={ICON_SIZE.sm} />}
          </button>
        ) : (
          <button type="button" className="btn btn-secondary rp-cookbook-demo__play" onClick={play}>
            <PlayIcon size={ICON_SIZE.sm} />
            See how it works
          </button>
        )}
      </div>
      {/* One step at a time, on a card over the video's corner. Not a live
          region: the video's label already says all of it, and a step read
          out every few seconds would talk over the page. */}
      {caption && (
        <figcaption className="rp-cookbook-demo__caption">
          <span key={beat} className="rp-cookbook-demo__caption-text">
            {caption}
          </span>
        </figcaption>
      )}
    </figure>
  );
}
