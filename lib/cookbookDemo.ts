/**
 * The homepage Cookbook tab's demo: a recording of the real cookbook designer
 * (/print), made with Playwright against a sample book of recipes written for
 * it, so no one else's words or photos are in it.
 *
 * Two cuts, because the designer itself is two layouts: the desktop one, with
 * its pages rail and settings panel, and the phone one, with its bottom bar
 * and sheets. A phone gets the phone cut rather than a desktop shrunk to
 * unreadable. Each has a poster for its first frame, shown while the video
 * loads, and one for its last, which is what anyone who asks for less motion
 * sees, and what a second visit to the tab opens on.
 */
export type CookbookDemoCut = "desktop" | "phone";

export const COOKBOOK_DEMO: Record<
  CookbookDemoCut,
  { src: string; start: string; end: string; width: number; height: number }
> = {
  desktop: {
    src: "/videos/cookbook-designer-desktop.mp4",
    start: "/videos/cookbook-designer-desktop-start.jpg",
    end: "/videos/cookbook-designer-desktop-end.jpg",
    width: 1440,
    height: 900,
  },
  phone: {
    src: "/videos/cookbook-designer-phone.mp4",
    start: "/videos/cookbook-designer-phone-start.jpg",
    end: "/videos/cookbook-designer-phone-end.jpg",
    width: 600,
    height: 1046,
  },
};

/** Where the phone cut takes over: the site's `sm` breakpoint. */
export const COOKBOOK_DEMO_PHONE_QUERY = "(max-width: 639px)";

let posterRequested = false;

/**
 * Fetch the first frame's poster before the tab is opened, the way the photo
 * it replaced was: the tab is client state, so nothing on it exists until it
 * is tapped. Only the poster (30 to 75 KB). The video itself is never fetched
 * from the Recipe cards tab, so that tab pays nothing for it.
 */
export function preloadCookbookDemo() {
  if (posterRequested || typeof window === "undefined") return;
  posterRequested = true;
  const cut: CookbookDemoCut = window.matchMedia(COOKBOOK_DEMO_PHONE_QUERY).matches ? "phone" : "desktop";
  // Whichever poster the tab will open on: the finished frame for anyone who
  // asked for less motion, since theirs never plays.
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const img = new window.Image();
  img.src = still ? COOKBOOK_DEMO[cut].end : COOKBOOK_DEMO[cut].start;
  img.decode?.().catch(() => undefined);
}
