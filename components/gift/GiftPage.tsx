"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { SiteHeader } from "@/components/SiteHeader";
import { SiteFooter } from "@/components/SiteFooter";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { BookIcon, CheckIcon, CrownIcon, DownloadIcon, ICON_SIZE, LinkIcon, SpinnerIcon } from "@/components/icons";
import { GiftCardDesign } from "@/components/gift/GiftCardDesign";
import { giftCardFace, giftCardQrDataUrl, PRO_YEAR_TERMS } from "@/lib/giftCard";
import { PRO_BENEFITS } from "@/lib/proUpgradeCopy";
import { GIFT_FROM_MAX, GIFT_TO_MAX, giftUrl, type GiftKind } from "@/lib/giftProduct";
import {
  downloadGiftCard,
  myGifts,
  rememberPendingGift,
  takePendingGift,
  waitForGift,
  type BoughtGift,
} from "@/lib/gift";
import { COOKBOOK_PRICE_FALLBACK } from "@/lib/cookbookProduct";
import { PRO_ANNUAL_PRICE_FALLBACK } from "@/lib/proProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { track } from "@/lib/analytics";
import { useSiteOrigin } from "@/lib/useSiteOrigin";

/**
 * /gift: buy a Year of Pro or a Cookbook for someone else, and find gifts
 * already bought. The card preview updates as the buyer types, and is the
 * same component that prints (components/gift/GiftCardDesign).
 *
 * The buyer sends the card themselves: we email no one.
 */

const CHOICES: { kind: GiftKind; title: string; buy: string; blurb: string; price: string; icon: typeof CrownIcon }[] = [
  { kind: "cookbook", title: "A cookbook", buy: "Gift a cookbook", blurb: "One cookbook they build from their own recipes.", price: COOKBOOK_PRICE_FALLBACK, icon: BookIcon },
  { kind: "pro_year", title: "A year of Pro", buy: "Gift a year of Pro", blurb: "Everything in Pro for a year.", price: PRO_ANNUAL_PRICE_FALLBACK.replace(/\s*\/\s*(yr|year)$/i, ""), icon: CrownIcon },
];

type Phase =
  | { step: "idle" }
  | { step: "paying" }
  | { step: "waiting" }
  | { step: "ready"; gift: BoughtGift }
  | { step: "late" };

export function GiftPage() {
  const auth = useCookPilotAuth();
  // Signed-in state comes from localStorage, which the server can't see, so
  // the first render is signed out on both sides and the account follows.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const user = mounted ? auth.user : null;
  const { label: price } = useVisitorPrices();
  const [kind, setKind] = useState<GiftKind>("cookbook");
  const [toName, setToName] = useState("");
  const [fromName, setFromName] = useState("");
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [login, setLogin] = useState(false);
  const [gifts, setGifts] = useState<BoughtGift[] | null>(null);
  const origin = useSiteOrigin();
  // The preview's QR opens /redeem itself: the gift's own link goes on once it's paid for.
  const [sampleQr, setSampleQr] = useState<string | undefined>();
  useEffect(() => {
    let alive = true;
    void giftCardQrDataUrl(`${origin}/redeem`).then((url) => alive && setSampleQr(url));
    return () => {
      alive = false;
    };
  }, [origin]);

  // A gift chosen before a phone's sign-in redirect comes back filled in.
  useEffect(() => {
    const pending = takePendingGift();
    if (pending?.action !== "buy") return;
    setKind(pending.kind);
    setToName(pending.toName);
    setFromName(pending.fromName);
  }, []);

  // Gifts this account already bought. Quiet if the list can't load.
  useEffect(() => {
    if (!user) {
      setGifts(null);
      return;
    }
    let alive = true;
    myGifts()
      .then((list) => alive && setGifts(list))
      .catch((loadError) => {
        console.warn("RecipePrinter: could not load your gifts", loadError);
        if (alive) setGifts([]);
      });
    return () => {
      alive = false;
    };
  }, [user, phase.step]);

  const busy = phase.step === "paying" || phase.step === "waiting";
  const choice = CHOICES.find((option) => option.kind === kind)!;

  async function buy() {
    setError(null);
    if (!user) {
      rememberPendingGift({ action: "buy", kind, toName, fromName });
      setLogin(true);
      return;
    }
    const product = kind === "cookbook" ? "gift_cookbook" : "gift_pro_year";
    setPhase({ step: "paying" });
    try {
      const { identifyRecipePrinterCustomer, purchaseRecipePrinterGift } = await import("@/lib/recipePrinterPurchases");
      await identifyRecipePrinterCustomer(user.uid);
      const giftId = crypto.randomUUID();
      track("purchase_started", { product, customerId: user.uid });
      const result = await purchaseRecipePrinterGift({
        userId: user.uid,
        email: user.email,
        kind,
        giftId,
        toName: toName.trim(),
        fromName: fromName.trim(),
      });
      if (result.cancelled) {
        track("purchase_cancelled", { product, customerId: user.uid });
        setPhase({ step: "idle" });
        return;
      }
      track("purchase_completed", { product, customerId: user.uid });
      setPhase({ step: "waiting" });
      const gift = await waitForGift(giftId);
      setPhase(gift ? { step: "ready", gift: { ...gift, toName: gift.toName ?? toName.trim() } } : { step: "late" });
    } catch (buyError) {
      console.warn("RecipePrinter: gift purchase failed", buyError);
      track("purchase_failed", { product, customerId: user.uid, reason: String(buyError).slice(0, 200) });
      setError(buyError instanceof Error && buyError.message ? buyError.message : "The payment didn't go through. Try again in a moment.");
      setPhase({ step: "idle" });
    }
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome="page" />
      <main className="mx-auto w-full max-w-6xl px-cp-4 py-cp-5 sm:px-cp-6 sm:py-cp-7">
        <header className="mb-cp-5 flex flex-wrap items-end justify-between gap-x-cp-6 gap-y-cp-3 sm:mb-cp-7">
          <div className="max-w-2xl">
            <h1 className="text-cp-h2-lg font-extrabold leading-[1.08] tracking-[-0.04em] sm:text-cp-hero-sm">Gift RecipePrinter</h1>
            <p className="mt-cp-3 text-cp-body-lg leading-relaxed text-ink-soft">
              {"Give a cookbook or a year of Pro. You'll get a card to print or send, with a code they redeem on their own account."}
            </p>
          </div>
          {/* For the one who was given a card and landed here instead of /redeem. */}
          <p className="text-cp-small text-ink-soft">
            Or{" "}
            <Link href="/redeem" className="font-bold text-ink underline underline-offset-2 hover:text-accent-ink">
              redeem your gift card
            </Link>{" "}
            here
          </p>
        </header>

        {phase.step === "ready" ? (
          <GiftReady gift={phase.gift} onAnother={() => setPhase({ step: "idle" })} />
        ) : (
          <div className="grid items-start gap-cp-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-cp-8">
            <form
              className="flex flex-col gap-cp-5"
              onSubmit={(event) => {
                event.preventDefault();
                void buy();
              }}
            >
              <fieldset className="flex flex-col gap-cp-3">
                <legend className="field-label">What would you like to give?</legend>
                <div className="grid gap-cp-3 sm:grid-cols-2">
                  {CHOICES.map((option) => {
                    const Icon = option.icon;
                    const active = option.kind === kind;
                    return (
                      <label key={option.kind} className={`rp-gift-choice${active ? " is-active" : ""}`}>
                        <input
                          type="radio"
                          name="gift-kind"
                          value={option.kind}
                          checked={active}
                          disabled={busy}
                          onChange={() => setKind(option.kind)}
                        />
                        <span className="flex items-center justify-between gap-cp-2">
                          <span className="flex items-center gap-cp-2 font-extrabold text-ink">
                            <Icon size={ICON_SIZE.md} className="shrink-0" />
                            {option.title}
                          </span>
                          <span className="font-bold text-ink">{price(option.price)}</span>
                        </span>
                        <span className="text-cp-small leading-snug text-ink-soft">{option.blurb}</span>
                      </label>
                    );
                  })}
                </div>
                {kind === "pro_year" && (
                <ul className="flex flex-col gap-cp-1 text-cp-small text-ink-soft">
                  {PRO_BENEFITS.map((line) => (
                    <li key={line} className="flex items-start gap-cp-2">
                      <CheckIcon size={ICON_SIZE.sm} className="mt-[3px] shrink-0 text-ink" />
                      {line}
                    </li>
                  ))}
                </ul>
                )}
                {kind === "pro_year" && (
                <p className="text-cp-caption leading-snug text-ink-soft">{PRO_YEAR_TERMS}</p>
                )}
              </fieldset>

              <div className="grid gap-cp-4 sm:grid-cols-2">
                <div>
                  <label className="field-label" htmlFor="gift-to">{"Who's it for?"}</label>
                  <input
                    id="gift-to"
                    className="field"
                    value={toName}
                    maxLength={GIFT_TO_MAX}
                    autoComplete="off"
                    placeholder="Their name"
                    disabled={busy}
                    onChange={(event) => setToName(event.target.value)}
                  />
                </div>
                <div>
                  <label className="field-label" htmlFor="gift-from">{"Who's it from?"}</label>
                  <input
                    id="gift-from"
                    className="field"
                    value={fromName}
                    maxLength={GIFT_FROM_MAX}
                    autoComplete="name"
                    placeholder="Your name"
                    disabled={busy}
                    onChange={(event) => setFromName(event.target.value)}
                  />
                </div>
              </div>

              <div className="flex flex-col items-start gap-cp-2">
                <button type="submit" className="btn btn-primary" disabled={busy} aria-busy={busy || undefined}>
                  {busy && <SpinnerIcon size={ICON_SIZE.md} />}
                  {phase.step === "waiting" ? "Getting your card ready…" : `${choice.buy} for ${price(choice.price)}`}
                </button>
                {user && <p className="text-cp-small text-ink-soft">One-time payment. Gifts never expire.</p>}
                {phase.step === "late" && (
                  <p className="text-cp-small text-ink" role="status">
                    Paid, thank you. Your card is still on its way and will show under Your gifts below in a minute.
                  </p>
                )}
                {error && <p className="field-error" role="alert">{error}</p>}
              </div>
            </form>

            <section aria-label="Card preview" className="order-first lg:sticky lg:top-24 lg:order-none">
              <GiftCardDesign
                className="rp-gift-preview"
                face={giftCardFace({ kind, code: null, toName, fromName }, origin, sampleQr)}
              />
            </section>
          </div>
        )}

        {user && gifts && gifts.length > 0 && <YourGifts gifts={gifts} />}
      </main>
      <SiteFooter />

      {login && !user && (
        <CookPilotLoginDialog
          reason="purchase"
          onClose={() => setLogin(false)}
          onAuthenticated={() => {
            setLogin(false);
            takePendingGift();
          }}
          intro={{ title: "Sign in to buy a gift", body: "Your gifts stay on your account, so you can download the card again any time." }}
        />
      )}
    </div>
  );
}

/** The card with its real code, and the ways to send it. */
function GiftCardActions({ gift }: { gift: BoughtGift }) {
  const [qr, setQr] = useState<string | undefined>();
  const [busy, setBusy] = useState<"pdf" | "png" | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const origin = useSiteOrigin();
  const link = useMemo(() => giftUrl(gift.code, origin), [gift.code, origin]);

  useEffect(() => {
    let alive = true;
    void giftCardQrDataUrl(link).then((url) => alive && setQr(url));
    return () => {
      alive = false;
    };
  }, [link]);

  async function download(output: "pdf" | "png") {
    setError(null);
    setBusy(output);
    track("gift_card_action", { action: "print" });
    try {
      await downloadGiftCard({ kind: gift.kind, code: gift.code, toName: gift.toName, fromName: gift.fromName, output });
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "The card couldn't be made. Try again in a moment.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="flex flex-col gap-cp-4">
      <GiftCardDesign
        className="rp-gift-preview"
        face={giftCardFace({ kind: gift.kind, code: gift.code, toName: gift.toName, fromName: gift.fromName }, origin, qr)}
      />
      <div className="flex flex-wrap gap-cp-2">
        <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => void download("pdf")}>
          {busy === "pdf" ? <SpinnerIcon size={ICON_SIZE.md} /> : <DownloadIcon size={ICON_SIZE.md} />}
          Download to print
        </button>
        <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => void download("png")}>
          {busy === "png" ? <SpinnerIcon size={ICON_SIZE.md} /> : <DownloadIcon size={ICON_SIZE.md} />}
          Download picture
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            void navigator.clipboard.writeText(link).then(() => {
              setCopied(true);
              track("gift_card_action", { action: "copy" });
              window.setTimeout(() => setCopied(false), 2000);
            });
          }}
        >
          {copied ? <CheckIcon size={ICON_SIZE.md} /> : <LinkIcon size={ICON_SIZE.md} />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      {error && <p className="field-error" role="alert">{error}</p>}
    </div>
  );
}

function GiftReady({ gift, onAnother }: { gift: BoughtGift; onAnother: () => void }) {
  return (
    <section className="grid items-start gap-cp-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-cp-8" aria-labelledby="gift-ready-heading">
      <div className="flex flex-col items-start gap-cp-3">
        <h2 id="gift-ready-heading" className="text-cp-h3 font-extrabold">Your gift is ready</h2>
        <p className="text-cp-body leading-relaxed text-ink-soft">
          Print the card or send the picture or link yourself. It stays under Your gifts, so you can download it again any time.
        </p>
        <button type="button" className="btn btn-secondary" onClick={onAnother}>
          Give another gift
        </button>
      </div>
      <GiftCardActions gift={gift} />
    </section>
  );
}

function YourGifts({ gifts }: { gifts: BoughtGift[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section id="your-gifts" className="mt-cp-8 scroll-mt-24 border-t border-line pt-cp-6" aria-labelledby="your-gifts-heading">
      <h2 id="your-gifts-heading" className="text-cp-h3 font-extrabold">Your gifts</h2>
      <ul className="mt-cp-4 flex flex-col divide-y divide-line rounded-lg border border-line bg-card">
        {gifts.map((gift) => (
          <li key={gift.code} className="p-cp-4">
            <div className="flex flex-wrap items-center justify-between gap-cp-3">
              <div>
                <p className="font-bold text-ink">
                  {gift.kind === "cookbook" ? "A cookbook" : "A year of Pro"}
                  {gift.toName ? ` for ${gift.toName}` : ""}
                </p>
                <p className="text-cp-small text-ink-soft">
                  {new Date(gift.purchasedAtMs).toLocaleDateString()} ·{" "}
                  {gift.status === "redeemed" ? "Redeemed" : gift.status === "void" ? "Refunded" : "Not redeemed yet"}
                </p>
              </div>
              {gift.status !== "void" && (
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setOpen(open === gift.code ? null : gift.code)}>
                  {open === gift.code ? "Hide card" : "Show card"}
                </button>
              )}
            </div>
            {open === gift.code && (
              <div className="mt-cp-4 max-w-2xl">
                <GiftCardActions gift={gift} />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
