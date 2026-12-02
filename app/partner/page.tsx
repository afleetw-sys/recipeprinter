"use client";

import { useEffect, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { BookIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";
import { PARTNER_INVITE_COOKIE, normalizePartnerCode, redeemPartnerInvite } from "@/lib/partner";

/** Set across the reload after a claim, so the page comes back saying it worked. */
const CLAIMED_KEY = "rp-partner-claimed";

function inviteCode(): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${PARTNER_INVITE_COOKIE}=([^;]*)`));
  return match ? normalizePartnerCode(decodeURIComponent(match[1])) : null;
}

function forgetInviteCode() {
  document.cookie = `${PARTNER_INVITE_COOKIE}=; path=/; max-age=0`;
}

type View = "loading" | "sign_in" | "claiming" | "claimed" | "not_found" | "already_redeemed" | "failed" | "no_code";

const COPY: Record<Exclude<View, "loading" | "claiming">, { title: string; body: string }> = {
  sign_in: {
    title: "Welcome, partner",
    body: "Sign in or create an account to get RecipePrinter Pro for life, and every cookbook free.",
  },
  claimed: {
    title: "You're all set",
    body: "You have RecipePrinter Pro for life, and every cookbook you make is free to download and print.",
  },
  not_found: {
    title: "We couldn't find this invite",
    body: "The link may be incomplete. Ask for a new one and we'll get you set up.",
  },
  already_redeemed: {
    title: "This invite has been claimed",
    body: "It's already linked to another account. Ask for a new link if you need one.",
  },
  failed: {
    title: "We couldn't finish setting up your account",
    body: "Nothing's lost. Try again in a moment.",
  },
  no_code: {
    title: "Open your invite link",
    body: "This page works from the link in your partner invite.",
  },
};

/**
 * Where a partner invite lands (via /partner/{code}). Signed in, the invite is
 * claimed straight away: lifetime Pro and free cookbooks (lib/partner.ts).
 * Afterwards the page reloads once, so RevenueCat's customer is read fresh and
 * the first cookbook already knows they're a partner.
 */
export default function PartnerPage() {
  const { user, ready } = useCookPilotAuth();
  const [view, setView] = useState<View>("loading");
  const [showLogin, setShowLogin] = useState(false);
  const claimStarted = useRef(false);

  async function claim(code: string) {
    setView("claiming");
    try {
      const result = await redeemPartnerInvite(code);
      if (!result.ok) {
        if (result.reason === "not_found") forgetInviteCode();
        setView(result.reason);
        return;
      }
      forgetInviteCode();
      sessionStorage.setItem(CLAIMED_KEY, "1");
      window.location.replace("/partner");
    } catch {
      setView("failed");
    }
  }

  useEffect(() => {
    if (!ready) return;
    if (sessionStorage.getItem(CLAIMED_KEY) && user) {
      setView("claimed");
      return;
    }
    const code = inviteCode();
    if (!code) {
      setView("no_code");
      return;
    }
    if (!user) {
      setView("sign_in");
      return;
    }
    if (claimStarted.current) return;
    claimStarted.current = true;
    void claim(code);
  }, [ready, user]);

  const copy = view === "loading" || view === "claiming" ? null : COPY[view];

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome="page" />
      <main className="mx-auto w-full max-w-5xl px-cp-4 py-cp-5 sm:px-cp-6 sm:py-cp-7">
        {copy ? (
          <div className="flex flex-col items-center rounded-xl border border-line bg-card px-cp-4 py-cp-5 text-center sm:px-cp-6 sm:py-cp-7">
            <BookIcon size={32} className="text-ink-soft" />
            <h1 className="mt-cp-4 text-cp-h2 font-extrabold tracking-[-0.02em]">{copy.title}</h1>
            <p className="mt-cp-2 max-w-sm text-cp-body text-ink-soft leading-relaxed">{copy.body}</p>
            {view === "sign_in" ? (
              <button type="button" className="btn btn-primary mt-cp-5" onClick={() => setShowLogin(true)}>
                Sign in to claim
              </button>
            ) : view === "claimed" ? (
              <div className="mt-cp-5">
                <CookbookStartButton />
              </div>
            ) : view === "failed" ? (
              <button
                type="button"
                className="btn btn-primary mt-cp-5"
                onClick={() => {
                  const code = inviteCode();
                  if (code) void claim(code);
                  else setView("no_code");
                }}
              >
                Try again
              </button>
            ) : null}
          </div>
        ) : (
          <div className="recipe-loading-state min-h-48">
            <SpinnerIcon size={ICON_SIZE.lg} />
            <span>{view === "claiming" ? "Setting up your account…" : "Loading…"}</span>
          </div>
        )}
      </main>

      <SiteFooter />

      {showLogin && !user && (
        <CookPilotLoginDialog
          intro={{
            title: "Create an account or sign in",
            body: "Your partner perks go on the account you sign in with.",
          }}
          onClose={() => setShowLogin(false)}
          onAuthenticated={() => setShowLogin(false)}
        />
      )}
    </div>
  );
}
