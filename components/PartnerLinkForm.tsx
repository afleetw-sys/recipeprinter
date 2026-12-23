"use client";

import Link from "next/link";
import { useId, useRef, useState, type FormEvent } from "react";
import { BookIcon, CheckIcon, GiftIcon, ICON_SIZE, LinkIcon, SpinnerIcon } from "@/components/icons";
import { cleanLinkName, isLinkName, setPartnerLink } from "@/lib/partner";

const ERRORS = {
  format: "Use 3 to 24 letters, numbers or hyphens, with at least one letter.",
  invalid: "That name can't be used. Try another.",
  taken: "That name's taken. Try another.",
  not_allowed: "We can't make a link for this account. Email us and we'll sort it out.",
  failed: "We couldn't save your link. Try again in a moment.",
};

/**
 * Picks the name in a partner's link, recipeprinter.com/p/{name}. The server decides whether it's
 * free and whether this account may have one (CookPilot's recipePrinterPartnerLink.ts).
 */
export function PartnerLinkForm({
  label = "Your link",
  suggested,
  hint,
  action,
  onSaved,
  onCancel,
}: {
  label?: string;
  suggested: string | null;
  hint: string;
  action: string;
  onSaved: () => Promise<void>;
  onCancel?: () => void;
}) {
  const [name, setName] = useState(suggested?.toLowerCase() ?? "");
  const [error, setError] = useState<keyof typeof ERRORS | null>(null);
  const [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const id = useId();

  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving) return;
    let problem: keyof typeof ERRORS | null = isLinkName(name) ? null : "format";
    if (!problem) {
      setSaving(true);
      try {
        const result = await setPartnerLink(name);
        if (result.ok) await onSaved();
        else problem = result.reason;
      } catch {
        problem = "failed";
      }
      setSaving(false);
    }
    setError(problem);
    if (problem) input.current?.focus();
  }

  return (
    <form noValidate onSubmit={save}>
      <label htmlFor={id} className="field-label">
        {label}
      </label>
      <div className="partner-link-field field">
        <span aria-hidden="true" className="shrink-0 text-ink-soft">
          recipeprinter.com/p/
        </span>
        <input
          ref={input}
          id={id}
          value={name}
          maxLength={24}
          autoCapitalize="none"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          placeholder="yourname"
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-help`}
          onChange={(event) => {
            setName(cleanLinkName(event.target.value));
            setError(null);
          }}
        />
      </div>
      <p
        id={`${id}-help`}
        role={error ? "alert" : undefined}
        className={error ? "field-error mt-cp-2" : "mt-cp-2 text-cp-small text-ink-soft"}
      >
        {error ? ERRORS[error] : hint}
      </p>
      <div className="mt-cp-4 flex flex-wrap gap-cp-3">
        <button type="submit" className="btn btn-primary" aria-busy={saving} disabled={saving}>
          {saving && <SpinnerIcon size={ICON_SIZE.sm} />}
          {action}
        </button>
        {onCancel && (
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}

const POINTS = [
  {
    Icon: LinkIcon,
    title: "Share your link",
    body: "Post it, text it or add it to your page. When you do, say that you earn from it.",
  },
  {
    Icon: BookIcon,
    title: "Earn 20% of what they buy",
    body: "On Pro and Studio plans, cookbooks and gifts, after tax. Plans keep earning when they renew, for 12 months.",
  },
  {
    Icon: CheckIcon,
    title: "Get paid every month",
    body: "To your bank account, once you have $25 or more ready. Each sale is held for 30 days first, in case of a refund.",
  },
  {
    Icon: GiftIcon,
    title: "Keep everything you have",
    body: "Your free access stays the same, however much or little you share.",
  },
];

/** Share and earn (/partner, for someone with a gift): what it is, and joining by picking a link. */
export function PartnerJoin({ suggested, onJoined }: { suggested: string | null; onJoined: () => Promise<void> }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-cp-5">
      <div>
        <h1 className="text-cp-h2 font-extrabold tracking-[-0.02em]">Share RecipePrinter and earn</h1>
        <p className="mt-cp-2 text-cp-body text-ink-soft leading-relaxed">
          Get your own link, and earn when the cooks you send buy something.
        </p>
      </div>
      <ul className="divide-y divide-line rounded-xl border border-line bg-card">
        {POINTS.map(({ Icon, title, body }) => (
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
      <section className="rounded-xl border border-line bg-card p-cp-4 sm:p-cp-5">
        <PartnerLinkForm
          suggested={suggested}
          hint="Pick a name you'll keep. It can't be changed later."
          action="Get my link"
          onSaved={onJoined}
        />
        <p className="mt-cp-3 text-cp-small text-ink-soft">
          Getting a link means you agree to the{" "}
          <Link href="/partner-terms" className="font-semibold text-brand-ink hover:underline">
            partner terms
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
