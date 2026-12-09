// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LazyThumb } from "@/components/print/MobilePagesPanel";
import { LazyRailThumb } from "@/components/print/PageRail";

/**
 * Page thumbnails (the desktop rail and the phone's Pages view) used to stay
 * mounted forever once scrolled past. Each is a full miniature page, so one
 * scroll through a 175-recipe book left ~27,000 extra nodes behind, and every
 * later theme change restyled all of them: 2.2 s became 5.3 s per theme on a
 * fast Mac, 9 s became 29 s at phone speed (docs/perf-audit-2026-12).
 *
 * The rule, for both thumbnail kinds: a thumbnail far from view is unmounted
 * (its placeholder keeps the row's size), and comes back when it nears view.
 */

type Entry = { isIntersecting: boolean };
class FakeObserver {
  static all: FakeObserver[] = [];
  margin: string;
  callback: (entries: Entry[]) => void;
  targets = new Set<Element>();
  constructor(callback: (entries: Entry[]) => void, options?: { rootMargin?: string }) {
    this.callback = callback;
    this.margin = options?.rootMargin ?? "0px";
    FakeObserver.all.push(this);
  }
  observe(el: Element) { this.targets.add(el); }
  unobserve(el: Element) { this.targets.delete(el); }
  disconnect() { this.targets.clear(); }
  takeRecords() { return []; }
}
/** Tells every live observer whether the thumbnail is within its margin.
    `distance` is how far outside the viewport it is, in px. */
function scrollTo(distance: number) {
  act(() => {
    for (const o of FakeObserver.all) {
      if (o.targets.size === 0) continue;
      const margin = parseInt(o.margin, 10) || 0;
      o.callback([{ isIntersecting: distance <= margin }]);
    }
  });
}

function Rail({ children }: { children: React.ReactNode }) {
  const scrollRef = useRef<HTMLElement | null>(null);
  return (
    <LazyRailThumb scrollRef={scrollRef} className="t" placeholder={<i data-testid="placeholder" />}>
      {children}
    </LazyRailThumb>
  );
}

const kinds: Array<[string, (page: React.ReactNode) => React.ReactElement]> = [
  ["rail", (page) => <Rail>{page}</Rail>],
  ["pages view", (page) => <LazyThumb root={null} ready>{page}</LazyThumb>],
];

describe("page thumbnails", () => {
  beforeEach(() => {
    FakeObserver.all = [];
    (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeObserver;
  });
  afterEach(() => {
    cleanup();
    delete (globalThis as unknown as { IntersectionObserver?: unknown }).IntersectionObserver;
  });

  it.each(kinds)("%s: unmounts a thumbnail scrolled far away and brings it back near view", (_kind, make) => {
    const view = render(make(<b data-testid="page" />));
    expect(view.queryByTestId("page")).toBeNull();

    scrollTo(0); // in view
    expect(view.queryByTestId("page")).not.toBeNull();

    scrollTo(10_000); // scrolled far past
    expect(view.queryByTestId("page")).toBeNull();

    scrollTo(0); // back again
    expect(view.queryByTestId("page")).not.toBeNull();
  });
});
