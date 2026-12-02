"use client";

import { useEffect, useState } from "react";

/**
 * This site's origin, for the card's printed address and QR link. The real
 * site until mounted (no `window` on the server), then wherever this page is,
 * so a local test card points at localhost.
 */
export function useSiteOrigin(): string {
  const [origin, setOrigin] = useState("https://recipeprinter.com");
  useEffect(() => {
    if (!/(^|\.)recipeprinter\.com$/.test(window.location.hostname)) setOrigin(window.location.origin);
  }, []);
  return origin;
}
