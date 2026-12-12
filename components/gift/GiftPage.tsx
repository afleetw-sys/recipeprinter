"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { SiteHeader } from "@/components/SiteHeader";
import { CookPilotLoginDialog, useCookPilotAuth } from "@/components/CookPilotAuth";
import { IconButton, SelectTile } from "@/components/Controls";
import { Dialog } from "@/components/Dialog";
import { PrintDownloadMenu } from "@/components/print/PrintDownloadMenu";
import { BookIcon, CheckIcon, CrownIcon, ICON_SIZE, InfoIcon, LinkIcon, PrintIcon, SpinnerIcon, XIcon } from "@/components/icons";
import { GiftCardDesign } from "@/components/gift/GiftCardDesign";
import { GiftReveal } from "@/components/gift/GiftReveal";
import { COOKBOOK_GIFT_NOTE, GIFT_CARD_DESIGNS, GIFT_TERMS, giftCardFace, giftCardQrDataUrl, PRO_YEAR_TERMS, STUDIO_GIFT_NOTE } from "@/lib/giftCard";
import type { GiftCardDesignId } from "@/types/recipe";
import { cookbookGiftKind, giftTitle, GIFT_FROM_MAX, GIFT_PURCHASE_EVENT, GIFT_TO_MAX, giftUrl, type GiftKind } from "@/lib/giftProduct";
import { STUDIO_LIVE } from "@/lib/studioProduct";
import {
  downloadGiftCard,
  myGifts,
  giftDesignFor,
  rememberGiftDesign,
  rememberPendingGift,
  takePendingGift,
  waitForGift,
  type BoughtGift,
} from "@/lib/gift";
import { COOKBOOK_PRICE_FALLBACK } from "@/lib/cookbookProduct";
import { PRO_ANNUAL_PRICE_FALLBACK } from "@/lib/proProduct";
import { useVisitorPrices } from "@/lib/visitorCurrency";
import { track } from "@/lib/analytics";
import { GIFT_BOUGHT_KEY } from "@/lib/giftBanner";
import { localStore } from "@/lib/storage";
import { useSiteOrigin } from "@/lib/useSiteOrigin";

/**
 * /gift: buy a Year of Pro or a Cookbook for someone else, and find gifts
 * already bought. The card preview updates as the buyer types, and is the
 * same component that prints (components/gift/GiftCardDesign).
 *
 * The buyer sends the card themselves: we email no one.
 */

type GiftChoice = { kind: GiftKind; title: string; buy: string; blurb: string; price: string; icon: typeof CrownIcon; includes?: string };
const PRO_YEAR_PRICE = PRO_ANNUAL_PRICE_FALLBACK.replace(/\s*\/\s*(yr|year)$/i, "");
// Named by what they give, never by plan (the consolidated plan, D6). Once
// Studio is on sale the cookbook gift is two months of Studio at the same
// price, so the recipient can make as many books as they like in that time.
// Each leads with what they'll make (Amelia, 2026-12-10); the cookbook one
// says "as many as they like", since it's never just one book.
const CHOICES: GiftChoice[] = STUDIO_LIVE
  ? [
      // Amelia's rewrite (2026-12-10): what they'll make, then the plan it
      // comes with on its own line.
      { kind: "studio_2mo", title: "Gift a Cookbook", buy: "Gift a Cookbook", blurb: "Give them everything they need to turn their favorite recipes into beautiful, personalized cookbooks.", includes: "Includes two months of Studio.", price: COOKBOOK_PRICE_FALLBACK, icon: BookIcon },
      { kind: "pro_year", title: "Gift a Year of Pro", buy: "Gift a Year of Pro", blurb: "A whole year of beautiful recipe cards, premium themes, customization and unlimited recipe imports.", includes: "Includes twelve months of Pro.", price: PRO_YEAR_PRICE, icon: CrownIcon },
    ]
  : [
      { kind: "cookbook", title: "A cookbook", buy: "Gift a cookbook", blurb: "One cookbook they build from their own recipes.", price: COOKBOOK_PRICE_FALLBACK, icon: BookIcon },
      { kind: "pro_year", title: "A year of Pro", buy: "Gift a year of Pro", blurb: "Everything in Pro for a year.", price: PRO_YEAR_PRICE, icon: CrownIcon },
    ];
const COOKBOOK_KIND = cookbookGiftKind();

/** The shared Pro dialog, loaded only when "See what's in a year of Pro" is pressed. */
const ProUpgradeDialog = dynamic(() => import("@/components/ProUpgradeDialog").then((module) => module.ProUpgradeDialog), {
  ssr: false,
});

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
  const [kind, setKind] = useState<GiftKind>(COOKBOOK_KIND);
  const [toName, setToName] = useState("");
  const [fromName, setFromName] = useState("");
  const [design, setDesign] = useState<GiftCardDesignId>("classic");
  const [showProDialog, setShowProDialog] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{ to?: string; from?: string }>({});
  const toInputRef = useRef<HTMLInputElement>(null);
  const fromInputRef = useRef<HTMLInputElement>(null);
  const [phase, setPhase] = useState<Phase>({ step: "idle" });
  // Whether the buy bar is held at the bottom of the screen, i.e. the panel
  // runs past it. Only then does it look like a bar (Amelia, 2026-12-01).
  const [buyBarStuck, setBuyBarStuck] = useState(false);
  const buyBarEndRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const end = buyBarEndRef.current;
    if (!end || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => {
      setBuyBarStuck(!entry.isIntersecting && entry.boundingClientRect.top > 0);
    });
    observer.observe(end);
    return () => observer.disconnect();
  }, [phase.step]);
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

  // A gift chosen while signed out, waiting for the account to arrive. Set by
  // the sign-in popup finishing, or by a phone's sign-in redirect bringing the
  // page back; checkout starts once the account is here (Amelia, 2026-12-01:
  // signing in used to leave a filled-in form and nothing else).
  const [buyAfterSignIn, setBuyAfterSignIn] = useState<GiftKind | null>(null);

  // A gift chosen before a phone's sign-in redirect comes back filled in, and
  // goes on to checkout.
  useEffect(() => {
    const pending = takePendingGift();
    if (pending?.action !== "buy") return;
    setKind(pending.kind);
    setToName(pending.toName);
    setFromName(pending.fromName);
    if (pending.design) setDesign(pending.design);
    setBuyAfterSignIn(pending.kind);
  }, []);

  // Gifts this account already bought. Quiet if the list can't load.
  useEffect(() => {
    if (!user) {
      setGifts(null);
      return;
    }
    let alive = true;
    myGifts()
      .then((list) => {
        if (!alive) return;
        setGifts(list);
        // A gift buyer has seen the gift strip's offer through (lib/giftBanner.ts).
        if (list.length > 0) localStore.set(GIFT_BOUGHT_KEY, "1");
      })
      .catch((loadError) => {
        console.warn("RecipePrinter: could not load your gifts", loadError);
        if (alive) setGifts([]);
      });
    return () => {
      alive = false;
    };
  }, [user, phase.step]);

  // Arriving at /gift#your-gifts (Settings' "See all"): the list only exists
  // once it has loaded, after the browser has already looked for the anchor.
  const hasGifts = Boolean(gifts && gifts.length > 0);
  useEffect(() => {
    if (hasGifts && window.location.hash === "#your-gifts") {
      document.getElementById("your-gifts")?.scrollIntoView({ block: "start" });
    }
  }, [hasGifts]);

  useEffect(() => {
    if (!user || !buyAfterSignIn || phase.step !== "idle") return;
    const giftKind = buyAfterSignIn;
    setBuyAfterSignIn(null);
    void buy(giftKind);
    // `buy` is this render's, with the restored names; it isn't a trigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, buyAfterSignIn, phase.step]);

  const busy = phase.step === "paying" || phase.step === "waiting";

  /** Closing the ready (or still-on-its-way) dialog: a fresh form for the next gift. */
  function startOver() {
    setPhase({ step: "idle" });
    setKind(COOKBOOK_KIND);
    setToName("");
    setFromName("");
    setDesign("classic");
    setFieldErrors({});
    setError(null);
  }
  const choice = CHOICES.find((option) => option.kind === kind)!;

  async function buy(giftKind: GiftKind = kind) {
    setError(null);
    // Both names go on the card (Amelia, 2026-12-01): a card "For you" from
    // no one reads like a sample, not a gift.
    // Each under its own field (Amelia, 2026-12-01), and the cursor to the first.
    const missing = {
      to: toName.trim() ? undefined : "Add who it's for.",
      from: fromName.trim() ? undefined : "Add who it's from.",
    };
    if (missing.to || missing.from) {
      setFieldErrors(missing);
      (missing.to ? toInputRef : fromInputRef).current?.focus();
      return;
    }
    if (!user) {
      // Saved for a phone's sign-in redirect (the page reloads), and kept here
      // for the popup: checkout starts when the account arrives, not when the
      // dialog says it's done (it unmounts the moment there's an account).
      rememberPendingGift({ action: "buy", kind: giftKind, toName, fromName, design });
      setBuyAfterSignIn(giftKind);
      setLogin(true);
      return;
    }
    const product = GIFT_PURCHASE_EVENT[giftKind];
    setPhase({ step: "paying" });
    try {
      const { identifyRecipePrinterCustomer, purchaseRecipePrinterGift } = await import("@/lib/recipePrinterPurchases");
      await identifyRecipePrinterCustomer(user.uid);
      const giftId = crypto.randomUUID();
      track("purchase_started", { ...product, customerId: user.uid });
      const result = await purchaseRecipePrinterGift({
        userId: user.uid,
        email: user.email,
        kind: giftKind,
        giftId,
        toName: toName.trim(),
        fromName: fromName.trim(),
        design,
      });
      if (result.cancelled) {
        track("purchase_cancelled", { ...product, customerId: user.uid });
        setPhase({ step: "idle" });
        return;
      }
      track("purchase_completed", { ...product, customerId: user.uid });
      localStore.set(GIFT_BOUGHT_KEY, "1");
      setPhase({ step: "waiting" });
      const gift = await waitForGift(giftId);
      if (gift) rememberGiftDesign(gift.code, design);
      setPhase(gift ? { step: "ready", gift: { ...gift, toName: gift.toName ?? toName.trim() } } : { step: "late" });
    } catch (buyError) {
      console.warn("RecipePrinter: gift purchase failed", buyError);
      track("purchase_failed", { ...product, customerId: user.uid, reason: String(buyError).slice(0, 200) });
      setError(buyError instanceof Error && buyError.message ? buyError.message : "The payment didn't go through. Try again in a moment.");
      setPhase({ step: "idle" });
    }
  }

  return (
    <div className="min-h-screen bg-page text-ink">
      <SiteHeader sticky chrome />
      {/* Laid out like /print (Amelia, 2026-12-01): the card is the work, on
          the tinted canvas; the choices sit in a white panel beside it. */}
      <main className="rp-gift-workspace">
        <section aria-label="Card preview" className="rp-gift-canvas">
          {/* On a phone the preview follows the form on the same ground, so it
              is named; on desktop it is the canvas beside it and needs no label. */}
          <p className="field-label rp-gift-canvas__label">Preview</p>
          <GiftCardDesign
            className="rp-gift-preview"
            face={giftCardFace({ kind, code: null, toName, fromName, design }, origin, sampleQr)}
          />
        </section>

        <aside className="rp-gift-panel">
          <header className="pb-cp-3">
            <h1 className="text-cp-section-sm font-extrabold leading-[1.15] tracking-[-0.03em] sm:text-cp-panel-title sm:leading-[1.1] sm:tracking-[-0.035em]">{STUDIO_LIVE ? "A gift for anyone who loves to cook" : "Give a cookbook or a year of Pro"}</h1>
            <p className="mt-cp-3 text-cp-body leading-relaxed text-ink-soft sm:text-cp-body-lg">
              {STUDIO_LIVE
                ? "Give someone a way to preserve family recipes, design their own cookbooks or create beautiful recipe cards."
                : "You'll get a card to print or send, with a code they redeem on their own account."}
            </p>
            {STUDIO_LIVE && (
              <p className="mt-cp-3 text-cp-small text-ink-soft">
                Personalize a gift card to print or send instantly. No recurring payments.
              </p>
            )}
          </header>

            <form
              className="rp-gift-form flex flex-col"
              // Our own messages, never the browser's (Amelia, 2026-12-01).
              noValidate
              onSubmit={(event) => {
                event.preventDefault();
                void buy();
              }}
            >
              <fieldset className="flex flex-col gap-cp-3">
                <legend className={STUDIO_LIVE ? "mb-cp-3 text-cp-body font-extrabold text-ink" : "field-label mb-cp-3"}>{STUDIO_LIVE ? "Choose your gift" : "What\u2019s the gift?"}</legend>
                <div className="grid gap-cp-3 sm:grid-cols-2">
                  {CHOICES.map((option) => {
                    const Icon = option.icon;
                    const active = option.kind === kind;
                    return (
                      <SelectTile key={option.kind} selected={active} className="rp-gift-tile">
                        <input
                          type="radio"
                          name="gift-kind"
                          className="sr-only"
                          value={option.kind}
                          checked={active}
                          disabled={busy}
                          onChange={() => setKind(option.kind)}
                        />
                        <span className="flex items-center justify-between gap-cp-2">
                          <span className="flex min-w-0 items-center gap-cp-2 font-extrabold">
                            {!STUDIO_LIVE && <Icon size={ICON_SIZE.md} className="shrink-0" />}
                            {option.title}
                          </span>
                          <span className="shrink-0 font-bold">{price(option.price)}</span>
                        </span>
                        <span className="rp-gift-tile__blurb text-cp-caption leading-snug sm:text-cp-small">{option.blurb}</span>
                        {option.includes && (
                          <span className="rp-gift-tile__blurb mt-auto pt-cp-2 text-cp-caption text-ink-soft sm:text-cp-small">{option.includes}</span>
                        )}
                        {/* Pro's benefits in the shared Pro dialog, as the
                            tile's last line (Amelia, 2026-12-01). Pressing it
                            chooses Pro too. */}
                        {option.kind === "pro_year" && !STUDIO_LIVE && (
                          <button
                            type="button"
                            className="self-start text-cp-caption font-bold text-ink underline underline-offset-2 hover:text-accent-ink sm:text-cp-small"
                            onClick={(event) => {
                              event.preventDefault();
                              setKind("pro_year");
                              setShowProDialog(true);
                            }}
                          >
                            See benefits
                          </button>
                        )}
                      </SelectTile>
                    );
                  })}
                </div>
                {/* A note on the chosen gift. Both notes sit in the same cell and
                    only the chosen one shows, so the box is always the taller
                    one's height and switching gifts moves nothing below it
                    (Amelia, 2026-12-01: it jumped on a phone). */}
                {STUDIO_LIVE ? (
                  <div className="rp-gift-callout">
                    <InfoIcon size={ICON_SIZE.md} className="shrink-0" />
                    <span>{GIFT_TERMS}</span>
                  </div>
                ) : (
                <div className="rp-gift-callout">
                  <InfoIcon size={ICON_SIZE.md} className="shrink-0" />
                  <span className="rp-gift-callout__notes">
                    <span aria-hidden={kind === "pro_year"} className={kind !== "pro_year" ? undefined : "invisible"}>
                      {kind === "studio_2mo" ? STUDIO_GIFT_NOTE : COOKBOOK_GIFT_NOTE}
                    </span>
                    <span aria-hidden={kind !== "pro_year"} className={kind === "pro_year" ? undefined : "invisible"}>
                      {PRO_YEAR_TERMS}
                    </span>
                  </span>
                </div>
                )}
              </fieldset>

              <div className="grid grid-cols-2 gap-cp-4">
                <div>
                  <label className="field-label" htmlFor="gift-to">{"Who's it for?"}</label>
                  <input
                    ref={toInputRef}
                    id="gift-to"
                    className="field"
                    value={toName}
                    maxLength={GIFT_TO_MAX}
                    autoComplete="off"
                    placeholder="Their name"
                    disabled={busy}
                    aria-invalid={fieldErrors.to ? true : undefined}
                    aria-describedby={fieldErrors.to ? "gift-to-error" : undefined}
                    onChange={(event) => {
                      setToName(event.target.value);
                      if (fieldErrors.to) setFieldErrors((errors) => ({ ...errors, to: undefined }));
                    }}
                  />
                  {fieldErrors.to && <p id="gift-to-error" className="field-error">{fieldErrors.to}</p>}
                </div>
                <div>
                  <label className="field-label" htmlFor="gift-from">{"Who's it from?"}</label>
                  <input
                    ref={fromInputRef}
                    id="gift-from"
                    className="field"
                    value={fromName}
                    maxLength={GIFT_FROM_MAX}
                    autoComplete="name"
                    placeholder="Your name"
                    disabled={busy}
                    aria-invalid={fieldErrors.from ? true : undefined}
                    aria-describedby={fieldErrors.from ? "gift-from-error" : undefined}
                    onChange={(event) => {
                      setFromName(event.target.value);
                      if (fieldErrors.from) setFieldErrors((errors) => ({ ...errors, from: undefined }));
                    }}
                  />
                  {fieldErrors.from && <p id="gift-from-error" className="field-error">{fieldErrors.from}</p>}
                </div>
              </div>

              <GiftDesignPicker
                value={design}
                onChange={setDesign}
                kind={kind}
                toName={toName}
                fromName={fromName}
                disabled={busy}
              />

              {/* Pinned to the bottom of the screen while the form scrolls, as
                  /print's panel footer is (Amelia, 2026-12-01). */}
              <div className={`rp-gift-buybar flex flex-col gap-cp-3${buyBarStuck ? " is-stuck" : ""}`}>
                <button type="submit" className="btn btn-primary w-full justify-center" disabled={busy} aria-busy={busy || undefined}>
                  {busy && <SpinnerIcon size={ICON_SIZE.md} />}
                  {`${choice.buy} for ${price(choice.price)}`}
                </button>
                {error && <p className="field-error" role="alert">{error}</p>}
                {/* The two other reasons to be here, under the button: a card
                    to redeem, or a gift already bought, whose list sits below
                    the workspace where no one would find it (Amelia, 2026-12-02). */}
                {gifts && gifts.length > 0 ? (
                  <p className="text-center text-cp-caption text-ink-soft sm:text-cp-small">
                    <Link href="/redeem" className="font-bold text-ink underline underline-offset-2 hover:text-accent-ink">
                      Redeem a gift card
                    </Link>
                    <span aria-hidden className="mx-cp-2">·</span>
                    {/* To Settings, where purchases live (Amelia, 2026-12-02). */}
                    <Link href="/account#purchased-gifts" className="font-bold text-ink underline underline-offset-2 hover:text-accent-ink">
                      See purchased gifts
                    </Link>
                  </p>
                ) : (
                  <p className="text-center text-cp-caption text-ink-soft sm:text-cp-small">
                    Or{" "}
                    <Link href="/redeem" className="font-bold text-ink underline underline-offset-2 hover:text-accent-ink">
                      redeem your gift card
                    </Link>{" "}
                    here
                  </p>
                )}
              </div>
              {/* Where the buy bar would sit unpinned: out of view means it is pinned. */}
              <span ref={buyBarEndRef} aria-hidden className="rp-gift-form__end block h-px" />
            </form>
        </aside>
      </main>

      {user && gifts && gifts.length > 0 && (
        <div className="mx-auto w-full max-w-6xl px-cp-4 pb-cp-7 sm:px-cp-6">
          <YourGifts gifts={gifts} />
        </div>
      )}

      {/* Paid; the card is being made. A dialog, not a button label, so it is
          plain that something is happening (Amelia, 2026-12-01). Not shown
          while paying: RevenueCat's checkout is on screen then, and a second
          modal under it would take its keyboard focus. */}
      {phase.step === "waiting" && (
        <Dialog
          onClose={() => undefined}
          closeDisabled
          labelledBy="gift-making-title"
          className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center dialog-scrim p-cp-4"
          panelClassName="relative flex w-full max-w-sm flex-col items-center gap-cp-3 rounded-2xl border border-line bg-card p-cp-6 text-center shadow-cp-lg"
          portal
        >
          <SpinnerIcon size={ICON_SIZE.lg} />
          <h2 id="gift-making-title" className="text-cp-dialog-title font-bold tracking-tight">Making your gift card</h2>
          <p className="text-cp-body leading-relaxed text-ink-soft">This takes a few seconds.</p>
        </Dialog>
      )}

      {/* The card, ready to print or send. Closing it leaves a fresh form. */}
      {phase.step === "ready" && (
        <Dialog
          onClose={startOver}
          labelledBy="gift-ready-title"
          className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center overflow-y-auto dialog-scrim p-cp-4"
          panelClassName="relative w-full max-w-lg rounded-2xl border border-line bg-card px-cp-5 pb-cp-5 pt-14 shadow-cp-lg sm:px-cp-6 sm:pb-cp-6"
          portal
        >
          <IconButton className="absolute right-3 top-3" aria-label="Close" onClick={startOver}>
            <XIcon size={ICON_SIZE.md} />
          </IconButton>
          <GiftCardActions
            gift={phase.gift}
            compact
            reveal
            heading={
              <>
                <h2 id="gift-ready-title" className="text-cp-dialog-title font-bold tracking-tight">
                  {/* Warm, about them (Amelia, 2026-12-02). */}
                  {readyTitle(phase.gift)}
                </h2>
                <p className="mt-cp-2 text-cp-body leading-relaxed text-ink-soft">
                  Print it or send them the picture or link. You&rsquo;ll find it in Purchased gifts whenever you need it.
                </p>
              </>
            }
          />
        </Dialog>
      )}

      {/* Paid, but the card took longer than we wait: it lands in Purchased gifts.
          "Almost ready", not "on its way": nothing is sent (Amelia, 2026-12-01). */}
      {phase.step === "late" && (
        <Dialog
          onClose={startOver}
          labelledBy="gift-late-title"
          className="fixed inset-0 z-[var(--z-dialog)] grid place-items-center dialog-scrim p-cp-4"
          panelClassName="relative w-full max-w-md rounded-2xl border border-line bg-card p-cp-6 shadow-cp-lg"
          portal
        >
          <IconButton className="absolute right-3 top-3" aria-label="Close" onClick={startOver}>
            <XIcon size={ICON_SIZE.md} />
          </IconButton>
          <h2 id="gift-late-title" className="pr-10 text-cp-dialog-title font-bold tracking-tight">Your card is almost ready</h2>
          <p className="mt-cp-3 text-cp-body leading-relaxed text-ink-soft">
            Give it a minute and it&rsquo;ll be in Purchased gifts at the bottom of this page.
          </p>
          <div className="mt-cp-6 flex justify-end">
            <button type="button" className="btn btn-primary" onClick={startOver}>
              Done
            </button>
          </div>
        </Dialog>
      )}

      {/* What a year of Pro includes: information only, closed with the X. */}
      {showProDialog && (
        <ProUpgradeDialog
          variant="gift"
          busy={false}
          cookPilotUser={user}
          title={STUDIO_LIVE ? "What's in a Year of Pro" : "A year of RecipePrinter Pro"}
          onClose={() => setShowProDialog(false)}
          onChoose={() => setShowProDialog(false)}
        />
      )}

      {login && !user && (
        <CookPilotLoginDialog
          reason="purchase"
          onClose={() => {
            setLogin(false);
            // Not signing in after all: no checkout now, or on a later reload.
            setBuyAfterSignIn(null);
            takePendingGift();
          }}
          onAuthenticated={() => {
            setLogin(false);
            // The waiting gift is already in `buyAfterSignIn`.
            takePendingGift();
          }}
          intro={{ title: "Sign in to buy a gift", body: "Your gifts stay on your account, so you can download the card again any time." }}
        />
      )}
    </div>
  );
}

/** The ready dialog's title, the same for both gifts (Amelia, 2026-12-02). The name is required, so the fallback is only for the type. */
function readyTitle(gift: BoughtGift): string {
  const name = gift.toName?.trim();
  return name ? `${name}’s going to love this!` : "They’re going to love this!";
}

/**
 * The card with its real code, and the ways to send it: /print's split
 * button (Print, the print-ready PDF; or a picture), then Copy link as the lesser
 * option. In Purchased gifts the design can still be switched; the ready dialog
 * shows the one they picked (Amelia, 2026-12-01).
 */
export function GiftCardActions({
  gift,
  heading,
  pickDesign = false,
  compact = false,
  reveal = false,
}: {
  gift: BoughtGift;
  heading?: ReactNode;
  pickDesign?: boolean;
  /** The ready dialog's smaller card. */
  compact?: boolean;
  /** Opens out of a gift box, once (the ready dialog). */
  reveal?: boolean;
}) {
  const [qr, setQr] = useState<string | undefined>();
  // The design last chosen on this browser, else the one bought, else Classic. Switchable:
  // the card is drawn from the gift's fields, so any design prints the same gift.
  const [design, setDesign] = useState<GiftCardDesignId>(() => giftDesignFor(gift.code) ?? gift.design ?? "classic");
  function chooseDesign(next: GiftCardDesignId) {
    setDesign(next);
    rememberGiftDesign(gift.code, next);
  }
  const [busy, setBusy] = useState(false);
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

  async function download(output: "pdf" | "png" | "jpg") {
    setError(null);
    setBusy(true);
    track("gift_card_action", { action: "print" });
    try {
      await downloadGiftCard({ kind: gift.kind, code: gift.code, toName: gift.toName, fromName: gift.fromName, design, output });
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "The card couldn't be made. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  }

  const card = (
    <GiftCardDesign
      className={compact ? "rp-gift-preview rp-gift-preview--dialog" : "rp-gift-preview"}
      face={giftCardFace({ kind: gift.kind, code: gift.code, toName: gift.toName, fromName: gift.fromName, design }, origin, qr)}
    />
  );

  return (
    <div className="flex flex-col gap-cp-4">
      {reveal ? <GiftReveal className={compact ? "rp-gift-preview--dialog mx-auto w-full" : ""}>{card}</GiftReveal> : card}
      {pickDesign && (
        <GiftDesignPicker
          value={design}
          onChange={chooseDesign}
          kind={gift.kind}
          toName={gift.toName ?? ""}
          fromName={gift.fromName ?? ""}
          disabled={busy}
        />
      )}
      {/* The ready dialog is centred, card to buttons (Amelia, 2026-12-02). */}
      {heading && <div className={compact ? "text-center" : undefined}>{heading}</div>}
      <div className={`flex flex-wrap gap-cp-2${compact ? " justify-center" : ""}`}>
        <span className="recipe-print-split">
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void download("pdf")}>
            {busy ? <SpinnerIcon size={ICON_SIZE.md} /> : <PrintIcon size={ICON_SIZE.md} />}
            Print
          </button>
          <PrintDownloadMenu primary="pdf" formats={["pdf", "png", "jpg"]} disabled={busy} onDownload={(output) => void download(output)} />
        </span>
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
      {error && <p className={`field-error${compact ? " text-center" : ""}`} role="alert">{error}</p>}
    </div>
  );
}

function YourGifts({ gifts }: { gifts: BoughtGift[] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section id="your-gifts" className="mt-cp-8 scroll-mt-24 border-t border-line pt-cp-6" aria-labelledby="your-gifts-heading">
      <h2 id="your-gifts-heading" className="text-cp-h3 font-extrabold">Purchased gifts</h2>
      <ul className="mt-cp-4 flex flex-col divide-y divide-line rounded-lg border border-line bg-card">
        {gifts.map((gift) => (
          <li key={gift.code} className="p-cp-4">
            <div className="flex flex-wrap items-center justify-between gap-cp-3">
              <div>
                <p className="font-bold text-ink">
                  {giftTitle(gift.kind)}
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
                <GiftCardActions gift={gift} pickDesign />
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * The card designs, each shown as itself: a small live card in a SelectTile
 * (/print's tile toggle), so what's picked is exactly what prints. No names
 * on screen (Amelia, 2026-12-01); each keeps its name for screen readers.
 */
function GiftDesignPicker({
  value,
  onChange,
  kind,
  toName,
  fromName,
  disabled,
}: {
  value: GiftCardDesignId;
  onChange: (design: GiftCardDesignId) => void;
  kind: GiftKind;
  toName: string;
  fromName: string;
  disabled?: boolean;
}) {
  return (
    <fieldset className="flex flex-col">
      <legend className="field-label mb-cp-3">Which card?</legend>
      <div className="rp-gift-designs">
        {GIFT_CARD_DESIGNS.map((option) => {
          const active = option.id === value;
          return (
            <SelectTile key={option.id} selected={active} className="rp-gift-design-tile">
              <input
                type="radio"
                name="gift-design"
                aria-label={option.label}
                className="sr-only"
                value={option.id}
                checked={active}
                disabled={disabled}
                onChange={() => onChange(option.id)}
              />
              <span aria-hidden className="rp-gift-design-tile__card">
                <GiftCardDesign face={giftCardFace({ kind, code: null, toName, fromName, design: option.id })} />
              </span>
            </SelectTile>
          );
        })}
      </div>
    </fieldset>
  );
}
