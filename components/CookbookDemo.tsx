"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CheckIcon, ICON_SIZE, ReplayIcon } from "@/components/icons";
import {
  COOKBOOK_DEMO,
  COOKBOOK_DEMO_STEPS,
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

/** How far through the current step, as a CSS variable for its bar: set
    straight on the element every frame rather than re-rendering for it. */
function setStepProgress(figure: HTMLElement | null, progress: number) {
  figure?.style.setProperty("--rp-step-progress", String(progress));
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
 * from a link, the cover, a new chapter, the theme, and the finished book. It
 * reads as the app at work, so it wears no player: no controls, no sound, no
 * big play button, no timeline. The steps listed beside it mark each beat as
 * it plays, so nobody has to follow the pointer to know what happened; the
 * titles are page text (lib/cookbookDemo.ts), never part of the video.
 * It starts the first time the Cookbook tab is on screen, stops on the
 * finished spread, and a small replay button plays it again.
 *
 * Nothing loads until it plays (`preload="none"`), and it only exists on the
 * Cookbook tab, so the Recipe cards tab never downloads it.
 */
export function CookbookDemo() {
  const reducedMotion = useSyncExternalStore(
    subscribeMotion,
    holdStill,
    () => false,
  );
  const demo = COOKBOOK_DEMO;
  const figureRef = useRef<HTMLElement | null>(null);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Whether this mount will play by itself; decided once, on mount.
  const [autoplay] = useState(() => !playedThisVisit && !holdStill());
  const [playing, setPlaying] = useState(false);
  // The replay button waits for the first run to finish; with nothing to
  // run first, it's there from the start.
  const [canReplay, setCanReplay] = useState(!autoplay);
  // The step marked beside the video. Before it plays, the first; once it has
  // played (or never will), the last, matching the finished frame.
  const [beat, setBeat] = useState<CookbookDemoBeat>(() =>
    autoplay ? demo.firstBeat : demo.lastBeat,
  );

  // Empty before the first run, full for a demo that has run or never will.
  useEffect(() => {
    setStepProgress(figureRef.current, autoplay && !reducedMotion ? 0 : 1);
  }, [autoplay, reducedMotion]);

  // Follow the playhead while playing: timeupdate alone fires only about four
  // times a second, late enough to see a step change after its action.
  useEffect(() => {
    if (!playing) return;
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const tick = () => {
      const at = cookbookDemoBeatAt(video.currentTime, video.duration);
      setBeat(at.beat);
      setStepProgress(figureRef.current, at.progress);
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

  function replay() {
    const video = videoRef.current;
    if (!video) return;
    playedThisVisit = true;
    video.currentTime = 0;
    video.play().catch(() => undefined);
  }

  const shownBeat = reducedMotion ? demo.lastBeat : beat;
  const shownIndex = COOKBOOK_DEMO_STEPS.indexOf(shownBeat);

  return (
    <figure ref={figureRef} className="rp-cookbook-demo-figure">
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
          aria-label="The RecipePrinter cookbook designer: a recipe imported from a link becomes a cookbook page, a photo goes on the cover, a Holidays chapter is added with a recipe moved into it, and the Classic theme and full-page photos restyle the whole book."
          onPlay={() => {
            setBeat(
              cookbookDemoBeatAt(videoRef.current?.currentTime ?? 0).beat,
            );
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => {
            setPlaying(false);
            setStepProgress(figureRef.current, 1);
            setCanReplay(true);
          }}
        />
        {!playing && (canReplay || reducedMotion) && (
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
      {/* The five steps beside the video, the one playing marked, so the
          story reads at a glance without following the pointer. Not a live
          region: the video's label already says all of it, and a step read
          out every few seconds would talk over the page. On a phone, only
          the step playing shows, under the video. */}
      <figcaption className="rp-cookbook-demo__steps">
        <ol>
          {COOKBOOK_DEMO_STEPS.map((step, index) => {
            const state =
              index < shownIndex
                ? "is-done"
                : index === shownIndex
                  ? "is-current"
                  : "is-upcoming";
            return (
              <li
                key={step}
                // Spelled out whole: Tailwind keeps only class names it can find written.
                className={
                  state === "is-done"
                    ? "rp-cookbook-demo__step is-done"
                    : state === "is-current"
                      ? "rp-cookbook-demo__step is-current"
                      : "rp-cookbook-demo__step is-upcoming"
                }
                aria-current={state === "is-current" ? "step" : undefined}
              >
                <span
                  className="rp-cookbook-demo__step-mark"
                  aria-hidden="true"
                >
                  {state === "is-done" && <CheckIcon size={ICON_SIZE.xs} />}
                </span>
                <span className="rp-cookbook-demo__step-text">
                  {COOKBOOK_DEMO_TITLES[step]}
                </span>
                {state === "is-current" && (
                  <span
                    className="rp-cookbook-demo__step-bar"
                    aria-hidden="true"
                  />
                )}
              </li>
            );
          })}
        </ol>
      </figcaption>
    </figure>
  );
}
