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
 * set, and "Customize everything" is a theme, then into Customize for its
 * colours, on the recipe just imported. The last beat ends on that spread
 * with a button to start a cookbook where its caption would be.
 * Each beat's title is a caption over the video's corner, never in it. One cut, the desktop designer, for every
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
  // Not a caption: the last beat is the finished spread, and in its place
  // a button that starts one (Amelia, 2026-12-11).
  ready: "Start my cookbook",
};

/** When each beat starts, in seconds, as compose.mjs prints them. */
const BEATS: readonly (readonly [CookbookDemoBeat, number])[] = [
  ["import", 0],
  ["chapters", 4.5],
  ["customize", 9],
  // As the printed book settles on the left, the start button on the right.
  ["ready", 17.2],
];

export const COOKBOOK_DEMO = {
  src: "/videos/cookbook-designer.mp4",
  start: "/videos/cookbook-designer-start.jpg",
  end: "/videos/cookbook-designer-end.jpg",
  width: 1440,
  height: 900,
  firstBeat: BEATS[0][0],
  lastBeat: BEATS[BEATS.length - 1][0],
};

/** The beat playing at `seconds` in: the last one started. */
export function cookbookDemoBeatAt(seconds: number): CookbookDemoBeat {
  let current = BEATS[0][0];
  for (const [beat, at] of BEATS) if (seconds >= at) current = beat;
  return current;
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
