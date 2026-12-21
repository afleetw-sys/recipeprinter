"use client";

import { useId, useState } from "react";
import { Dialog } from "@/components/Dialog";
import { ICON_SIZE, XIcon } from "@/components/icons";

/**
 * One question with one-tap answers and a last "Other" that opens a box for
 * the cook's own words. Used for "Not upgrading today?" (ProUpgradeDialog) and
 * "Why did you cancel?" (ProCancelReasonHost). A tap answers and closes;
 * closing without one answers nothing.
 */
export function ReasonQuestionDialog<R extends string>({
  title,
  reasons,
  onAnswer,
  onClose,
}: {
  title: string;
  reasons: readonly { reason: R; label: string }[];
  /** `detail` only with "other": what the cook typed, trimmed, at most 500 characters. */
  onAnswer: (reason: R | "other", detail?: string) => void;
  onClose: () => void;
}) {
  const id = useId();
  const titleId = `${id}-title`;
  const formId = `${id}-other`;
  const [otherOpen, setOtherOpen] = useState(false);
  const [otherText, setOtherText] = useState("");
  // Send stays pressable with the box empty and asks for the reason instead.
  const [blankTried, setBlankTried] = useState(false);
  const showBlank = blankTried && !otherText.trim();
  return (
    <Dialog
      onClose={onClose}
      labelledBy={titleId}
      className="sheet-scrim"
      panelClassName="sheet sheet--sm"
      portal
    >
      <button type="button" className="icon-close-btn icon-close-btn--soft absolute right-3 top-3 z-10" aria-label="Close" onClick={onClose}>
        <XIcon size={ICON_SIZE.md} />
      </button>
      <div className="pr-8">
        <h2 id={titleId} className="text-cp-dialog-title font-extrabold tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-cp-body text-ink-soft">Your feedback helps make RecipePrinter better.</p>
      </div>
      <div className="flex flex-col gap-cp-2">
        {reasons.map(({ reason, label }) => (
          <button key={reason} type="button" className="btn btn-secondary w-full" onClick={() => onAnswer(reason)}>
            {label}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-secondary w-full"
          aria-expanded={otherOpen}
          aria-controls={formId}
          onClick={() => setOtherOpen((open) => !open)}
          style={
            otherOpen
              ? {
                  borderColor: "var(--cp-selected-border)",
                  background: "var(--cp-selected-fill)",
                  color: "var(--cp-selected-text)",
                }
              : undefined
          }
        >
          Other
        </button>
        {otherOpen && (
          <form
            id={formId}
            className="flex flex-col gap-cp-2"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              const detail = otherText.trim().slice(0, 500);
              if (!detail) {
                setBlankTried(true);
                return;
              }
              onAnswer("other", detail);
            }}
          >
            <textarea
              className="field"
              aria-label="Your reason"
              placeholder="Your reason"
              rows={2}
              maxLength={500}
              value={otherText}
              aria-invalid={showBlank || undefined}
              aria-describedby={showBlank ? `${formId}-error` : undefined}
              onChange={(event) => setOtherText(event.target.value)}
              autoFocus
            />
            {showBlank && (
              <p id={`${formId}-error`} className="field-error" role="alert" data-error="blank">
                Tell us a little about why, then press Send.
              </p>
            )}
            <button type="submit" className="btn btn-primary w-full">
              Send
            </button>
          </form>
        )}
      </div>
    </Dialog>
  );
}
