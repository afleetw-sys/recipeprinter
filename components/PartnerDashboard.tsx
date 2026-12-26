"use client";

import Link from "next/link";
import { useState } from "react";
import { CookbookStartButton } from "@/components/seo/CookbookStartButton";
import { BookIcon, CheckIcon, CrownIcon, ICON_SIZE, LinkIcon } from "@/components/icons";
import { PartnerLinkForm } from "@/components/PartnerLinkForm";
import { PartnerPayouts } from "@/components/PartnerPayouts";
import type { PartnerMe } from "@/lib/partner";

type Partner = Extract<PartnerMe, { partner: true }>;

function untilText(untilMs: number | null): string {
  return untilMs
    ? ` Until ${new Date(untilMs).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })}.`
    : "";
}

/** What the deal includes, in the words /partner used when it was claimed. */
export function dealRows({ perks, cookbooksUsed }: Partner) {
  const rows: { Icon: typeof CrownIcon; title: string; body: string }[] = [];
  if (perks.pro) {
    rows.push({
      Icon: CrownIcon,
      title:
        perks.pro === "lifetime"
          ? "Pro"
          : `${perks.pro.months} ${perks.pro.months === 1 ? "month" : "months"} of Pro`,
      body: "Every theme, 4×6 cards, printing several recipes at once and no monthly import limit.",
    });
  }
  if (perks.cookbooks === "unlimited") {
    rows.push({
      Icon: BookIcon,
      title: "Free cookbooks",
      body: `Download and print every cookbook you make, as many as you like.${untilText(perks.untilMs)}`,
    });
  } else if (perks.cookbooks) {
    const { count } = perks.cookbooks;
    const used = Math.min(count, cookbooksUsed);
    // Says what they can do, not what's left of it: "1 of 1 left" read like a ration.
    const body =
      used === 0
        ? count === 1
          ? "Download and print a cookbook you make."
          : `Download and print ${count} cookbooks you make.`
        : used === count
          ? count === 1
            ? "You've made yours."
            : `You've made all ${count}.`
          : `${count - used} more to make.`;
    rows.push({
      Icon: BookIcon,
      title: count === 1 ? "A free cookbook" : `${count} free cookbooks`,
      body: `${body}${untilText(perks.untilMs)}`,
    });
  }
  return rows;
}

function dollars(cents: number): string {
  return (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" });
}

function Referrals({ referrals }: { referrals: NonNullable<Partner["referrals"]> }) {
  const stats = [
    { label: "Cooks you've sent", value: referrals.accounts.toLocaleString("en-US") },
    { label: "On hold", value: dollars(referrals.pendingCents) },
    { label: "Ready to pay", value: dollars(referrals.readyCents) },
    { label: "Paid so far", value: dollars(referrals.paidCents) },
  ];
  return (
    <section className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
      <h2 className="text-cp-body font-extrabold text-ink">Your referrals</h2>
      <dl className="mt-cp-3 grid grid-cols-2 gap-cp-3 sm:grid-cols-4">
        {stats.map(({ label, value }) => (
          <div key={label} className="rounded-lg border border-line bg-page px-cp-3 py-cp-2">
            <dt className="text-cp-small text-ink-soft">{label}</dt>
            <dd className="mt-0.5 text-cp-body font-extrabold text-ink">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-cp-3 text-cp-small text-ink-soft leading-relaxed">
        You earn on what the cooks you send pay for Pro, Studio and gifts in their first year. Each sale is held for 30 days in
        case of a refund, then paid monthly to your bank account once you have $25 or more ready.
      </p>
    </section>
  );
}

function CopyRow({ label, value, display }: { label: string; value: string; display: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-cp-2 rounded-lg border border-line bg-page px-cp-3 py-cp-2">
      <span className="min-w-0 flex-1 text-cp-body font-semibold text-ink [overflow-wrap:anywhere]">
        {display}
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-compact shrink-0"
        aria-label={`Copy ${label}`}
        onClick={() => {
          void navigator.clipboard
            .writeText(value)
            .then(() => {
              setCopied(true);
              window.setTimeout(() => setCopied(false), 2000);
            })
            .catch(() => undefined);
        }}
      >
        {copied ? <CheckIcon size={ICON_SIZE.sm} /> : null}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

/**
 * A signed-in partner's own page (/partner, from the Partner row in the avatar menu): their
 * referrals and earnings (when they have referral codes), referral link, any discount codes, and
 * what their deal includes. Earnings come from CookPilot's commissions
 * (docs/affiliate-program-plan.md).
 */
export function PartnerDashboard({
  partner,
  welcome,
  onLinkSaved,
}: {
  partner: Partner;
  welcome: boolean;
  onLinkSaved: () => Promise<void>;
}) {
  const [changing, setChanging] = useState(false);
  const link = partner.referralLink ? `https://www.recipeprinter.com/p/${partner.referralLink.toLowerCase()}` : null;
  const rows = dealRows(partner);
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-cp-5">
      <div>
        <p className="text-cp-label font-semibold uppercase tracking-[0.08em] text-brand-ink">RecipePrinter partner</p>
        <h1 className="mt-cp-2 text-cp-h2 font-extrabold tracking-[-0.02em]">
          {welcome ? "Thank you for partnering with us" : "Your partnership"}
        </h1>
      </div>

      {!link && partner.linkOffer && (
        <section className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
          <h2 className="text-cp-body font-extrabold text-ink">Create your referral link</h2>
          <p className="mt-1 text-cp-small text-ink-soft leading-relaxed">
            Cooks who sign up through it are credited to you.
          </p>
          <div className="mt-cp-4">
            <PartnerLinkForm
              suggested={partner.linkOffer.suggested}
              hint="Pick a name you'll keep. It can't be changed later."
              action="Create link"
              onSaved={onLinkSaved}
            />
          </div>
        </section>
      )}

      {(link || partner.discountCodes.length > 0) && (
        <section className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
          {link && (
            <>
              <h2 className="flex items-center gap-cp-2 text-cp-body font-extrabold text-ink">
                <LinkIcon size={ICON_SIZE.md} className="text-brand-ink" />
                Your referral link
              </h2>
              <p className="mt-1 text-cp-small text-ink-soft leading-relaxed">
                Cooks who sign up through it are credited to you.
              </p>
              <div className="mt-cp-3">
                <CopyRow label="referral link" value={link} display={link.replace("https://www.", "")} />
              </div>
              {partner.canChangeLink &&
                (changing ? (
                  <div className="mt-cp-4">
                    <PartnerLinkForm
                      label="New link"
                      suggested={null}
                      hint="You can change it once. Your first link keeps working too."
                      action="Save"
                      onSaved={async () => {
                        await onLinkSaved();
                        setChanging(false);
                      }}
                      onCancel={() => setChanging(false)}
                    />
                  </div>
                ) : (
                  <p className="mt-cp-3 text-cp-small text-ink-soft">
                    Want a different name?{" "}
                    <button
                      type="button"
                      className="font-semibold text-brand-ink hover:underline"
                      onClick={() => setChanging(true)}
                    >
                      Change your link
                    </button>
                  </p>
                ))}
            </>
          )}
          {partner.discountCodes.length > 0 && (
            <div className={link ? "mt-cp-5" : undefined}>
              <h2 className="text-cp-body font-extrabold text-ink">
                {partner.discountCodes.length === 1 ? "Your discount code" : "Your discount codes"}
              </h2>
              <p className="mt-1 text-cp-small text-ink-soft leading-relaxed">
                Cooks get money off at checkout, and it credits you too.
              </p>
              <div className="mt-cp-3 flex flex-col gap-cp-2">
                {partner.discountCodes.map((code) => (
                  <CopyRow key={code} label={`code ${code}`} value={code} display={code} />
                ))}
              </div>
            </div>
          )}
          {partner.earning === "paused" && (
            <p className="mt-cp-4 text-cp-small font-bold text-ink">Referrals are paused for now.</p>
          )}
        </section>
      )}

      {partner.referrals && <Referrals referrals={partner.referrals} />}
      {partner.payout && <PartnerPayouts payout={partner.payout} />}

      <Included rows={rows} />
      <NextSteps />
      <p className="text-cp-small text-ink-soft">
        Your partnership follows the{" "}
        <Link href="/partner-terms" className="font-semibold text-brand-ink hover:underline">
          partner terms
        </Link>
        .
      </p>
    </div>
  );
}

function Included({ rows }: { rows: ReturnType<typeof dealRows> }) {
  if (rows.length === 0) return null;
  return (
    <section className="rounded-xl border border-line bg-card">
      <h2 className="px-cp-4 pt-cp-4 text-cp-body font-extrabold text-ink sm:px-cp-5">What&apos;s included</h2>
      <ul className="mt-cp-2 divide-y divide-line">
        {rows.map(({ Icon, title, body }) => (
          <li key={title} className="flex items-start gap-cp-3 px-cp-4 py-cp-4 sm:px-cp-5">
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
    </section>
  );
}

function NextSteps() {
  return (
    <div className="flex flex-wrap gap-cp-3">
      <CookbookStartButton />
      <Link href="/" className="btn btn-secondary">
        Print recipes
      </Link>
    </div>
  );
}

/**
 * A gift's page (/welcome): what they were given, and nothing about partnering. Gifts are for
 * people offered free use with nothing expected back, so no link, codes or earnings. Joining is in
 * their menu (Share and earn), never here.
 */
export function GiftDashboard({ partner }: { partner: Partner }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-cp-5">
      <div>
        <h1 className="text-cp-h2 font-extrabold tracking-[-0.02em]">You&apos;re in</h1>
        <p className="mt-cp-2 text-cp-body text-ink-soft leading-relaxed">Your account&apos;s ready whenever you are.</p>
      </div>
      <Included rows={dealRows(partner)} />
      <NextSteps />
    </div>
  );
}
