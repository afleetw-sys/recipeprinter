"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import Link from "next/link";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { GiftIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";
import { formatGiftCode, giftTitle, giftUrl, isCookbookGift, normalizeGiftCode } from "@/lib/giftProduct";
import { GiftCardDesign } from "@/components/gift/GiftCardDesign";
import { GiftReveal } from "@/components/gift/GiftReveal";
import { giftCardFace, giftCardQrDataUrl, normalizeGiftCardDesign } from "@/lib/giftCard";
import { useSiteOrigin } from "@/lib/useSiteOrigin";
import { peekGift, redeemGift, rememberPendingGift, takePendingGift, type PublicGift, type RedeemResult } from "@/lib/gift";
import { track } from "@/lib/analytics";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { announceProWelcome } from "@/lib/proWelcome";

/**
 * /redeem and /redeem/<code>: the address printed on the gift card and the
 * page its QR code opens. Type the code (or arrive with it), sign in, redeem.
 *
 * Signing in on a phone is a redirect that reloads the page, so the code is
 * kept with `rememberPendingGift` and redeemed on the way back.
 *
 * Most people here have never used RecipePrinter, so the gift comes first:
 * once the code is known (in the link, or typed in full) the page shows their
 * own card and who it's from, before asking them to sign in (Amelia,
 * 2026-12-01).
 */

const FAILURE: Record<Extract<RedeemResult, { ok: false }>["reason"], string> = {
  not_found: "That code doesn't match a gift. Check it against the card and try again.",
  already_redeemed: "This gift has already been redeemed.",
  void: "This gift was refunded, so it can't be redeemed.",
  own_gift: "This is a gift you bought. Send it to the person it's for, and they'll redeem it.",
  // DRAFT, for Amelia's review with the gift terms (D19).
  already_have: "You already have Pro for good, so this gift is still unused. Pass it on to someone who'd love it.",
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
  // The gift the code belongs to, looked up before sign-in.
  // `uid`: who was signed in for the lookup, which says whether they redeemed it.
  const [preview, setPreview] = useState<{ code: string; gift: PublicGift; uid: string | null } | null>(null);
  const [qr, setQr] = useState<string | undefined>();
  const origin = useSiteOrigin();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [login, setLogin] = useState(false);
  // The buyer's own gift, waiting on "keep it yourself?".
  const [ownCode, setOwnCode] = useState<string | null>(null);
  const resumed = useRef(false);
  // A code in the link: the page waits for its card, name and account, then
  // shows them at once, rather than drawing a plain form that the card then
  // pushes down (Amelia, 2026-12-02).
  const linkCode = normalizeGiftCode(initialCode);
  const [linkLooked, setLinkLooked] = useState(!linkCode);

  // Who it's from and what it is, as soon as the code is whole: from the link,
  // or typed in by hand from a printed card.
  const normalizedCode = normalizeGiftCode(code);
  const viewerUid = user?.uid ?? null;
  useEffect(() => {
    // After sign-in is known, so a redeemed gift can say whether it was you.
    if (!ready) return;
    if (!normalizedCode) {
      setPreview(null);
      // A code being typed, or fixed, isn't wrong yet.
      setError((current) => (current === FAILURE.not_found ? null : current));
      return;
    }
    if (preview?.code === normalizedCode && preview.uid === viewerUid) return;
    let alive = true;
    const fromLink = normalizedCode === normalizeGiftCode(initialCode);
    // A beat after the last keystroke, so a fix to one character looks up once.
    const timer = window.setTimeout(() => {
      peekGift(normalizedCode)
        .then((result) => {
          if (!alive) return;
          if (fromLink) setLinkLooked(true);
          if (!result.ok) {
            setPreview(null);
            if (!fromLink) setError(FAILURE.not_found);
            return;
          }
          setError(null);
          setPreview({ code: normalizedCode, gift: result.gift, uid: viewerUid });
          track("gift_link_opened", { kind: result.gift.kind, redeemable: result.gift.redeemable });
        })
        .catch(() => {
          if (alive && fromLink) setLinkLooked(true);
        });
    }, fromLink ? 0 : 300);
    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
    // `preview` is read to skip a code already shown, not to look it up again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [normalizedCode, initialCode, ready, viewerUid]);

  useEffect(() => {
    if (!preview) return;
    let alive = true;
    void giftCardQrDataUrl(giftUrl(preview.code, origin)).then((url) => alive && setQr(url));
    return () => {
      alive = false;
    };
  }, [preview, origin]);

  const redeem = useCallback(async (raw: string, confirmOwn = false) => {
    setError(null);
    setOwnCode(null);
    const normalized = normalizeGiftCode(raw);
    if (!normalized) {
      setError("Gift codes are 8 letters and numbers, like ABCD-2345.");
      return;
    }
    setBusy(true);
    try {
      const result = await redeemGift(normalized, confirmOwn);
      if (!result.ok && result.reason === "own_gift" && !confirmOwn) {
        // The buyer can keep their own gift, once they've said so (Amelia, 2026-12-02).
        setOwnCode(normalized);
      } else if (result.ok) {
        track("gift_redeemed", result.kind === "cookbook" ? { kind: result.kind } : { kind: result.kind, fulfillment: result.fulfillment });
        setOutcome(result);
        // The same "You're on Pro" as a purchase, once the time is on the
        // account (Amelia, 2026-12-02). Not while it's still being granted.
        if (result.kind !== "cookbook" && result.fulfillment !== "pending") announceProWelcome({ gift: true, plan: result.entitlement === "studio" ? "studio" : "pro" });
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
    // Pressable with the box empty: say what's missing instead of greying out.
    if (!code.trim()) {
      setError("Type the code from your gift card.");
      document.getElementById("gift-code")?.focus();
      return;
    }
    const normalized = normalizeGiftCode(code);
    if (!user && normalized) {
      rememberPendingGift({ action: "redeem", code: normalized });
      setLogin(true);
      return;
    }
    void redeem(code);
  }

  const waitingForLink =
    Boolean(linkCode) && (!linkLooked || !ready || (preview?.code === linkCode && !qr));

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome="page" />
      <main className="mx-auto w-full max-w-xl px-cp-4 py-cp-6 sm:px-cp-6 sm:py-cp-8">
        {waitingForLink ? (
          <div className="flex min-h-[60vh] items-center justify-center text-ink-soft" role="status" aria-label="Loading your gift">
            <SpinnerIcon size={ICON_SIZE.lg} />
          </div>
        ) : (
        <>
        {preview ? (
          // Their own card, opened out of a gift box once as it appears
          // (Amelia, 2026-12-02): the one they're holding, or the one in the link.
          <GiftReveal key={preview.code} className="rp-gift-preview mb-cp-6">
            <GiftCardDesign
              className="rp-gift-preview"
              face={giftCardFace(
                {
                  kind: preview.gift.kind,
                  code: preview.code,
                  toName: preview.gift.toName ?? null,
                  fromName: preview.gift.fromName,
                  design: normalizeGiftCardDesign(preview.gift.design),
                },
                origin,
                qr,
              )}
            />
          </GiftReveal>
        ) : (
          <span className="mb-cp-4 inline-flex h-12 w-12 items-center justify-center rounded-full border border-line bg-card text-ink">
            <GiftIcon size={22} />
          </span>
        )}
        {outcome ? (
          <Redeemed outcome={outcome} />
        ) : preview && !preview.gift.redeemable ? (
          // Already redeemed (or refunded): never the form again, which read
          // as a gift still to claim when someone came back to the link
          // (Amelia, 2026-12-02). Test: RedeemPage.test.tsx.
          // One line, nothing else (Amelia, 2026-12-02); a way in only when it's yours.
          <>
            <h1 className="text-cp-h2-lg font-extrabold leading-[1.08] tracking-[-0.04em]">
              {preview.gift.redeemedByYou
                ? "You’ve already redeemed this gift card"
                : preview.gift.refunded
                  ? "This gift card was refunded"
                  : "This gift card has already been redeemed"}
            </h1>
            {preview.gift.redeemedByYou && (
              <div className="mt-cp-5">
                {isCookbookGift(preview.gift.kind) ? (
                  <CookbookStartButton />
                ) : (
                  <Link href="/" className="btn btn-primary">
                    Start adding recipes
                  </Link>
                )}
              </div>
            )}
          </>
        ) : (
          <>
            <h1 className="text-cp-h2-lg font-extrabold leading-[1.08] tracking-[-0.04em]">
              {preview
                ? `${preview.gift.fromName ? `${preview.gift.fromName} gave you` : "You've been given"} ${giftTitle(preview.gift.kind).toLowerCase().replace("pro", "Pro")}`
                : "Redeem a gift"}
            </h1>
            <p className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
              {preview
                ? preview.gift.kind === "studio_2mo"
                  ? "Two months to turn your favorite recipes into as many printed cookbooks as you like. Start whenever you're ready. There's nothing to pay, and nothing renews."
                  : preview.gift.kind === "cookbook"
                  ? "Turn your favorite recipes into a printed cookbook. Start whenever you're ready, and there's nothing to pay."
                  : "A year of Pro: recipe cards in every theme and size, with unlimited recipe imports. There's nothing to pay, and nothing renews."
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
                aria-invalid={error ? true : undefined}
                onChange={(event) => setCode(event.target.value)}
              />
              {error && <p className="field-error" role="alert">{error}</p>}
              <button type="submit" className="btn btn-primary self-start" disabled={busy} aria-busy={busy || undefined}>
                {busy && <SpinnerIcon size={ICON_SIZE.md} />}
                {user ? "Redeem gift" : "Sign in to redeem"}
              </button>
            </form>
          </>
        )}
        </>
        )}
      </main>
      <SiteFooter />

      <ConfirmDialog
        open={ownCode !== null}
        tone="primary"
        title="Keep this gift for yourself?"
        description="You bought this gift. If you redeem it, it's yours, and the code won't work for anyone else."
        confirmLabel="Redeem it myself"
        busy={busy}
        onCancel={() => setOwnCode(null)}
        onConfirm={() => {
          if (ownCode) void redeem(ownCode, true);
        }}
      />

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
  // Studio, given outright (Gift a Cookbook once Studio is on sale) or as
  // the plan a Year gift extended for a Studio member (decision D6).
  if (outcome.kind === "studio_2mo" || outcome.entitlement === "studio") {
    return (
      <>
        <h1 className="text-cp-h2-lg font-extrabold leading-[1.08] tracking-[-0.04em]">
          {outcome.kind === "studio_2mo" ? "Your cookbook gift is ready" : "Your gift is on your plan"}
        </h1>
        <p className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
          {outcome.fulfillment === "extension"
            ? `Your Studio renewal moved back${until ? `, to ${until}` : ""}.`
            : until
              ? `Make and download as many cookbooks as you like, with every Studio tool, until ${until}.`
              : "Make and download as many cookbooks as you like, with every Studio tool. It can take a minute to show on your account."}
        </p>
        <div className="mt-cp-5">
          <CookbookStartButton />
        </div>
      </>
    );
  }
  return (
    <>
      <h1 className="text-cp-h2-lg font-extrabold leading-[1.08] tracking-[-0.04em]">
        Your year of Pro has started
      </h1>
      <p className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
        {outcome.fulfillment === "extension"
          ? `Your renewal moved back a year${until ? `, to ${until}` : ""}.`
          : until
            ? `Every theme, 4×6 cards and unlimited imports, until ${until}.`
            : "Every theme, 4×6 cards and unlimited imports. It can take a minute to show on your account."}
      </p>
      {/* Straight to making something: the homepage opens on adding a recipe
          (Amelia, 2026-12-01). */}
      <Link href="/" className="btn btn-primary mt-cp-5">
        Start adding recipes
      </Link>
    </>
  );
}
