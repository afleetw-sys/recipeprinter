"use client";

import { useEffect, useState } from "react";
import { XIcon, ICON_SIZE } from "@/components/icons";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import type { Promo } from "@/lib/promos";

const DISMISS_KEY = "rp.promoDismissed.";

/**
 * A one-line offer above a landing page's hero (lib/promos.ts). Rendered by
 * the server only while the promo runs; this hides it once dismissed, and
 * past `endsAt` for a page that was cached just before the end.
 */
export function PromoBanner({ promo }: { promo: Promo }) {
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let dismissed = false;
    try {
      dismissed = window.localStorage.getItem(DISMISS_KEY + promo.id) === "1";
    } catch {
      // Storage blocked: it just shows.
    }
    if (dismissed || Date.now() >= Date.parse(promo.endsAt)) setHidden(true);
  }, [promo.id, promo.endsAt]);

  if (hidden) return null;

  const at = promo.text.indexOf(promo.linkPhrase);
  const dismiss = () => {
    setHidden(true);
    try {
      window.localStorage.setItem(DISMISS_KEY + promo.id, "1");
    } catch {
      // Hidden for this visit anyway.
    }
  };

  return (
    <aside
      aria-label="Offer"
      className="flex w-full items-center gap-cp-3 rounded-2xl border border-line bg-card py-cp-2 pl-cp-4 pr-cp-2"
    >
      <p className="flex-1 text-cp-small leading-relaxed text-ink">
        {at < 0 ? (
          promo.text
        ) : (
          <>
            {promo.text.slice(0, at)}
            <CookbookStartButton
              variant="link"
              label={promo.linkPhrase}
              query={`?code=${encodeURIComponent(promo.code)}`}
              linkClassName="font-bold text-ink hover:text-accent-ink"
            />
            {promo.text.slice(at + promo.linkPhrase.length)}
          </>
        )}
      </p>
      <button type="button" className="icon-close-btn shrink-0" aria-label="Dismiss" onClick={dismiss}>
        <XIcon size={ICON_SIZE.sm} />
      </button>
    </aside>
  );
}
