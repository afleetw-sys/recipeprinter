"use client";

import Image from "next/image";
import Link from "next/link";
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { HOME_HIGHLIGHTS, type HomeHighlight } from "@/lib/homeUseCases";
import { preloadCookbookDemo } from "@/lib/cookbookDemo";

/** Which kind of project the front door is about to start. Recipe cards is
    the default and asks for nothing; Cookbook is the one-project, $19.99,
    unlimited-recipe alternative. */
export type ImportKind = "cards" | "cookbook";

const HomeKindContext = createContext<{
  kind: ImportKind;
  setKind: (kind: ImportKind) => void;
} | null>(null);

/**
 * The homepage's tab choice, for the whole page rather than the panel.
 *
 * The Cookbook tab used to swap only the box under the tabs, so everything
 * around it still talked about recipe cards: the subhead, the holiday banner
 * pitching the cookbook you were already looking at, and a strip of printed
 * cards. A tab that changes one box reads as a banner dropped into the page.
 * This lets the subhead and the photo strip follow it too.
 *
 * The page itself stays a server component: this wraps it, and the parts that
 * change are small client islands inside it.
 */
export function HomeKindProvider({ children }: { children: ReactNode }) {
  const [kind, setKind] = useState<ImportKind>("cards");
  // `/?make=cookbook` opens on the Cookbook tab: a recipe collection's
  // "Start your own collection" lands here (components/collections).
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("make") === "cookbook") setKind("cookbook");
  }, []);
  return <HomeKindContext.Provider value={{ kind, setKind }}>{children}</HomeKindContext.Provider>;
}

/** Falls back to its own state outside the homepage's provider. */
export function useHomeKind() {
  const shared = useContext(HomeKindContext);
  const [kind, setKind] = useState<ImportKind>("cards");
  return shared ?? { kind, setKind };
}

/** The hero's headline, following the tab. Server-rendered as the recipe
    cards line, which is what search engines and a first paint get.
    Clay type. docs/color-roles.md gives everything non-interactive that
    should catch the eye to clay, and this is a phrase to look at rather than
    a thing to click. Clay on this background is 3.44:1, under the 4.5:1 body
    text answers to and over the 3:1 that LARGE text does. The headline is
    800 weight at 44px on a desktop and 28px on a phone, both well past the
    18.66px bold that counts as large, so it holds here and nowhere smaller.
    The design-system audit bans clay as a word outright because that is the
    right default; these two lines are allowlisted there, by their exact
    text, with the same reasoning. */
export function HomeHeadline() {
  const { kind } = useHomeKind();
  return kind === "cookbook" ? (
    <>
      Make a cookbook{" "}
      <span className="text-[var(--cp-accent-warm)]">worth keeping.</span>
    </>
  ) : (
    <>
      Print the recipes{" "}
      <span className="text-[var(--cp-accent-warm)]">worth making again.</span>
    </>
  );
}

/** The hero's second line. Server-rendered as the recipe-cards sentence, which
    is what search engines and a first paint get. */
export function HomeSubhead() {
  const { kind } = useHomeKind();
  return kind === "cookbook"
    ? <>All you need are your recipes. RecipePrinter automatically imports them and designs your cookbook for you.</>
    : (
      <>
        Automatically import recipes from anywhere and have them ready to print in seconds.
        <span className="block mt-cp-2 text-cp-small text-ink-soft/70">Free printing • No account needed</span>
      </>
    );
}

/** A card's line with its phrase linked, in the guides' own link style. */
function LinkedBody({ body, link }: { body: string; link: NonNullable<HomeHighlight["link"]> }) {
  const [before, after] = body.split(link.phrase);
  return (
    <>
      {before}
      <Link href={link.href} className="font-bold text-ink hover:underline">{link.phrase}</Link>
      {after}
    </>
  );
}

/** Three photo cards for whichever thing the tab makes (lib/homeUseCases.ts).
    No heading: the titles carry it. Each title stays on one line (Amelia,
    2026-12-14): the longest wants about 14 of its own em, so in three
    columns its size follows the row's width (2.2cqi) below 1.1rem.
    On a phone they run the full width of the column, not bleeding past it,
    with more room between the cards (Amelia, 2026-12-16: overwhelming
    edge to edge and close together). */
export function HomeHighlights() {
  const { kind } = useHomeKind();
  return (
    <ul key={kind} className="grid gap-12 [container-type:inline-size] md:-mx-3 md:grid-cols-3 md:gap-cp-5 lg:mx-0" aria-label="What RecipePrinter does">
      {HOME_HIGHLIGHTS[kind].map(({ title, body, link, src, alt }) => (
        <li key={title} className="flex flex-col gap-cp-2">
          <div className="relative aspect-[16/9] md:aspect-[4/3] overflow-hidden rounded-2xl bg-line">
            <Image src={src} alt={alt} fill sizes="(max-width: 767px) 92vw, 320px" className="object-cover" />
          </div>
          <h3 className="mt-cp-2 whitespace-nowrap text-[min(1.1rem,7cqi)] font-extrabold leading-tight tracking-[-0.02em] md:text-[min(1.1rem,2.2cqi)]">{title}</h3>
          <p className="text-cp-body leading-relaxed text-ink-soft">{link ? <LinkedBody body={body} link={link} /> : body}</p>
        </li>
      ))}
    </ul>
  );
}

/**
 * The choice between recipe cards and a cookbook, heading the front door's
 * panel (PrinterWorkspace).
 *
 * The selected tab carries a thick accent underline that SLIDES to it rather
 * than each tab drawing its own: one bar, moved, reads as a single control
 * picking between two states. It is measured off the active button's own box,
 * since the two labels aren't the same width. Same technique as
 * `SegmentedControl`'s thumb (components/Controls.tsx); not reused directly
 * because these tabs carry their own padding and dimming.
 */
export function HomeKindTabs({ variant = "hero" }: {
  /** `hero` above the headline; `header` the desktop header's small copy;
      `bar` the phone's top bar (`HomeKindPhoneTabs`). */
  variant?: "hero" | "header" | "bar";
} = {}) {
  const compact = variant !== "hero";
  const bar = variant === "bar";
  const { kind, setKind } = useHomeKind();
  const tabListRef = useRef<HTMLDivElement | null>(null);
  const [tabFill, setTabFill] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const root = tabListRef.current;
    if (!root) return;
    function measure() {
      const active = root!.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!active) return;
      // From the rects, not `offsetLeft`/`offsetWidth`, which round to whole
      // pixels and leave the bar a pixel off at 125% or 150% display scaling.
      const tab = active.getBoundingClientRect();
      if (tab.width <= 0) return;
      const row = root!.getBoundingClientRect();
      setTabFill({ left: tab.left - row.left, width: tab.width });
    }
    measure();
    // Every tab, not just the row: Karla swaps in after the fallback face has
    // drawn the labels, and the fallback is wider on Windows, so whatever
    // resizes a tab moves the bar with it.
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    root.querySelectorAll<HTMLElement>('[role="tab"]').forEach((tab) => observer.observe(tab));
    const fonts = document.fonts;
    fonts?.ready.then(measure).catch(() => undefined);
    fonts?.addEventListener?.("loadingdone", measure);
    return () => {
      observer.disconnect();
      fonts?.removeEventListener?.("loadingdone", measure);
    };
  }, [kind]);

  // The Cookbook tab demo's first frame, fetched while the page sits idle so
  // the tab opens with it already there. One poster of 30 to 75KB, never the
  // video, and skipped for anyone who has asked their browser to save data.
  // Hovering, focusing or pressing the tab starts it sooner if idle hasn't
  // come yet.
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (connection?.saveData) return;
    let idle: number | undefined;
    let timer: number | undefined;
    const schedule = () => {
      // Safari has no requestIdleCallback.
      if (typeof window.requestIdleCallback === "function") idle = window.requestIdleCallback(preloadCookbookDemo, { timeout: 3000 });
      else timer = window.setTimeout(preloadCookbookDemo, 1000);
    };
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    return () => {
      window.removeEventListener("load", schedule);
      if (idle !== undefined) window.cancelIdleCallback(idle);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);

  const tabClass = (selected: boolean) =>
    `relative z-10 flex items-center gap-1 whitespace-nowrap font-bold text-ink transition-opacity duration-200 ease-out ${
      variant === "bar"
        /* Full height to tap; the label rides up by half the underline's
           drop so label and line together sit centred on the bar. */
        ? "h-full pb-[0.55em]"
        : compact ? "px-cp-1 py-cp-1 text-cp-body" : "px-cp-2 pb-cp-2 pt-cp-1 text-cp-body-lg"
    } ${selected ? "opacity-100" : "opacity-45 hover:opacity-70"}`;

  // In a top bar (compact), a tab also takes you back up to the hero: the
  // whole page changes with it, and what changes first is up there.
  const choose = (next: ImportKind) => {
    setKind(next);
    if (compact) window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div
      ref={tabListRef}
      /* In the phone's bar the label sits 2px below the bar's middle, line
         and all: with the line under it, a label dead centre looked high
         (Amelia, 2026-12-18). */
      className={`relative isolate mx-auto flex w-fit ${variant === "bar" ? "h-full translate-y-[2px] gap-cp-5" : compact ? "gap-cp-3" : "gap-cp-4"}`}
      /* In the phone's bar, the small size (Amelia, 2026-12-16), shrinking
         only if the room between the logo and the account runs out: both
         labels at 1px of type are about 10.8px wide, plus the 20px between
         them (no padding: the line is the label's width), which no phone of 320px or more does. */
      style={bar ? { fontSize: "min(var(--cp-fs-small), calc((100cqi - 20px) / 11))" } : undefined}
      role="tablist"
      aria-label="What you're printing"
      data-home-kind-tabs={compact ? undefined : ""}
    >
      {/* In the phone's bar the line sits just under the label, not at the
          bar's foot (Amelia, 2026-12-16: closer to the text). */}
      {tabFill && (
        <span
          aria-hidden
          className={`absolute ${bar ? "top-[calc(50%+0.75em)]" : "bottom-0"} left-0 z-0 bg-[var(--cp-accent)] transition-[transform,width] duration-200 ease-out ${compact ? "h-[2px]" : "h-[3px]"}`}
          style={{ transform: `translateX(${tabFill.left}px)`, width: `${tabFill.width}px` }}
        />
      )}
      <button type="button" role="tab" aria-selected={kind === "cards"} onClick={() => choose("cards")} className={tabClass(kind === "cards")}>
        {variant === "bar" ? "Recipe cards" : "Print recipes"}
      </button>
      <button type="button" role="tab" aria-selected={kind === "cookbook"} onClick={() => choose("cookbook")} onPointerEnter={preloadCookbookDemo} onPointerDown={preloadCookbookDemo} onFocus={preloadCookbookDemo} className={tabClass(kind === "cookbook")}>
        {/* In the phone's bar the tabs name the two things (Amelia,
            2026-12-16): "Recipe cards" and "Cookbook". */}
        {variant === "bar" ? "Cookbook" : "Make a cookbook"}
      </button>
    </div>
  );
}

/**
 * The same two tabs, small, in the middle of the sticky header once the hero's
 * tabs have scrolled up under it (Amelia, 2026-12-14), so the choice stays in
 * reach further down the page. Desktop only (lg and up): a phone's bar carries
 * its own, always shown (`HomeKindPhoneTabs`). Same labels as the hero's tabs. Hidden (and out of the
 * tab order) while the hero's own tabs are on screen, so there is only ever
 * one pair to see.
 */
export function HomeKindHeaderTabs() {
  const [shown, setShown] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  // Tied to the scroll, not a fade on a timer (Amelia, 2026-12-14): there is
  // only ever one pair of tabs to see. When the hero's tabs reach the header,
  // they hand over to this copy in exactly the same spot and size, which then
  // rides up with the scroll, shrinking to its own size, until it lands in the
  // middle of the header and sticks there. Reduced motion gets the swap alone.
  useEffect(() => {
    const tabs = document.querySelector<HTMLElement>("[data-home-kind-tabs]");
    const header = document.querySelector<HTMLElement>(".rp-site-header");
    const wrap = wrapRef.current;
    if (!tabs || !header || !wrap) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    const desktop = window.matchMedia("(min-width: 1024px)");
    let frame = 0;
    const update = () => {
      frame = 0;
      if (!desktop.matches) {
        tabs.style.opacity = "";
        return;
      }
      const rect = tabs.getBoundingClientRect();
      const headerHeight = header.offsetHeight;
      const handedOver = rect.top < headerHeight;
      // How far the hero's tabs' middle is below the header's middle: the
      // copy sits that far down, so it starts where they are and ends centred.
      const below = Math.max(0, rect.top + rect.height / 2 - headerHeight / 2);
      const travel = (headerHeight + rect.height) / 2;
      const progress = handedOver ? 1 - Math.min(1, below / travel) : 0;
      tabs.style.opacity = handedOver ? "0" : "";
      wrap.style.opacity = handedOver ? "1" : "0";
      // The hero's tabs are bigger; start at their size so the hand-over
      // doesn't jump, measured rather than assumed (fonts, zoom).
      const copyWidth = (wrap.firstElementChild as HTMLElement | null)?.offsetWidth || tabs.offsetWidth;
      const start = tabs.offsetWidth / copyWidth;
      wrap.style.transform = handedOver && !still.matches ? `translateY(${below}px) scale(${start - (start - 1) * progress})` : "";
      setShown(handedOver);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame) window.cancelAnimationFrame(frame);
      tabs.style.opacity = "";
    };
  }, []);
  return (
    <div
      ref={wrapRef}
      className={`hidden origin-center opacity-0 will-change-transform lg:block ${shown ? "" : "pointer-events-none"}`}
      aria-hidden={!shown || undefined}
      inert={!shown || undefined}
    >
      <HomeKindTabs variant="header" />
    </div>
  );
}

/**
 * The tabs in a phone's top bar (Amelia, 2026-12-16), in place of the hero's,
 * which the phone layout hides. Always there, unlike the desktop header's
 * copy: a phone has no hero tabs to hand over from. SiteHeader centres this
 * on the bar at 820px and under (`phoneCenter`); this fills the room it is
 * given, which sizes the labels.
 */
export function HomeKindPhoneTabs() {
  return (
    <div className="flex h-full w-full min-w-0 justify-center [container-type:inline-size]">
      <HomeKindTabs variant="bar" />
    </div>
  );
}

