"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Dialog } from "@/components/Dialog";
import { useCookPilotAuth } from "@/components/CookPilotAuth";
import { pageContext } from "@/components/FeedbackButton";
import { ICON_SIZE, SpinnerIcon, XIcon } from "@/components/icons";
import { submitPrinterFeedback } from "@/lib/feedback";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The FAQ's "Don't see your question?" (Amelia, 2026-11-29): a small bar that
 * floats at the foot of the page and opens a box to ask one, and we follow up
 * by email. Signed in, the account's email is used; signed out, one is needed,
 * since a question nobody can be answered at is a question asked into a void.
 *
 * Questions land with the rest of the feedback (lib/feedback.ts), type "other"
 * with the FAQ as their page, so reading them is the same Firebase console
 * list. They take the values firestore.rules already allows: those rules cover
 * the whole shared project, and a new source would mean redeploying them.
 */
export function FaqAskBar() {
  const [open, setOpen] = useState(false);
  return (
    <>
      {/* Room under the last of the page, so the bar never sits on top of it. */}
      <div aria-hidden className="h-[84px]" />
      <div className="faq-ask-bar no-print">
        <span className="faq-ask-bar__text">Don&apos;t see your question?</span>
        <button type="button" className="btn btn-primary btn-compact" onClick={() => setOpen(true)}>
          Ask us
        </button>
      </div>
      <FaqAskDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function FaqAskDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { user } = useCookPilotAuth();
  const accountEmail = user?.email ?? null;
  const [question, setQuestion] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ field: "question" | "email" | "send"; message: string } | null>(null);
  const [sent, setSent] = useState(false);
  const questionId = useId();
  const emailId = useId();
  const questionRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSent(false);
    setError(null);
    questionRef.current?.focus();
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const trimmed = question.trim();
    const replyTo = accountEmail ?? email.trim();
    if (trimmed.length < 5) {
      setError({ field: "question", message: "Write your question first." });
      return;
    }
    if (!accountEmail && !EMAIL.test(replyTo)) {
      setError({ field: "email", message: "Add your email so we can reply." });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submitPrinterFeedback({ type: "other", message: trimmed, email: replyTo, ...pageContext() });
      setSent(true);
      setQuestion("");
      setEmail("");
    } catch {
      setError({ field: "send", message: "We couldn't send your question. Try again in a minute." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      closeDisabled={busy}
      label="Ask a question"
      dismissOnBackdropClick
      portal
      className="fixed inset-0 z-[var(--z-dialog)] flex items-end sm:items-center justify-center dialog-scrim p-0 sm:px-cp-4 sm:py-cp-6"
      panelClassName="panel panel--modal w-full sm:max-w-[440px] rounded-b-none sm:rounded-2xl p-cp-5 flex flex-col gap-cp-4 relative"
    >
      <button
        type="button"
        className="absolute right-3 top-3 icon-close-btn"
        onClick={() => !busy && onClose()}
        aria-label="Close"
        disabled={busy}
      >
        <XIcon size={ICON_SIZE.md} />
      </button>
      <h3 className="pr-cp-7 font-extrabold text-cp-dialog-title">Ask a question</h3>

      {sent ? (
        <div className="state state--success" role="status">
          <h4>Question sent</h4>
          <p>Thanks. We&apos;ll email you back soon.</p>
        </div>
      ) : (
        <form className="flex flex-col gap-cp-3" onSubmit={handleSubmit} noValidate>
          <div>
            <label className="field-label" htmlFor={questionId}>
              Your question
            </label>
            <textarea
              id={questionId}
              ref={questionRef}
              className="field"
              rows={4}
              value={question}
              onChange={(event) => {
                setQuestion(event.target.value);
                if (error?.field === "question") setError(null);
              }}
              disabled={busy}
            />
            {error?.field === "question" && <p className="field-error" role="alert">{error.message}</p>}
          </div>

          {accountEmail ? (
            <p className="text-cp-caption text-ink-soft">We&apos;ll reply to {accountEmail}.</p>
          ) : (
            <div>
              <label className="field-label" htmlFor={emailId}>
                Your email
              </label>
              <input
                id={emailId}
                className="field"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (error?.field === "email") setError(null);
                }}
                disabled={busy}
              />
              {error?.field === "email" ? (
                <p className="field-error" role="alert">{error.message}</p>
              ) : (
                <p className="mt-2 text-cp-caption text-ink-soft">We&apos;ll only use it to answer you.</p>
              )}
            </div>
          )}

          {error?.field === "send" && <p className="field-error" role="alert">{error.message}</p>}
          <button type="submit" className="btn btn-primary w-full" disabled={busy}>
            {busy && <SpinnerIcon size={ICON_SIZE.md} />}
            Send question
          </button>
        </form>
      )}
    </Dialog>
  );
}
