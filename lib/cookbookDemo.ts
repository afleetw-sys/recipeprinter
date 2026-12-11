/**
 * The homepage Cookbook tab's demo (Amelia, 2026-12-11): the real cookbook
 * designer, recorded as a Studio member on a sample book of our own photos,
 * then framed in a window on the flat blue canvas with the camera easing in on
 * each action. Between a raw screen recording (too plain) and the redrawn SEO
 * pictures (too staged): everything on screen is the app as it drew itself.
 * tools/cookbook-demo/ records and composes it, so it can be made again when
 * the designer changes.
 *
 * Four beats at real speed, kept short by doing less rather than doing it
 * quicker (Amelia, 2026-12-11): the cover and full-page photos are already
 * set, and "Customize everything" is three themes restyling an open spread.
 * Each beat's title is listed beside the video, never in it. One cut, the desktop designer, for every
 * screen: it ends close in on a finished spread, which reads at phone width.
 * A poster for its first frame shows while it loads, and one for its last is
 * what anyone who asks for less motion sees, and what a second visit to the
 * tab opens on.
 */
export type CookbookDemoBeat = "import" | "chapters" | "customize" | "ready";

/**
 * The titles, page text beside the video rather than burned into it, so they
 * can be reworded or translated without recording again. Short and plain:
 * what the visitor is watching happen (docs/voice.md).
 */
export const COOKBOOK_DEMO_TITLES: Record<CookbookDemoBeat, string> = {
  import: "Import recipes from anywhere",
  chapters: "Organize with chapters",
  customize: "Customize everything",
  ready: "Ready to print",
};

/** When each beat starts, in seconds, as compose.mjs prints them. */
const BEATS: readonly (readonly [CookbookDemoBeat, number])[] = [
  ["import", 0],
  ["chapters", 5.3],
  ["customize", 10.4],
  ["ready", 17.8],
];

/** The beats in order, for the list beside the video. */
export const COOKBOOK_DEMO_STEPS: readonly CookbookDemoBeat[] = BEATS.map(([beat]) => beat);

export const COOKBOOK_DEMO = {
  src: "/videos/cookbook-designer.mp4",
  start: "/videos/cookbook-designer-start.jpg",
  end: "/videos/cookbook-designer-end.jpg",
  width: 1440,
  height: 900,
  firstBeat: BEATS[0][0],
  lastBeat: BEATS[BEATS.length - 1][0],
};

/** The beat playing at `seconds` in (the last one started), and how far
    through it, 0 to 1; the last beat runs to `duration`. */
export function cookbookDemoBeatAt(seconds: number, duration = Infinity): { beat: CookbookDemoBeat; progress: number } {
  let i = 0;
  BEATS.forEach(([, at], k) => {
    if (seconds >= at) i = k;
  });
  const start = BEATS[i][1];
  const end = BEATS[i + 1]?.[1] ?? duration;
  const progress = Number.isFinite(end) && end > start ? Math.min(1, Math.max(0, (seconds - start) / (end - start))) : 0;
  return { beat: BEATS[i][0], progress };
}

let posterRequested = false;

/**
 * Fetch the first frame's poster before the tab is opened, the way the photo
 * it replaced was: the tab is client state, so nothing on it exists until it
 * is tapped. Only the poster (about 100 KB). The video itself is never
 * fetched from the Recipe cards tab, so that tab pays nothing for it.
 */
export function preloadCookbookDemo() {
  if (posterRequested || typeof window === "undefined") return;
  posterRequested = true;
  // Whichever poster the tab will open on: the finished frame for anyone who
  // asked for less motion, since theirs never plays.
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const img = new window.Image();
  img.src = still ? COOKBOOK_DEMO.end : COOKBOOK_DEMO.start;
  img.decode?.().catch(() => undefined);
}
