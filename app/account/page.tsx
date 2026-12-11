"use client";

import { STUDIO_LIVE } from "@/lib/studioProduct";

import { useEffect, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { AccountPersonalDetails } from "@/components/AccountPersonalDetails";
import { AccountProStatus } from "@/components/AccountProStatus";
import { FreePlanCards } from "@/components/FreePlanCards";
import { FreePlanSummary, PlanHeading } from "@/components/AccountPlanCard";
import { AccountIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";

/**
 * Settings: personal details (email, editable name, sign out) and Plan/
 * billing — sign out lives on the identity card, not its own, since it
 * isn't substantial enough to be a third thing on this page and it isn't a
 * plan decision either. Separate from `/projects` — which reader would look
 * for a cookbook under "Account settings"? — even though both are one tap
 * away from the same header avatar (see
 * `components/AccountAvatarButton.tsx`'s dropdown).
 */
export default function AccountPage() {
  const { user, ready } = useCookPilotAuth();
  /** The sign-in dialog, and whether Upgrade is what asked for it. */
  const [login, setLogin] = useState<"account" | "upgrade" | null>(null);
  /**
   * Starts `true` on both server and client so the first render is identical
   * either way — `ready` itself comes from `useCookPilotAuth`'s module-level
   * auth state, which is seeded from a `localStorage` read that doesn't exist
   * during SSR, so branching the render directly on `ready` mismatched the
   * server HTML against the client's first paint (a React hydration error).
   * Flipped in an effect, which only ever runs after hydration, exactly the
   * `loading`-flag pattern `/projects` already uses for the same reason.
   */
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    if (ready) setLoading(false);
  }, [ready]);
  // A link to a section (the menu's usage count goes to #plan) arrives before the section exists, while this page
  // is still loading, so the browser's own jump finds nothing. Settings shows
  // from the top first, then scrolls down to the section, so it's clear where
  // you've landed (Amelia, 2026-10-16). Reduced motion jumps instead.
  useEffect(() => {
    if (loading || !window.location.hash) return;
    const target = document.getElementById(window.location.hash.slice(1));
    if (!target) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0 });
    const timer = window.setTimeout(
      () => target.scrollIntoView({ block: "start", behavior: reduceMotion ? "auto" : "smooth" }),
      reduceMotion ? 0 : 350,
    );
    return () => window.clearTimeout(timer);
  }, [loading]);

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome="page" />
      <main className="mx-auto w-full max-w-5xl px-cp-4 py-cp-5 sm:px-cp-6 sm:py-cp-7">
        <header className="mb-cp-4 flex flex-wrap items-start justify-between gap-cp-4 sm:mb-cp-7">
          <div>
            {/* An account page, not an article: a smaller title on a phone. */}
            <h1 className="text-cp-section-sm font-extrabold tracking-[-0.04em] leading-[1.08] sm:text-cp-hero-sm">Settings</h1>
          </div>
        </header>

        {loading ? (
          <div className="recipe-loading-state min-h-48"><SpinnerIcon size={ICON_SIZE.lg} /><span>Loading…</span></div>
        ) : user ? (
          <>
            <AccountPersonalDetails user={user} />
            <AccountProStatus user={user} />
          </>
        ) : (
          /* Nothing here belongs to a signed-out visitor — no name, no email,
             no plan, no session to end — so the top of the page is the way to
             sign in, where the personal details would be. The account menu's
             Settings row lands here signed out too (see AccountAvatarButton). */
          <>
          <div className="mb-cp-6 flex flex-col items-center rounded-xl border border-line bg-card px-cp-4 py-cp-5 text-center sm:mb-cp-7 sm:px-cp-6 sm:py-cp-7">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--cp-accent-warm)] sm:h-16 sm:w-16">
              <AccountIcon size={24} className="text-[var(--cp-on-accent-warm)]" />
            </div>
            <h2 className="mt-cp-3 text-cp-h2 sm:mt-cp-4 font-extrabold tracking-[-0.02em]">Sign in to see your account</h2>
            <p className="mt-cp-2 max-w-sm text-cp-body text-ink-soft leading-relaxed">
              Your name, plan, and settings are tied to your account. Sign in and they’ll be right here.
            </p>
            <button type="button" className="btn btn-primary mt-cp-4 sm:mt-cp-5" onClick={() => setLogin("account")}>
              Sign in
            </button>
          </div>
          {/* The plans are no secret, so they show signed out too. Upgrade
              asks for sign-in and stops there: the account that signs in may
              already have Pro, and its own Plan section says which. */}
          <section id="plan" className="mb-cp-6 scroll-mt-24 sm:mb-cp-7">
            {STUDIO_LIVE ? (
              <>
                <PlanHeading level={2} />
                <FreePlanSummary yours={false} onUpgrade={() => setLogin("upgrade")} />
              </>
            ) : (
              <>
                <h2 className="mb-cp-3 text-cp-h2 font-extrabold text-ink">Plan</h2>
                <FreePlanCards onUpgrade={() => setLogin("upgrade")} />
              </>
            )}
          </section>
          </>
        )}
      </main>

      <SiteFooter />

      {login && !user && (
        <CookPilotLoginDialog
          onClose={() => setLogin(null)}
          intro={
            login === "upgrade"
              ? {
                  title: "Sign in to upgrade",
                  body: STUDIO_LIVE
                    ? "Your plan is kept with your account, so it's there on this device or another one."
                    : "Pro is kept with your account, so it's there on this device or another one.",
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
