"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { BookIcon, CheckCircleIcon, CheckIcon, CrownIcon, ICON_SIZE, LinkIcon, SpinnerIcon, WaveIcon } from "@/components/icons";
import {
  PARTNER_INVITE_COOKIE,
  type PartnerPerks,
  normalizePartnerCode,
  peekPartnerInvite,
  redeemPartnerInvite,
} from "@/lib/partner";

/** Holds the claimed deal across the reload after a claim, so the page comes back saying what's theirs. */
const CLAIMED_KEY = "rp-partner-claimed";

function inviteCode(): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${PARTNER_INVITE_COOKIE}=([^;]*)`));
  return match ? normalizePartnerCode(decodeURIComponent(match[1])) : null;
}

function forgetInviteCode() {
  document.cookie = `${PARTNER_INVITE_COOKIE}=; path=/; max-age=0`;
}

type View = "loading" | "sign_in" | "claiming" | "claimed" | "not_found" | "already_redeemed" | "failed" | "no_code";

const PRO_BODY = "Every theme, 4×6 cards, printing several recipes at once and no monthly import limit.";

/**
 * What this partner's deal includes, shown before and after claiming. Each partner's deal is their
 * own (lib/partner.ts). Lifetime Pro is tied to the partnership, so it never says "for life".
 */
type Deal = { perks: PartnerPerks; referralLink: string | null };

function perkList({ perks, referralLink }: Deal) {
  const list: { Icon: typeof CrownIcon; title: string; body: string }[] = [];
  if (perks.pro === "lifetime") {
    list.push({ Icon: CrownIcon, title: "RecipePrinter Pro", body: PRO_BODY });
  } else if (perks.pro) {
    const months = perks.pro.months;
    list.push({
      Icon: CrownIcon,
      title: `${months} ${months === 1 ? "month" : "months"} of RecipePrinter Pro`,
      body: PRO_BODY,
    });
  }
  if (perks.cookbooks) {
    const until = perks.untilMs
      ? ` Until ${new Date(perks.untilMs).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.`
      : "";
    if (perks.cookbooks === "unlimited") {
      list.push({
        Icon: BookIcon,
        title: "Free cookbooks",
        body: `Download and print every cookbook you make, as many as you like.${until}`,
      });
    } else {
      const count = perks.cookbooks.count;
      list.push({
        Icon: BookIcon,
        title: count === 1 ? "A free cookbook" : `${count} free cookbooks`,
        body: `${count === 1 ? "Download and print one cookbook you make." : `Download and print ${count} cookbooks you make.`}${until}`,
      });
    }
  }
  if (referralLink) {
    list.push({
      Icon: LinkIcon,
      title: "Your referral link",
      body: `Share recipeprinter.com/p/${referralLink.toLowerCase()} and earn a share of what the cooks you send buy.`,
    });
  }
  return list;
}

function readClaimedDeal(): Deal | null {
  try {
    const stored = sessionStorage.getItem(CLAIMED_KEY);
    return stored ? (JSON.parse(stored) as Deal) : null;
  } catch {
    return null;
  }
}

const COPY: Record<Exclude<View, "loading" | "claiming" | "claimed" | "sign_in">, { title: string; body: string }> = {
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
  const [deal, setDeal] = useState<Deal | null>(null);
  const claimStarted = useRef(false);
  const peekStarted = useRef(false);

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
      // A server from before deals returns no perks; everyone it made got lifetime Pro and every book.
      const claimed: Deal = {
        perks: result.perks ?? { pro: "lifetime", cookbooks: "unlimited", untilMs: null },
        referralLink: result.referralLink ?? null,
      };
      sessionStorage.setItem(CLAIMED_KEY, JSON.stringify(claimed));
      window.location.replace("/partner");
    } catch {
      setView("failed");
    }
  }

  useEffect(() => {
    if (!ready) return;
    const claimed = readClaimedDeal();
    if (claimed?.perks && user) {
      setDeal(claimed);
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
      // Show what this invite gives before they sign in. If it can't be read, the page still
      // welcomes them and the claim says what's theirs afterwards.
      if (!peekStarted.current) {
        peekStarted.current = true;
        peekPartnerInvite(code)
          .then((result) => {
            if (result.ok) setDeal({ perks: result.perks, referralLink: result.referralLink ?? null });
            else {
              if (result.reason === "not_found") forgetInviteCode();
              setView(result.reason);
            }
          })
          .catch(() => undefined);
      }
      return;
    }
    if (claimStarted.current) return;
    claimStarted.current = true;
    void claim(code);
  }, [ready, user]);

  const copy =
    view === "loading" || view === "claiming" || view === "claimed" || view === "sign_in" ? null : COPY[view];

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome="page" />
      <main className="mx-auto w-full max-w-5xl px-cp-4 py-cp-5 sm:px-cp-6 sm:py-cp-7">
        {view === "claimed" ? (
          <div className="mx-auto flex max-w-xl flex-col items-center rounded-xl border border-line bg-card px-cp-4 py-cp-7 text-center sm:px-cp-7">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-100 text-brand-ink">
              <CheckIcon size={32} />
            </span>
            <h1 className="mt-cp-5 text-cp-h2 font-extrabold tracking-[-0.02em]">
              Thank you for partnering with us
            </h1>
            <p className="mt-cp-2 max-w-sm text-cp-body text-ink-soft leading-relaxed">
              Here&apos;s what&apos;s yours now.
            </p>
            <ul className="mt-cp-5 flex flex-col gap-cp-2 text-left">
              {(deal ? perkList(deal) : []).map(({ title }) => (
                <li key={title} className="flex items-center gap-cp-2 text-cp-body text-ink">
                  <CheckCircleIcon size={ICON_SIZE.md} className="shrink-0 text-brand-ink" />
                  {title}
                </li>
              ))}
            </ul>
            <div className="mt-cp-6 flex flex-wrap justify-center gap-cp-3">
              <CookbookStartButton />
              <Link href="/" className="btn btn-secondary">
                Print recipes
              </Link>
            </div>
          </div>
        ) : view === "sign_in" ? (
          <div className="mx-auto max-w-2xl rounded-xl border border-line bg-card px-cp-4 py-cp-6 sm:px-cp-7 sm:py-cp-7">
            <div className="flex flex-col items-center text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-ink">
                <WaveIcon size={24} />
              </span>
              <p className="mt-cp-4 text-cp-label font-semibold uppercase tracking-[0.08em] text-brand-ink">
                RecipePrinter partner
              </p>
              <h1 className="mt-cp-2 text-cp-h2 font-extrabold tracking-[-0.02em]">Welcome</h1>
              <p className="mt-cp-2 max-w-md text-cp-body text-ink-soft leading-relaxed">
                Sign in or create an account and we&apos;ll add your partner perks to it.
              </p>
            </div>
            {deal && (
            <ul className="mt-cp-6 divide-y divide-line rounded-lg border border-line">
              {perkList(deal).map(({ Icon, title, body }) => (
                <li key={title} className="flex items-start gap-cp-3 px-cp-4 py-cp-4">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-ink">
                    <Icon size={ICON_SIZE.md} />
                  </span>
                  <div>
                    <p className="text-cp-body font-semibold text-ink">{title}</p>
                    <p className="mt-0.5 text-cp-small text-ink-soft leading-relaxed">{body}</p>
                  </div>
                </li>
              ))}
            </ul>
            )}
            <div className="mt-cp-6 flex justify-center">
              <button type="button" className="btn btn-primary" onClick={() => setShowLogin(true)}>
                Sign in to claim
              </button>
            </div>
          </div>
        ) : copy ? (
          <div className="flex flex-col items-center rounded-xl border border-line bg-card px-cp-4 py-cp-5 text-center sm:px-cp-6 sm:py-cp-7">
            <BookIcon size={32} className="text-ink-soft" />
            <h1 className="mt-cp-4 text-cp-h2 font-extrabold tracking-[-0.02em]">{copy.title}</h1>
            <p className="mt-cp-2 max-w-sm text-cp-body text-ink-soft leading-relaxed">{copy.body}</p>
            {view === "failed" ? (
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
