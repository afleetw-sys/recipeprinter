"use client";

import { useEffect, useId, useState, type ReactNode } from "react";
import { CheckCircleIcon, ExternalIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";
import { Select } from "@/components/Select";
import { LEGAL_CONTACT_EMAIL } from "@/lib/legal";
import { PAYOUT_COUNTRIES, payoutDashboardLink, payoutSetupLink, type PartnerPayout } from "@/lib/partner";

const emailUs = (
  <a href={`mailto:${LEGAL_CONTACT_EMAIL}`} className="font-semibold text-brand-ink hover:underline">
    Email us
  </a>
);

const COPY: Record<PartnerPayout["status"], { title: string; body: ReactNode; action: string | null }> = {
  none: {
    title: "Get paid",
    body: "Add your bank details with Stripe, the company that sends our payouts. It takes about five minutes, and we never see your bank or tax details.",
    action: "Set up payouts",
  },
  incomplete: {
    title: "Finish setting up payouts",
    body: "Stripe needs a few more details before we can pay you. What you've earned is safe until then.",
    action: "Continue with Stripe",
  },
  review: {
    title: "Stripe is checking your details",
    body: "This usually takes a few minutes, but it can take a day or two. There's nothing you need to do.",
    action: null,
  },
  ready: {
    title: "Payouts are set up",
    body: "We pay you on the 3rd of each month, once you have $25 or more ready. Stripe has your payouts, bank account and tax forms.",
    action: "Open Stripe",
  },
  unsupported: {
    title: "Stripe can't pay this account",
    body: <>What you&apos;ve earned is still yours. {emailUs} and we&apos;ll work out another way to pay you.</>,
    action: null,
  },
};

const ERRORS: Record<"failed" | "no_email", ReactNode> = {
  failed: "We couldn't open Stripe. Try again in a moment.",
  no_email: <>Your account needs an email address first. {emailUs} and we&apos;ll sort it out.</>,
};

const names = new Intl.DisplayNames(["en"], { type: "region" });
const COUNTRIES = PAYOUT_COUNTRIES.map((code) => ({ code, name: names.of(code) ?? code })).sort((a, b) =>
  a.code === "US" ? -1 : b.code === "US" ? 1 : a.name.localeCompare(b.name),
);

/**
 * A partner's payouts, on their page. Stripe asks for everything on its own pages; this says where
 * they are and opens the right one. Coming back from Stripe loads the page again, which asks the
 * server afresh, so finishing (or leaving halfway) shows without anything to press.
 */
export function PartnerPayouts({ payout }: { payout: PartnerPayout }) {
  const [country, setCountry] = useState(payout.country ?? "US");
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const id = useId();
  const { status } = payout;
  const { title, body, action } = COPY[status];
  const settingUp = status === "none" || status === "incomplete";

  // Back from Stripe with the browser's Back button can restore this page as it was left.
  useEffect(() => {
    const reset = () => setOpening(false);
    window.addEventListener("pageshow", reset);
    return () => window.removeEventListener("pageshow", reset);
  }, []);

  async function open() {
    if (opening) return;
    setOpening(true);
    setError(null);
    try {
      const result = await (settingUp ? payoutSetupLink(country) : payoutDashboardLink());
      if (result.ok) {
        window.location.assign(result.url);
        return;
      }
      setError(result.reason === "no_email" ? "no_email" : "failed");
    } catch {
      setError("failed");
    }
    setOpening(false);
  }

  return (
    <section className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
      <h2 className="flex items-center gap-cp-2 text-cp-body font-extrabold text-ink">
        {status === "ready" && <CheckCircleIcon size={ICON_SIZE.md} className="text-brand-ink" />}
        {title}
      </h2>
      <p className="mt-1 text-cp-small text-ink-soft leading-relaxed">{body}</p>
      {settingUp && (
        <div className="mt-cp-4 max-w-xs">
          <label htmlFor={id} className="field-label">
            Where you live
          </label>
          <Select id={id} className="field" value={country} onChange={(event) => setCountry(event.target.value)}>
            {COUNTRIES.map(({ code, name }) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
          </Select>
          <p className="mt-cp-2 text-cp-small text-ink-soft">
            Not listed? {emailUs} and we&apos;ll work out another way to pay you.
          </p>
        </div>
      )}
      {action && (
        <button
          type="button"
          className={`btn ${settingUp ? "btn-primary" : "btn-secondary"} mt-cp-4`}
          aria-busy={opening}
          disabled={opening}
          onClick={() => void open()}
        >
          {opening ? <SpinnerIcon size={ICON_SIZE.sm} /> : <ExternalIcon size={ICON_SIZE.sm} />}
          {action}
        </button>
      )}
      {error && (
        <p role="alert" className="field-error mt-cp-2">
          {ERRORS[error]}
        </p>
      )}
    </section>
  );
}
