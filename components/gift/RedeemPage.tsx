"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import Link from "next/link";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { GiftIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";
import { formatGiftCode, normalizeGiftCode } from "@/lib/giftProduct";
import { peekGift, redeemGift, rememberPendingGift, takePendingGift, type PublicGift, type RedeemResult } from "@/lib/gift";
import { track } from "@/lib/analytics";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";

/**
 * /redeem and /redeem/<code>: the address printed on the gift card and the
 * page its QR code opens. Type the code (or arrive with it), sign in, redeem.
 *
 * Signing in on a phone is a redirect that reloads the page, so the code is
 * kept with `rememberPendingGift` and redeemed on the way back.
 */

const FAILURE: Record<Extract<RedeemResult, { ok: false }>["reason"], string> = {
  not_found: "That code doesn't match a gift. Check it against the card and try again.",
  already_redeemed: "This gift has already been redeemed.",
  void: "This gift was refunded, so it can't be redeemed.",
  own_gift: "This is a gift you bought. Send it to the person it's for, and they'll redeem it.",
};

type Outcome = Extract<RedeemResult, { ok: true }>;

export function RedeemPage({ initialCode = "" }: { initialCode?: string }) {
  const auth = useCookPilotAuth();
  // Signed-in state comes from localStorage, which the server can't see, so
  // the first render is signed out on both sides and the account follows.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const user = mounted ? auth.user : null;
  const ready = mounted && auth.ready;
  const [code, setCode] = useState(() => {
    const normalized = normalizeGiftCode(initialCode);
    return normalized ? formatGiftCode(normalized) : initialCode;
  });
  const [preview, setPreview] = useState<PublicGift | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [login, setLogin] = useState(false);
  const resumed = useRef(false);

  // Who it's from and what it is, when the code came in the link.
  useEffect(() => {
    const normalized = normalizeGiftCode(initialCode);
    if (!normalized) return;
    let alive = true;
    peekGift(normalized)
      .then((result) => {
        if (!alive || !result.ok) return;
        setPreview(result.gift);
        track("gift_link_opened", { kind: result.gift.kind, redeemable: result.gift.redeemable });
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [initialCode]);

  const redeem = useCallback(async (raw: string) => {
    setError(null);
    const normalized = normalizeGiftCode(raw);
    if (!normalized) {
      setError("Gift codes are 8 letters and numbers, like ABCD-2345.");
      return;
    }
    setBusy(true);
    try {
      const result = await redeemGift(normalized);
      if (result.ok) {
        track("gift_redeemed", result.kind === "pro_year" ? { kind: result.kind, fulfillment: result.fulfillment } : { kind: result.kind });
        setOutcome(result);
      } else {
        setError(FAILURE[result.reason] ?? FAILURE.not_found);
      }
    } catch (redeemError) {
      console.warn("RecipePrinter: could not redeem a gift", redeemError);
      setError("We couldn't reach the gift service. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }, []);

  // Back from a sign-in redirect with a code to redeem.
  useEffect(() => {
    if (!ready || !user || resumed.current) return;
    resumed.current = true;
    const pending = takePendingGift();
    if (pending?.action === "redeem") {
      setCode(formatGiftCode(pending.code));
      void redeem(pending.code);
    }
  }, [ready, user, redeem]);

  function submit() {
    const normalized = normalizeGiftCode(code);
    if (!user && normalized) {
      rememberPendingGift({ action: "redeem", code: normalized });
      setLogin(true);
      return;
    }
    void redeem(code);
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome="page" />
      <main className="mx-auto w-full max-w-xl px-cp-4 py-cp-6 sm:px-cp-6 sm:py-cp-8">
        <span className="mb-cp-4 inline-flex h-12 w-12 items-center justify-center rounded-full border border-line bg-card text-ink">
          <GiftIcon size={22} />
        </span>
        {outcome ? (
          <Redeemed outcome={outcome} />
        ) : (
          <>
            <h1 className="text-cp-h2-lg font-extrabold leading-[1.08] tracking-[-0.04em]">Redeem a gift</h1>
            <p className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
              {preview
                ? `${preview.fromName ? `${preview.fromName} sent you` : "You've been sent"} ${preview.kind === "cookbook" ? "a cookbook" : "a year of RecipePrinter Pro"}.`
                : "Enter the code from your gift card."}{" "}
              {user ? "It goes on the account you're signed in to." : "You'll sign in or create an account to keep it."}
            </p>
            <form
              className="mt-cp-5 flex flex-col gap-cp-3"
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                submit();
              }}
            >
              <label className="field-label" htmlFor="gift-code">Gift card code</label>
              <input
                id="gift-code"
                className="field font-mono text-cp-body-lg uppercase tracking-[0.12em]"
                value={code}
                autoComplete="off"
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="XXXX-XXXX"
                disabled={busy}
                onChange={(event) => setCode(event.target.value)}
              />
              {error && <p className="field-error" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary self-start" disabled={busy || !code.trim()} aria-busy={busy || undefined}>
                {busy && <SpinnerIcon size={ICON_SIZE.md} />}
                {user ? "Redeem gift" : "Sign in to redeem"}
              </button>
            </form>
          </>
        )}
      </main>
      <SiteFooter />

      {login && !user && (
        <CookPilotLoginDialog
          onClose={() => setLogin(false)}
          onAuthenticated={() => {
            setLogin(false);
            resumed.current = false;
          }}
          intro={{ title: "Sign in to redeem your gift", body: "Your gift goes on your account, so it's there on any device." }}
        />
      )}
    </div>
  );
}

function Redeemed({ outcome }: { outcome: Outcome }) {
  if (outcome.kind === "cookbook") {
    return (
      <>
        <h1 className="text-cp-h2-lg font-extrabold leading-[1.08] tracking-[-0.04em]">Your cookbook is ready</h1>
        <p className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
          {"Start a cookbook and add your recipes. When you're ready to print, your gift unlocks it, with nothing to pay."}
        </p>
        <div className="mt-cp-5">
          <CookbookStartButton />
        </div>
      </>
    );
  }
  const until = outcome.endsAtMs ? new Date(outcome.endsAtMs).toLocaleDateString(undefined, { dateStyle: "long" }) : null;
  return (
    <>
      <h1 className="text-cp-h2-lg font-extrabold leading-[1.08] tracking-[-0.04em]">You have a year of Pro</h1>
      <p className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
        {outcome.fulfillment === "extension"
          ? `Your renewal moved back a year${until ? `, to ${until}` : ""}.`
          : until
            ? `Every theme, 4x6 cards and unlimited imports, until ${until}.`
            : "Every theme, 4x6 cards and unlimited imports. It can take a minute to show on your account."}
      </p>
      <Link href="/" className="btn btn-primary mt-cp-5">
        Start printing
      </Link>
    </>
  );
}
