"use client";

import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/* The page's own header CTA ("Go to printer", "Start a cookbook") steps out of
   the bar when the bar can't hold it beside everything else. A fixed
   breakpoint can't decide that: the label by the logo changes width
   ("Upgrade to Pro", a sale's "Claim offer", nothing for a Pro cook), it moves
   between the left and right groups on phones, and zoom shrinks the room. So
   we add up what's actually in the bar: every visible item at its natural
   width, the gaps the bar really uses, and its padding, and the CTA (with its
   own gap and a little air by the logo) must fit in what's left. The CTA's
   width is remembered from when it last showed, so hiding it doesn't change
   the answer and the bar can't flicker. */
/** Air kept between the CTA and the logo side, beyond the bar's own gap. */
const AIR = 12;
const gapOf = (el: Element) => parseFloat(getComputedStyle(el).columnGap) || 0;

/** The bar's laid-out items: the groups' children, looking through
 *  `display: contents` wrappers, skipping anything not shown. */
function barItems(group: Element, skip: Element): HTMLElement[] {
  const out: HTMLElement[] = [];
  const walk = (el: Element) => {
    if (el === skip || !(el instanceof HTMLElement)) return;
    if (getComputedStyle(el).display === "contents") {
      for (const child of Array.from(el.children)) walk(child);
      return;
    }
    if (el.getBoundingClientRect().width > 0) out.push(el);
  };
  for (const child of Array.from(group.children)) walk(child);
  return out;
}

export function HeaderActionsFit({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const width = useRef(0);
  const [fits, setFits] = useState(true);

  useLayoutEffect(() => {
    const box = ref.current;
    const header = box?.closest("header");
    if (!box || !header) return;
    // The left and right groups; the absolutely-centred title layer (pages
    // that have one) doesn't take room in the row.
    const groups = Array.from(header.children).filter(
      (el) => getComputedStyle(el).position !== "absolute",
    );

    const observer = new ResizeObserver(() => check());
    const check = () => {
      if (box.style.display !== "none") width.current = box.getBoundingClientRect().width;
      const style = getComputedStyle(header);
      let used = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
      let shown = 0;
      for (const group of groups) {
        const items = barItems(group, box);
        if (!items.length) continue;
        if (shown++) used += gapOf(header);
        used += gapOf(group) * (items.length - 1);
        for (const item of items) {
          used += item.getBoundingClientRect().width;
          observer.observe(item);
        }
      }
      // The CTA sits first in the right-hand group, a group gap before the rest.
      const cta = width.current + (box.parentElement ? gapOf(box.parentElement) : 0);
      setFits(used + cta + AIR <= header.clientWidth);
    };

    observer.observe(header);
    check();
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="flex items-center" style={fits ? undefined : { display: "none" }}>
      {children}
    </div>
  );
}
