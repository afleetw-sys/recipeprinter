"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowRightIcon, ICON_SIZE, PauseIcon, PlayIcon, ReplayIcon } from "@/components/icons";
import {
  COOKBOOK_DEMO,
  COOKBOOK_DEMO_TITLES,
  cookbookDemoBeatAt,
  type CookbookDemoBeat,
} from "@/lib/cookbookDemo";

/** Once per visit: coming back to the tab opens on the finished book, with
    the replay button, rather than running the whole thing again. */
let playedThisVisit = false;

function subscribeMotion(onChange: () => void) {
  const list = window.matchMedia("(prefers-reduced-motion: reduce)");
  list.addEventListener("change", onChange);
  return () => list.removeEventListener("change", onChange);
}

/** Asked for less motion, or to save data: the finished frame, still. */
function holdStill(): boolean {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches)
    return true;
  const connection = (
    navigator as Navigator & { connection?: { saveData?: boolean } }
  ).connection;
  return Boolean(connection?.saveData);
}

/**
 * The cookbook designer, playing once (Amelia, 2026-12-11): a recipe imported
 * from a link, a chapter, the cover's theme and colour, and then the printed
 * book from the homepage photo, which moves aside for a start button. It
 * reads as the app at work, so it wears no player: no sound, no big play
 * button, no timeline, only a small pause button in the corner (which turns
 * to replay once it ends). A caption on its corner names each beat as it
 * plays, so nobody has to follow the pointer to know what happened; the
 * titles are page text (lib/cookbookDemo.ts), never part of the video.
 * It starts the first time the Cookbook tab is on screen and stops on the
 * printed book.
 *
 * Nothing loads until it plays (`preload="none"`), and it only exists on the
 * Cookbook tab, so the Recipe cards tab never downloads it.
 */
export function CookbookDemo({
  busy,
  onStart,
}: {
  busy: boolean;
  onStart: () => void;
}) {
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    holdStill,
    () => false,
  );
  const demo = COOKBOOK_DEMO;
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Whether this mount will play by itself; decided once, on mount.
  const [autoplay] = useState(() => !playedThisVisit && !holdStill());
  const [playing, setPlaying] = useState(false);
  // Replay waits for a run to finish; with nothing to run first, it's there
  // from the start. While a run is under way, the same corner pauses it.
  const [ended, setEnded] = useState(!autoplay);
  const [started, setStarted] = useState(false);
  // The step captioned on the video. Before it plays, the first; once it has
  // played (or never will), the last, matching the finished frame.
  const [beat, setBeat] = useState<CookbookDemoBeat>(() =>
    autoplay ? demo.firstBeat : demo.lastBeat,
  );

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

  useEffect(() => {
    if (!autoplay || reducedMotion) return;
    const frame = frameRef.current;
    const video = videoRef.current;
    if (!frame || !video) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        playedThisVisit = true;
        video.play().catch(() => undefined);
      },
      { threshold: 0.5 },
    );
    observer.observe(frame);
    return () => observer.disconnect();
  }, [autoplay, reducedMotion]);

  // Paused part way, play carries on from there.
  function togglePause() {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) video.play().catch(() => undefined);
    else video.pause();
  }

  function replay() {
    const video = videoRef.current;
    if (!video) return;
    playedThisVisit = true;
    video.currentTime = 0;
    video.play().catch(() => undefined);
  }

  const shownBeat = reducedMotion ? demo.lastBeat : beat;

  return (
    <figure className="rp-cookbook-demo-figure">
      <div
        ref={frameRef}
        className="rp-cookbook-demo"
        style={{ aspectRatio: `${demo.width} / ${demo.height}` }}
      >
        <video
          ref={videoRef}
          className="rp-cookbook-demo__video"
          src={demo.src}
          poster={autoplay && !reducedMotion ? demo.start : demo.end}
          width={demo.width}
          height={demo.height}
          muted
          playsInline
          preload="none"
          disablePictureInPicture
          disableRemotePlayback
          aria-label="The RecipePrinter cookbook designer: a recipe imported from a link becomes a cookbook page, a recipe is moved into a Holidays chapter, the cover gets the Bistro theme and its colour, and then the same cover, printed and spiral-bound."
          onPlay={() => {
            setBeat(cookbookDemoBeatAt(videoRef.current?.currentTime ?? 0));
            setPlaying(true);
            setStarted(true);
            setEnded(false);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setEnded(true);
          }}
        />
        {started && !ended && !reducedMotion && (
          <button
            type="button"
            className="rp-cookbook-demo__replay"
            onClick={togglePause}
            aria-label={playing ? "Pause the cookbook designer demo" : "Play the cookbook designer demo"}
          >
            {playing ? <PauseIcon size={ICON_SIZE.sm} /> : <PlayIcon size={ICON_SIZE.sm} />}
          </button>
        )}
        {!playing && (ended || reducedMotion) && (
          <button
            type="button"
            className="rp-cookbook-demo__replay"
            onClick={replay}
            aria-label="Play the cookbook designer demo again"
          >
            <ReplayIcon size={ICON_SIZE.md} />
          </button>
        )}
      </div>
      {/* One step at a time, on a card over the video's corner (Amelia,
          2026-12-11). Not a live region: the video's label already says
          all of it, and a step read out every few seconds would talk over
          the page. */}
      {shownBeat === "ready" ? (
        // The finished spread: no caption, a way to start one instead.
        <figcaption className="rp-cookbook-demo__caption rp-cookbook-demo__caption--action">
          <button
            key={shownBeat}
            type="button"
            className="btn btn-primary rp-cookbook-demo__start"
            onClick={onStart}
            disabled={busy}
            aria-busy={busy || undefined}
          >
            {COOKBOOK_DEMO_TITLES.ready}
            <ArrowRightIcon size={ICON_SIZE.md} />
          </button>
        </figcaption>
      ) : (
        <figcaption className="rp-cookbook-demo__caption">
          <span key={shownBeat} className="rp-cookbook-demo__caption-text">
            {COOKBOOK_DEMO_TITLES[shownBeat]}
          </span>
        </figcaption>
      )}
    </figure>
  );
}
