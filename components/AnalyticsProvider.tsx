"use client";

import { Suspense, useEffect } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { capturePageleave, capturePageview, initAnalytics, track } from "@/lib/analytics";
import { reportMetaPageView } from "@/lib/adTags";
import { screenshotShortcutFrom } from "@/lib/screenshotShortcut";
import { rememberDiscountCodeFromUrl } from "@/lib/discountCode";
import { installStaleBuildRecovery } from "@/lib/staleBuildRecovery";

// useSearchParams opts the subtree into client-side rendering, so it has to
// sit behind its own Suspense boundary or every route using this layout is
// forced out of static generation.
function PageviewTracker() {
  const pathname = usePathname();
  const searchParams = useSearchParams();

  // Declared first so init always precedes the first pageview capture.
  useEffect(() => {
    initAnalytics();
  }, []);

  // A tab open across a deploy: reload onto the new build at the first safe
  // moment (lib/staleBuildRecovery). Runs whether or not analytics loads.
  useEffect(() => installStaleBuildRecovery(), []);

  useEffect(() => {
    function handleScreenshotShortcut(event: KeyboardEvent) {
      const shortcut = screenshotShortcutFrom(event);
      if (shortcut) track("screenshot_shortcut_detected", { shortcut });
    }
    window.addEventListener("keydown", handleScreenshotShortcut, true);
    return () => window.removeEventListener("keydown", handleScreenshotShortcut, true);
  }, []);

  // A `?code=` link (an email's FROMPAPRIKA), kept for the cookbook checkout,
  // which may be pages and a sign-in later. Here because this is the one piece
  // of client code on every route; it runs whether or not analytics loads.
  useEffect(() => {
    rememberDiscountCodeFromUrl(window.location.search);
  }, [searchParams]);

  useEffect(() => {
    if (!pathname) return;
    const query = searchParams?.toString();
    const url = `${window.location.origin}${pathname}${query ? `?${query}` : ""}`;
    capturePageview(url);
    // Meta's first PageView came from the inline loader; this sends the
    // route changes after it, once each.
    reportMetaPageView(`${pathname}${query ? `?${query}` : ""}`);
    // The cleanup runs on a route change, which is the moment this pageview
    // actually ended. It does NOT run on a real unload, so posthog-js's own
    // `$pageleave` still covers that case and neither is counted twice.
    return () => capturePageleave(url);
  }, [pathname, searchParams]);

  return null;
}

export function AnalyticsProvider() {
  return (
    <Suspense fallback={null}>
      <PageviewTracker />
    </Suspense>
  );
}
