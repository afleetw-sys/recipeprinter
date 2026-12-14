"use client";

import { useEffect, useRef, useState } from "react";
import {
  ExpandIcon,
  ICON_SIZE,
  PauseIcon,
  PlayIcon,
  ReplayIcon,
  ShrinkIcon,
} from "@/components/icons";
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
 * (lib/cookbookDemo.ts), never part of the video. Once it is playing it is a
 * real player (Amelia, 2026-12-11): pause, start over, a slider to move
 * through it, and full screen, on a bar that shows on hover (always, on a
 * touch screen, which has no hover). When it ends it is back on the finished
 * spread, which is its last frame, with the play button again.
 *
 * Nothing but the poster loads until play is pressed (`preload="none"`), and
 * it only exists on the Cookbook tab, so the Recipe cards tab never
 * downloads it.
 */
export function CookbookDemo({ autoPlay = false }: {
  /** Start playing on mount: set where the demo opens on request (the
      homepage's "See how it works" dialog), so it doesn't ask twice. */
  autoPlay?: boolean;
} = {}) {
  const demo = COOKBOOK_DEMO;
  const frameRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  // Under way: started and not yet ended, whether playing or paused part way.
  const [running, setRunning] = useState(false);
  const [beat, setBeat] = useState<CookbookDemoBeat>("import");
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [fullScreen, setFullScreen] = useState(false);

  // Follow the playhead while playing: timeupdate alone fires only about four
  // times a second, late enough to see a step change after its action, and
  // too seldom for the slider to move smoothly.
  useEffect(() => {
    if (!playing) return;
    const video = videoRef.current;
    if (!video) return;
    let frame = 0;
    const tick = () => {
      follow(video);
      frame = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  useEffect(() => {
    const onChange = () => {
      const doc = document as Document & { webkitFullscreenElement?: Element | null };
      const current = document.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
      setFullScreen(current !== null && current === frameRef.current);
    };
    document.addEventListener("fullscreenchange", onChange);
    document.addEventListener("webkitfullscreenchange", onChange);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      document.removeEventListener("webkitfullscreenchange", onChange);
    };
  }, []);

  function follow(video: HTMLVideoElement) {
    setTime(video.currentTime);
    setBeat(cookbookDemoBeatAt(video.currentTime));
  }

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

  function startOver() {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    follow(video);
    video.play().catch(() => undefined);
  }

  function seek(to: number) {
    const video = videoRef.current;
    if (!video) return;
    // Short of the very end, so dragging there doesn't end the video and
    // take the controls away mid-drag.
    video.currentTime = Math.min(to, Math.max(0, (video.duration || to) - 0.05));
    follow(video);
  }

  function toggleFullScreen() {
    const frame = frameRef.current as
      | (HTMLDivElement & { webkitRequestFullscreen?: () => void })
      | null;
    const video = videoRef.current as
      | (HTMLVideoElement & { webkitEnterFullscreen?: () => void })
      | null;
    if (!frame || !video) return;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => void;
    };
    if (document.fullscreenElement ?? doc.webkitFullscreenElement) {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => undefined);
      else doc.webkitExitFullscreen?.();
      return;
    }
    if (frame.requestFullscreen) frame.requestFullscreen().catch(() => undefined);
    else if (frame.webkitRequestFullscreen) frame.webkitRequestFullscreen();
    // An iPhone can only make the video itself full screen, in its own
    // player, without the captions.
    else video.webkitEnterFullscreen?.();
  }

  // Once, on mount. Muted, so no browser blocks it.
  useEffect(() => {
    if (autoPlay) play();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const caption = running && beat !== "done" ? COOKBOOK_DEMO_TITLES[beat] : null;

  return (
    <figure className="rp-cookbook-demo-figure">
      <div
        ref={frameRef}
        className="rp-cookbook-demo"
        data-running={running || undefined}
        style={fullScreen ? undefined : { aspectRatio: `${demo.width} / ${demo.height}` }}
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
          onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || 0)}
          onPlay={(event) => {
            follow(event.currentTarget);
            setPlaying(true);
            setRunning(true);
          }}
          onPause={() => setPlaying(false)}
          onSeeked={(event) => follow(event.currentTarget)}
          onEnded={() => {
            setPlaying(false);
            setRunning(false);
          }}
        />
        {/* One step at a time, on a card over the video's corner. Not a live
            region: the video's label already says all of it, and a step read
            out every few seconds would talk over the page. */}
        {caption && (
          <div className="rp-cookbook-demo__caption">
            <span key={beat} className="rp-cookbook-demo__caption-text">
              {caption}
            </span>
          </div>
        )}
        {running ? (
          <div className="rp-cookbook-demo__controls">
            <button
              type="button"
              className="rp-cookbook-demo__control"
              onClick={togglePause}
              aria-label={playing ? "Pause" : "Play"}
            >
              {playing ? <PauseIcon size={ICON_SIZE.sm} /> : <PlayIcon size={ICON_SIZE.sm} />}
            </button>
            <button
              type="button"
              className="rp-cookbook-demo__control"
              onClick={startOver}
              aria-label="Start over"
            >
              <ReplayIcon size={ICON_SIZE.sm} />
            </button>
            <input
              type="range"
              className="rp-cookbook-demo__scrub"
              min={0}
              max={duration || 1}
              step={0.01}
              value={Math.min(time, duration || 1)}
              onChange={(event) => seek(Number(event.currentTarget.value))}
              aria-label="Move through the video"
              aria-valuetext={`${clock(time)} of ${clock(duration)}`}
            />
            <span className="rp-cookbook-demo__time" aria-hidden>
              {clock(time)} / {clock(duration)}
            </span>
            <button
              type="button"
              className="rp-cookbook-demo__control"
              onClick={toggleFullScreen}
              aria-label={fullScreen ? "Exit full screen" : "Full screen"}
            >
              {fullScreen ? <ShrinkIcon size={ICON_SIZE.sm} /> : <ExpandIcon size={ICON_SIZE.sm} />}
            </button>
          </div>
        ) : (
          <button type="button" className="btn btn-secondary rp-cookbook-demo__play" onClick={play}>
            <PlayIcon size={ICON_SIZE.sm} />
            See how it works
          </button>
        )}
      </div>
    </figure>
  );
}

function clock(seconds: number): string {
  const whole = Math.floor(seconds || 0);
  return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, "0")}`;
}
