"use client";

import { useState } from "react";
import { Checkbox } from "@/components/Controls";
import { CheckIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";
import { CollectionRecipeCard } from "@/app/print/features/collect/CollectionRecipeCard";
import { recipeFromSubmission, type ApproveOutcome, type CollectionSubmission, type Inbox } from "@/lib/book/collection";

/**
 * The organizer's inbox: recipes waiting, newest first, then what was already
 * decided. "Add to book" puts one in the book, credited to its sender as
 * Contributor; it is edited there like any other recipe. Decline sets one
 * aside, and can be undone. Both still work when collecting is paused.
 */
export function CollectionInbox({
  inbox,
  onApprove,
  onDecline,
  onRestore,
}: {
  inbox: Inbox;
  onApprove: (submission: CollectionSubmission, options: { includeNote: boolean }) => Promise<ApproveOutcome>;
  onDecline: (submission: CollectionSubmission) => Promise<void>;
  onRestore: (submission: CollectionSubmission) => Promise<void>;
}) {
  const decided = [...inbox.added, ...inbox.declined];
  if (inbox.waiting.length === 0 && decided.length === 0) {
    return (
      <p className="rounded-xl border border-line p-cp-5 text-center text-ink-soft">
        No recipes yet. Once someone sends one, it shows up here for you to add.
      </p>
    );
  }
  const added = new Set(inbox.added.map((s) => s.id));

  return (
    <div className="flex flex-col gap-cp-4">
      {inbox.waiting.map((submission) => (
        <SubmissionRow key={submission.id} submission={submission} onApprove={onApprove} onDecline={onDecline} />
      ))}
      {decided.length > 0 ? (
        <div className="flex flex-col gap-cp-2">
          <h3 className="text-cp-caption font-bold uppercase tracking-wide text-ink-soft">Already decided</h3>
          {decided.map((submission) => (
            <div
              key={submission.id}
              className="flex items-center justify-between gap-cp-3 rounded-lg border border-line px-cp-3 py-cp-2"
            >
              <span className="min-w-0 truncate">
                <span className="font-semibold">{submission.recipe.title}</span>
                <span className="text-ink-soft"> from {submission.contributorName}</span>
              </span>
              {added.has(submission.id) ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-cp-caption text-ink-soft">
                  <CheckIcon size={ICON_SIZE.sm} /> Added
                </span>
              ) : (
                <button type="button" className="btn btn-ghost shrink-0" onClick={() => void onRestore(submission)}>
                  Move back to inbox
                </button>
              )}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function SubmissionRow({
  submission,
  onApprove,
  onDecline,
}: {
  submission: CollectionSubmission;
  onApprove: (submission: CollectionSubmission, options: { includeNote: boolean }) => Promise<ApproveOutcome>;
  onDecline: (submission: CollectionSubmission) => Promise<void>;
}) {
  const [busy, setBusy] = useState<"approve" | "decline" | null>(null);
  const [includeNote, setIncludeNote] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    if (busy) return;
    setBusy("approve");
    setError(null);
    const outcome = await onApprove(submission, { includeNote });
    if (outcome === "failed") setError("That didn't go in. Try again.");
    setBusy(null);
  }

  async function decline() {
    if (busy) return;
    setBusy("decline");
    setError(null);
    await onDecline(submission).catch(() => setError("That didn't save. Try again."));
    setBusy(null);
  }

  return (
    <article className="rounded-xl border border-line p-cp-4">
      <div className="flex items-baseline justify-between gap-cp-3">
        <h3 className="min-w-0 truncate font-bold">{submission.recipe.title}</h3>
        <span className="shrink-0 text-cp-caption text-ink-soft">from {submission.contributorName}</span>
      </div>
      <div className="mt-cp-3">
        <CollectionRecipeCard recipe={recipeFromSubmission(submission, { includeNote, photoUrls: [] })} />
      </div>
      {submission.photoUrls.length > 0 ? (
        <div className="mt-cp-3 flex gap-cp-2">
          {submission.photoUrls.map((url, index) => (
            <a key={index} href={url} target="_blank" rel="noreferrer noopener" aria-label={`Photo ${index + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt="" className="h-16 w-16 rounded-md border border-line object-cover" />
            </a>
          ))}
        </div>
      ) : null}
      {submission.note ? (
        <div className="mt-cp-3 rounded-lg border border-line p-cp-3">
          <p className="whitespace-pre-line text-cp-body">{submission.note}</p>
          <Checkbox
            className="mt-cp-2"
            label="Add this note to the recipe"
            checked={includeNote}
            onChange={(event) => setIncludeNote(event.target.checked)}
          />
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mt-cp-3 text-cp-body">
          {error}
        </p>
      ) : null}
      <div className="mt-cp-3 flex flex-wrap justify-end gap-cp-2">
        <button type="button" className="btn btn-secondary" disabled={Boolean(busy)} onClick={() => void decline()}>
          Decline
        </button>
        <button type="button" className="btn btn-primary" disabled={Boolean(busy)} onClick={() => void approve()}>
          {busy === "approve" ? <SpinnerIcon size={ICON_SIZE.md} /> : null}
          Add to book
        </button>
      </div>
    </article>
  );
}
