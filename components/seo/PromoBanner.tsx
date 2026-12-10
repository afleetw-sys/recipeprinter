"use client";

import { useEffect, useState } from "react";
import { XIcon, ICON_SIZE } from "@/components/icons";
import { rememberDiscountCodeFromUrl, rememberedDiscountCode } from "@/lib/discountCode";
import { TOAST_DURATION_MS } from "@/lib/useToast";
import type { Promo } from "@/lib/promos";

const DISMISS_KEY = "rp.promoDismissed.";

/**
 * A one-line offer above a landing page's hero (lib/promos.ts). Rendered by
 * the server only while the promo runs; this hides it once dismissed, and
 * past `endsAt` for a page that was cached just before the end.
 */
export function PromoBanner({ promo }: { promo: Promo }) {
  const [hidden, setHidden] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!toast) return;
    const timeout = window.setTimeout(() => setToast(null), TOAST_DURATION_MS);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  // Seeing the offer is enough for checkout to open with it applied: a cook
  // who read the code and went on to make a book without tapping it had to
  // come back looking for it (2026-12-10). Dismissing the banner hides it, not
  // the discount. A code a link brought (a partner's) is the one they came
  // for, so it's never replaced.
  useEffect(() => {
    if (Date.now() >= Date.parse(promo.endsAt) || rememberedDiscountCode()) return;
    rememberDiscountCodeFromUrl(`?code=${encodeURIComponent(promo.code)}`);
  }, [promo.code, promo.endsAt]);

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

  // Copies the code for the checkout's code field, and remembers it the way a
  // `?code=` link would, so checkout fills it in on the prices it applies to.
  // The toast is the only sign the copy happened: the clipboard can't be seen.
  const copyCode = async () => {
    rememberDiscountCodeFromUrl(`?code=${encodeURIComponent(promo.code)}`);
    const copied = await copyText(promo.code);
    setToast(copied ? `Copied ${promo.code}. Paste it at checkout.` : `Couldn't copy it. The code is ${promo.code}.`);
  };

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
            <button
              type="button"
              className="inline cursor-pointer border-0 bg-transparent p-0 font-bold text-ink hover:text-accent-ink"
              aria-label={`Copy code ${promo.code}`}
              onClick={copyCode}
            >
              {promo.linkPhrase}
            </button>
            {promo.text.slice(at + promo.linkPhrase.length)}
          </>
        )}
      </p>
      <button type="button" className="icon-close-btn shrink-0" aria-label="Dismiss" onClick={dismiss}>
        <XIcon size={ICON_SIZE.sm} />
      </button>
      {/* The print page's toast look (.recipe-toast lives in print.css, which
          only /print loads), drawn here for the one landing-page toast. */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[18px] right-[18px] z-[82] max-w-[min(420px,calc(100vw-36px))] rounded-xl border border-line-strong bg-card px-[14px] py-[12px] text-cp-small font-bold leading-snug text-ink shadow-cp-lg"
        >
          {toast}
        </div>
      )}
    </aside>
  );
}

/** The Clipboard API, then the older selection copy for browsers or embedded
    views that block it (some in-app browsers, an iframe without permission). */
async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fall through to the selection copy.
  }
  try {
    const field = document.createElement("textarea");
    field.value = text;
    field.setAttribute("readonly", "");
    field.style.position = "fixed";
    field.style.opacity = "0";
    document.body.appendChild(field);
    field.select();
    const ok = document.execCommand("copy");
    field.remove();
    return ok;
  } catch {
    return false;
  }
}
