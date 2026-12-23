"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { BookIcon, CrownIcon, ICON_SIZE, LinkIcon, SpinnerIcon, WaveIcon } from "@/components/icons";
import {
  PARTNER_INVITE_COOKIE,
  type InviteKind,
  type PartnerMe,
  type PartnerPerks,
  loadPartnerMe,
  normalizePartnerCode,
  peekPartnerInvite,
  redeemPartnerInvite,
} from "@/lib/partner";
import { rememberPartnerRow, type PartnerRow } from "@/lib/partnerMenu";
import { GiftDashboard, PartnerDashboard } from "@/components/PartnerDashboard";
import { PartnerJoin } from "@/components/PartnerLinkForm";

/** Set across the reload after a claim, so the partner page comes back saying thank you. */
const CLAIMED_KEY = "rp-partner-claimed";

function inviteCode(): string | null {
  const match = document.cookie.match(new RegExp(`(?:^|; )${PARTNER_INVITE_COOKIE}=([^;]*)`));
  return match ? normalizePartnerCode(decodeURIComponent(match[1])) : null;
}

function forgetInviteCode() {
  document.cookie = `${PARTNER_INVITE_COOKIE}=; path=/; max-age=0`;
}

type View =
  | "loading"
  | "sign_in"
  | "claiming"
  | "dashboard"
  | "not_found"
  | "already_redeemed"
  | "failed"
  | "no_code"
  | "signed_out";

const PRO_BODY = "Every theme, 4×6 cards, printing several recipes at once and no monthly import limit.";

/**
 * What this partner's deal includes, shown before and after claiming. Each partner's deal is their
 * own (lib/partner.ts). Lifetime Pro is tied to the partnership, so it never says "for life".
 */
type Deal = { perks: PartnerPerks; referralLink: string | null; kind: InviteKind };

function perkList({ perks, referralLink, kind }: Deal) {
  const list: { Icon: typeof CrownIcon; title: string; body: string }[] = [];
  if (perks.pro === "lifetime") {
    list.push({ Icon: CrownIcon, title: "Pro", body: PRO_BODY });
  } else if (perks.pro) {
    const months = perks.pro.months;
    list.push({
      Icon: CrownIcon,
      title: `${months} ${months === 1 ? "month" : "months"} of Pro`,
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
        body: `${count === 1 ? "Download and print a cookbook you make." : `Download and print ${count} cookbooks you make.`}${until}`,
      });
    }
  }
  // Every partner gets a link: this one, or one made from their name when they claim.
  if (kind === "partner") {
    list.push({
      Icon: LinkIcon,
      title: "Your referral link",
      body: `Share ${referralLink ? `recipeprinter.com/p/${referralLink.toLowerCase()}` : "it"} and earn a share of what the cooks you send buy.`,
    });
  }
  return list;
}


type MessageView = Exclude<View, "loading" | "claiming" | "dashboard" | "sign_in">;

const COPY: Record<MessageView, { title: string; body: string }> = {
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
  signed_out: {
    title: "Sign in to see your partner page",
    body: "Your link and codes are on the account you claimed your invite with.",
  },
};

/** Where a gift's wording differs. Nothing on a gift's pages mentions partnering. */
const GIFT_COPY: Partial<Record<MessageView, { title: string; body: string }>> = {
  no_code: {
    title: "Open your invite link",
    body: "This page works from the link we sent you.",
  },
  signed_out: {
    title: "Sign in to see what's yours",
    body: "It's on the account you claimed your invite with.",
  },
};

// A gift has no label: "A gift from RecipePrinter" made it sound like a big favor.
const WORDS: Record<InviteKind, { label: string | null; heading: string; intro: string; login: string }> = {
  partner: {
    label: "RecipePrinter partner",
    heading: "Welcome",
    intro: "Sign in or create an account and we'll add your partner perks to it.",
    login: "Your partner perks go on the account you sign in with.",
  },
  gift: {
    label: null,
    heading: "Welcome to RecipePrinter",
    intro: "Sign in or create an account and we'll get you set up.",
    login: "We'll set you up on the account you sign in with.",
  },
};

function kindOf(raw: InviteKind | undefined): InviteKind {
  return raw === "gift" ? "gift" : "partner";
}

/** The menu row that goes with this account's answer from the server. */
function partnerRowFor(me: PartnerMe): PartnerRow {
  if (!me.partner) return null;
  if (kindOf(me.kind) === "partner") return "partner";
  return me.linkOffer ? "join" : null;
}

/**
 * Where an invite lands: /partner (from /partner/{code}) for a partner, /welcome (from
 * /welcome/{code}) for a gift, and each one's own page afterwards (a partner reaches theirs from
 * the Partner row in the avatar menu). With an invite, signed in, it's claimed straight away
 * (lib/partner.ts), then the page reloads once, so RevenueCat's customer is read fresh and the
 * first cookbook already knows it's free. Without one, they see their deal (and a partner their
 * link and codes). Someone with a gift who opens /partner (Share and earn in the menu) can join
 * there; /welcome never mentions it.
 *
 * The route only sets the starting wording: the invite or account says which kind it really is,
 * so an invite switched from one kind to the other reads right from either link.
 */
export function InviteLanding({ initialKind }: { initialKind: InviteKind }) {
  const { user, ready } = useCookPilotAuth();
  const [kind, setKind] = useState<InviteKind>(initialKind);
  const [view, setView] = useState<View>("loading");
  const [showLogin, setShowLogin] = useState(false);
  const [deal, setDeal] = useState<Deal | null>(null);
  const [me, setMe] = useState<Extract<PartnerMe, { partner: true }> | null>(null);
  const [welcome, setWelcome] = useState(false);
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
      const claimed = kindOf(result.kind);
      if (user) rememberPartnerRow(user.uid, claimed === "partner" ? "partner" : null);
      sessionStorage.setItem(CLAIMED_KEY, "1");
      window.location.replace(claimed === "gift" ? "/welcome" : "/partner");
    } catch {
      setView("failed");
    }
  }

  /** A link was made or changed: show what the server has now. Joining also makes them a partner. */
  async function linkSaved(joined: boolean) {
    const result = await loadPartnerMe();
    if (!result.partner) return;
    if (user) rememberPartnerRow(user.uid, partnerRowFor(result));
    setKind(kindOf(result.kind));
    setWelcome(joined);
    setMe(result);
    if (joined) window.scrollTo(0, 0);
  }

  useEffect(() => {
    if (!ready) return;
    const code = inviteCode();
    if (!code) {
      if (!user) {
        setView("signed_out");
        return;
      }
      setView("loading");
      let cancelled = false;
      loadPartnerMe()
        .then((result) => {
          if (cancelled) return;
          rememberPartnerRow(user.uid, partnerRowFor(result));
          if (!result.partner) {
            setView("no_code");
            return;
          }
          setKind(kindOf(result.kind));
          setWelcome(Boolean(sessionStorage.getItem(CLAIMED_KEY)));
          sessionStorage.removeItem(CLAIMED_KEY);
          setMe(result);
          setView("dashboard");
        })
        .catch(() => {
          if (!cancelled) setView("failed");
        });
      return () => {
        cancelled = true;
      };
    }
    if (!user) {
      setView("sign_in");
      // Show what this invite gives before they sign in. If it can't be read, the page still
      // welcomes them and the claim says what's theirs afterwards.
      if (!peekStarted.current) {
        peekStarted.current = true;
        peekPartnerInvite(code)
          .then((result) => {
            if (result.ok) {
              setKind(kindOf(result.kind));
              setDeal({ perks: result.perks, referralLink: result.referralLink ?? null, kind: kindOf(result.kind) });
            } else {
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
    // The uid, not the User object: Firebase hands over a new one on every token refresh, which
    // would ask the server again. `claim` reads only what these cover.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, user?.uid]);

  const copy =
    view === "loading" || view === "claiming" || view === "dashboard" || view === "sign_in"
      ? null
      : (kind === "gift" && GIFT_COPY[view]) || COPY[view];
  const words = WORDS[kind];

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome="page" />
      <main className="mx-auto w-full max-w-5xl px-cp-4 py-cp-5 sm:px-cp-6 sm:py-cp-7">
        {view === "dashboard" && me ? (
          kind === "partner" ? (
            <PartnerDashboard partner={me} welcome={welcome} onLinkSaved={() => linkSaved(false)} />
          ) : initialKind === "partner" && me.linkOffer ? (
            <PartnerJoin suggested={me.linkOffer.suggested} onJoined={() => linkSaved(true)} />
          ) : (
            <GiftDashboard partner={me} />
          )
        ) : view === "sign_in" ? (
          <div className="mx-auto max-w-2xl rounded-xl border border-line bg-card px-cp-4 py-cp-6 sm:px-cp-7 sm:py-cp-7">
            <div className="flex flex-col items-center text-center">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-brand-50 text-brand-ink">
                <WaveIcon size={24} />
              </span>
              {words.label && (
                <p className="mt-cp-4 text-cp-label font-semibold uppercase tracking-[0.08em] text-brand-ink">
                  {words.label}
                </p>
              )}
              <h1
                className={`${words.label ? "mt-cp-2" : "mt-cp-4"} text-cp-h2 font-extrabold tracking-[-0.02em]`}
              >
                {words.heading}
              </h1>
              <p className="mt-cp-2 max-w-md text-cp-body text-ink-soft leading-relaxed">
                {words.intro}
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
            {kind === "partner" && (
              <p className="mt-cp-3 text-center text-cp-small text-ink-soft">
                Claiming means you agree to the{" "}
                <Link href="/partner-terms" className="font-semibold text-brand-ink hover:underline">
                  partner terms
                </Link>
                .
              </p>
            )}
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
                  else window.location.reload();
                }}
              >
                Try again
              </button>
            ) : view === "signed_out" ? (
              <button type="button" className="btn btn-primary mt-cp-5" onClick={() => setShowLogin(true)}>
                Sign in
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
            body: words.login,
          }}
          onClose={() => setShowLogin(false)}
          onAuthenticated={() => setShowLogin(false)}
        />
      )}
    </div>
  );
}
