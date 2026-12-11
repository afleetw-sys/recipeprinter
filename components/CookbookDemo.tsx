"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ICON_SIZE, ReplayIcon } from "@/components/icons";
import { COOKBOOK_DEMO, COOKBOOK_DEMO_PHONE_QUERY, type CookbookDemoCut } from "@/lib/cookbookDemo";

/** Once per visit: coming back to the tab opens on the finished book, with
    the replay button, rather than running the whole thing again. */
let playedThisVisit = false;

function subscribeTo(query: string) {
  return (onChange: () => void) => {
    const list = window.matchMedia(query);
    list.addEventListener("change", onChange);
    return () => list.removeEventListener("change", onChange);
  };
}
const subscribePhone = subscribeTo(COOKBOOK_DEMO_PHONE_QUERY);
const subscribeMotion = subscribeTo("(prefers-reduced-motion: reduce)");

/** Asked for less motion, or to save data: the finished frame, still. */
function holdStill(): boolean {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}

/**
 * The real cookbook designer, playing once (Amelia, 2026-12-11): a theme
 * restyling the cover and every page, a recipe's layout changing, a new
 * chapter with a recipe moved into it, and the finished pages. It reads as
 * the app at work, so it wears no player: no controls, no sound, no big play
 * button, no timeline. It starts the first time the Cookbook tab is on
 * screen, stops on its last frame, and a small replay button plays it again.
 *
 * Nothing loads until it plays (`preload="none"`), and it only exists on the
 * Cookbook tab, so the Recipe cards tab never downloads it.
 */
export function CookbookDemo() {
  const phone = useSyncExternalStore(subscribePhone, () => window.matchMedia(COOKBOOK_DEMO_PHONE_QUERY).matches, () => false);
  const reducedMotion = useSyncExternalStore(subscribeMotion, holdStill, () => false);
  const cut: CookbookDemoCut = phone ? "phone" : "desktop";
  const demo = COOKBOOK_DEMO[cut];
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  // Whether this mount will play by itself; decided once, on mount.
  const [autoplay] = useState(() => !playedThisVisit && !holdStill());
  const [playing, setPlaying] = useState(false);
  // The replay button waits for the first run to finish; with nothing to
  // run first, it's there from the start.
  const [canReplay, setCanReplay] = useState(!autoplay);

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
  }, [autoplay, reducedMotion, cut]);

  function replay() {
    const video = videoRef.current;
    if (!video) return;
    playedThisVisit = true;
    video.currentTime = 0;
    video.play().catch(() => undefined);
  }

  return (
    <div
      ref={frameRef}
      // Spelled out whole: Tailwind keeps only class names it can find written.
      className={phone ? "rp-cookbook-demo rp-cookbook-demo--phone" : "rp-cookbook-demo"}
      style={{ aspectRatio: `${demo.width} / ${demo.height}` }}
    >
      <video
        // A new element per cut: a phone turned sideways past the breakpoint
        // swaps the recording rather than stretching the other one.
        key={cut}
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
        aria-label="The RecipePrinter cookbook designer: a theme restyles the cover and pages, a recipe switches to a stacked layout, a Holidays chapter is added and a recipe moved into it, then the finished pages."
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCanReplay(true);
        }}
      />
      {!playing && (canReplay || reducedMotion) && (
        <button type="button" className="rp-cookbook-demo__replay" onClick={replay} aria-label="Play the cookbook designer demo again">
          <ReplayIcon size={ICON_SIZE.md} />
        </button>
      )}
    </div>
  );
}
