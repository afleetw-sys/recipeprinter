"use client";

import { useState } from "react";
import { Dialog } from "@/components/Dialog";
import { SegmentedControl } from "@/components/Controls";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { DownloadIcon, ICON_SIZE, LinkIcon, SpinnerIcon, XIcon } from "@/components/icons";
import { CollectionInbox } from "@/app/print/features/collect/CollectionInbox";
import { track } from "@/lib/analytics";
import { referringCollectionId } from "@/lib/collectionReferral";
import {
  collectionUrl,
  createCollection,
  regenerateCollectionLink,
  setCollectionStatus,
  updateCollection,
  type CollectionDetails,
  type OrganizerAnswer,
} from "@/lib/collections";
import { shareLink } from "@/lib/shareLink";
import type { ApproveOutcome, CollectionSubmission, Inbox, RecipeCollection } from "@/lib/book/collection";

/**
 * "Collect recipes": set up a cookbook's collection, share its link, and work
 * through what people send in. Collecting is Studio's, or a bought book's
 * (`collect_recipes`): without it, a collection already made is paused. Its
 * link takes nothing new, and what was sent can still be added or declined.
 * CookPilot's callable checks the same thing on every call that needs it.
 */

const DEFAULT_MESSAGE =
  "I'm putting together a cookbook and I'd love to include your recipe. A photo of the card, a link or typed out, any way works.";

const STORAGE_HOSTS = ["firebasestorage.googleapis.com", "storage.googleapis.com"];
function isStoredPhoto(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    return STORAGE_HOSTS.includes(new URL(url).hostname);
  } catch {
    return false;
  }
}

type View = "inbox" | "share";

export function CollectionDialog({
  projectId,
  bookTitle,
  bookCoverUrl,
  ownerFirstName,
  collection,
  loaded,
  inbox,
  canCollect,
  getStudio,
  onApprove,
  onSetStatus,
  onClose,
}: {
  projectId: string;
  bookTitle: string;
  bookCoverUrl: string | null;
  ownerFirstName: string;
  collection: RecipeCollection | null;
  loaded: boolean;
  inbox: Inbox;
  /** The organizer holds `collect_recipes` here. */
  canCollect: boolean;
  /** Opens the Studio upgrade, for collecting again. */
  getStudio: (action: "create" | "reopen" | "regenerate") => void;
  onApprove: (submission: CollectionSubmission, options: { includeNote: boolean }) => Promise<ApproveOutcome>;
  onSetStatus: (submissionId: string, status: "pending" | "declined") => Promise<void>;
  onClose: () => void;
}) {
  const pendingCount = inbox.waiting.length;
  const [view, setView] = useState<View>(pendingCount > 0 ? "inbox" : "share");
  // The just-made collection, until the live listener catches up with it.
  const [created, setCreated] = useState<RecipeCollection | null>(null);
  const current = collection ?? created;

  return (
    <Dialog onClose={onClose} labelledBy="collection-dialog-title" className="sheet-scrim" panelClassName="sheet sheet--sm" portal>
      <button type="button" className="absolute right-3 top-3 icon-close-btn" onClick={onClose} aria-label="Close">
        <XIcon size={ICON_SIZE.md} />
      </button>
      <div className="pr-cp-6">
        <h2 id="collection-dialog-title" className="text-cp-dialog-title font-bold tracking-tight">
          Collect recipes
        </h2>
        <p className="mt-cp-1 text-cp-body text-ink-soft">Send one link. Anyone can add a recipe, no account needed.</p>
      </div>
      <div>
        {!loaded && !current ? (
          <div className="grid place-items-center py-cp-7" role="status" aria-label="Loading">
            <SpinnerIcon size={ICON_SIZE.lg} />
          </div>
        ) : !current ? (
          <SetupView
            projectId={projectId}
            bookTitle={bookTitle}
            bookCoverUrl={isStoredPhoto(bookCoverUrl) ? bookCoverUrl : null}
            ownerFirstName={ownerFirstName}
            getStudio={() => getStudio("create")}
            onCreated={(next) => {
              setCreated(next);
              setView("share");
            }}
          />
        ) : (
          <div className="flex flex-col gap-cp-5">
            <SegmentedControl
              label="Collection"
              value={view}
              onChange={setView}
              options={[
                { id: "inbox", label: pendingCount > 0 ? `Recipes (${pendingCount})` : "Recipes" },
                { id: "share", label: "Link" },
              ]}
            />
            {view === "share" ? (
              <ShareView collection={current} canCollect={canCollect} getStudio={getStudio} />
            ) : (
              <>
                {!canCollect && current.status === "open" ? <PausedNote onGetStudio={() => getStudio("reopen")} /> : null}
                <CollectionInbox
                  inbox={inbox}
                  onApprove={onApprove}
                  onDecline={(s) => onSetStatus(s.id, "declined")}
                  onRestore={(s) => onSetStatus(s.id, "pending")}
                />
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}

function SetupView({
  projectId,
  bookTitle,
  bookCoverUrl,
  ownerFirstName,
  getStudio,
  onCreated,
}: {
  projectId: string;
  bookTitle: string;
  bookCoverUrl: string | null;
  ownerFirstName: string;
  getStudio: () => void;
  onCreated: (collection: RecipeCollection) => void;
}) {
  const [details, setDetails] = useState<CollectionDetails>({
    title: bookTitle,
    message: DEFAULT_MESSAGE,
    ownerName: ownerFirstName,
    coverUrl: bookCoverUrl,
  });
  const [uploading, setUploading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function uploadCover(file: File | undefined) {
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      const { uploadPhotoFile } = await import("@/lib/photoStorage");
      const url = await uploadPhotoFile(file);
      setDetails((d) => ({ ...d, coverUrl: url }));
    } catch {
      setError("That photo didn't upload. Try another one.");
    }
    setUploading(false);
  }

  async function create() {
    setBusy(true);
    setError(null);
    const referredBy = referringCollectionId();
    const answer: OrganizerAnswer | null = await createCollection(projectId, details, referredBy).catch(() => null);
    setBusy(false);
    if (answer?.status === "needs_plan") {
      getStudio();
      return;
    }
    if (answer?.status !== "ok") {
      setError(
        answer?.status === "rate_limited"
          ? "You've started a lot of collections today. Try again tomorrow."
          : "We couldn't start your collection. Check your connection and try again.",
      );
      return;
    }
    track("collection_created", {
      collectionId: answer.collection.id,
      hasCover: Boolean(answer.collection.coverUrl),
      ...(referredBy ? { referredByCollectionId: referredBy } : {}),
    });
    onCreated(answer.collection);
  }

  return (
    <div className="flex flex-col gap-cp-4">
      <div>
        <label className="field-label" htmlFor="collection-title">
          Title
        </label>
        <input
          id="collection-title"
          className="field"
          value={details.title}
          maxLength={200}
          onChange={(event) => setDetails((d) => ({ ...d, title: event.target.value }))}
        />
      </div>
      <div>
        <label className="field-label" htmlFor="collection-owner">
          Your name, as people will see it
        </label>
        <input
          id="collection-owner"
          className="field"
          value={details.ownerName}
          maxLength={60}
          onChange={(event) => setDetails((d) => ({ ...d, ownerName: event.target.value }))}
        />
      </div>
      <div>
        <label className="field-label" htmlFor="collection-message">
          Message
        </label>
        <textarea
          id="collection-message"
          className="field"
          rows={4}
          maxLength={1000}
          value={details.message}
          onChange={(event) => setDetails((d) => ({ ...d, message: event.target.value }))}
        />
      </div>
      <div>
        <span className="field-label">Cover photo (optional)</span>
        <div className="flex items-center gap-cp-3">
          {details.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={details.coverUrl} alt="" className="h-16 w-24 rounded-md border border-line object-cover" />
          ) : null}
          <label className="btn btn-secondary cursor-pointer">
            {uploading ? <SpinnerIcon size={ICON_SIZE.md} /> : null}
            {details.coverUrl ? "Change photo" : "Add a photo"}
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={uploading}
              onChange={(event) => {
                void uploadCover(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
          </label>
          {details.coverUrl ? (
            <button type="button" className="btn btn-ghost" onClick={() => setDetails((d) => ({ ...d, coverUrl: null }))}>
              Remove
            </button>
          ) : null}
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-cp-body">
          {error}
        </p>
      ) : null}
      <div className="flex justify-end">
        <button
          type="button"
          className="btn btn-primary"
          disabled={busy || uploading || !details.title.trim()}
          onClick={() => void create()}
        >
          {busy ? <SpinnerIcon size={ICON_SIZE.md} /> : null}
          Make the link
        </button>
      </div>
    </div>
  );
}

function ShareView({
  collection,
  canCollect,
  getStudio,
}: {
  collection: RecipeCollection;
  canCollect: boolean;
  getStudio: (action: "reopen" | "regenerate") => void;
}) {
  const url = collectionUrl(collection.token);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState<"status" | "regenerate" | "qr" | null>(null);
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = collection.status === "open";
  const paused = open && !canCollect;

  async function share() {
    const method = await shareLink(url, `Add a recipe to ${collection.title}`);
    if (!method) return;
    track("collection_shared", { collectionId: collection.id, method });
    if (method === "copy") {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  }

  async function downloadQr() {
    setBusy("qr");
    try {
      const dataUrl = await collectionQrPng(url);
      const anchor = document.createElement("a");
      anchor.href = dataUrl;
      anchor.download = `${collection.title.replace(/[^\w\s-]/g, "").trim().replace(/\s+/g, "-") || "recipes"}-qr.png`;
      anchor.click();
      track("collection_shared", { collectionId: collection.id, method: "qr" });
    } catch {
      setError("The QR code didn't download. Try again.");
    }
    setBusy(null);
  }

  async function toggleOpen() {
    setBusy("status");
    setError(null);
    const answer = await setCollectionStatus(collection.projectId, open ? "closed" : "open").catch(() => null);
    if (answer?.status === "needs_plan") getStudio("reopen");
    else if (answer?.status !== "ok") setError("That didn't save. Try again.");
    setBusy(null);
  }

  async function regenerate() {
    setBusy("regenerate");
    setError(null);
    const answer = await regenerateCollectionLink(collection.projectId).catch(() => null);
    if (answer?.status === "needs_plan") getStudio("regenerate");
    else if (answer?.status !== "ok") setError("We couldn't make a new link. Try again.");
    setBusy(null);
    setConfirmRegenerate(false);
  }

  return (
    <div className="flex flex-col gap-cp-4">
      <div>
        <span className="field-label">
          {paused ? "Paused: the link isn't taking recipes" : open ? "Your link" : "Closed: the link isn't taking recipes"}
        </span>
        <div className="flex items-center gap-cp-2">
          <input className="field" readOnly value={url} onFocus={(event) => event.target.select()} aria-label="Link" />
          <button type="button" className="btn btn-primary shrink-0" onClick={() => void share()}>
            <LinkIcon size={ICON_SIZE.md} />
            {copied ? "Copied" : "Share"}
          </button>
        </div>
      </div>
      <button
        type="button"
        className="btn btn-secondary self-start"
        disabled={busy === "qr"}
        onClick={() => void downloadQr()}
      >
        {busy === "qr" ? <SpinnerIcon size={ICON_SIZE.md} /> : <DownloadIcon size={ICON_SIZE.md} />}
        Download QR code
      </button>
      <p className="text-cp-caption text-ink-soft">Print the QR code for a shower, a church table or a reunion.</p>
      {paused ? <PausedNote onGetStudio={() => getStudio("reopen")} /> : null}
      <EditDetails collection={collection} />
      {error ? (
        <p role="alert" className="text-cp-body">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-cp-2 border-t border-line pt-cp-4">
        <button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => void toggleOpen()}>
          {busy === "status" ? <SpinnerIcon size={ICON_SIZE.md} /> : null}
          {open ? "Stop collecting" : "Start collecting again"}
        </button>
        <button type="button" className="btn btn-ghost" disabled={Boolean(busy)} onClick={() => setConfirmRegenerate(true)}>
          Make a new link
        </button>
      </div>
      <ConfirmDialog
        open={confirmRegenerate}
        title="Make a new link?"
        description="The link you've shared will stop working. Recipes already sent stay in your inbox."
        confirmLabel="Make a new link"
        tone="primary"
        busy={busy === "regenerate"}
        onCancel={() => setConfirmRegenerate(false)}
        onConfirm={() => void regenerate()}
      />
    </div>
  );
}

function EditDetails({ collection }: { collection: RecipeCollection }) {
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(collection.title);
  const [message, setMessage] = useState(collection.message);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!editing) {
    return (
      <button type="button" className="btn btn-ghost self-start" onClick={() => setEditing(true)}>
        Edit title and message
      </button>
    );
  }

  async function save() {
    setBusy(true);
    setError(null);
    const answer = await updateCollection(collection.projectId, { title, message }).catch(() => null);
    setBusy(false);
    if (answer?.status === "ok") setEditing(false);
    else setError("That didn't save. Try again.");
  }

  return (
    <div className="flex flex-col gap-cp-3 rounded-xl border border-line p-cp-4">
      <div>
        <label className="field-label" htmlFor="collection-edit-title">
          Title
        </label>
        <input id="collection-edit-title" className="field" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div>
        <label className="field-label" htmlFor="collection-edit-message">
          Message
        </label>
        <textarea
          id="collection-edit-message"
          className="field"
          rows={3}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </div>
      {error ? <p role="alert">{error}</p> : null}
      <div className="flex justify-end gap-cp-2">
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => setEditing(false)}>
          Cancel
        </button>
        <button type="button" className="btn btn-primary" disabled={busy || !title.trim()} onClick={() => void save()}>
          {busy ? <SpinnerIcon size={ICON_SIZE.md} /> : null}
          Save
        </button>
      </div>
    </div>
  );
}

/**
 * Collecting needs Studio, or a bought book, and this organizer has neither
 * now: the link takes nothing new until they do. What was sent stays, and can
 * still be added or declined.
 */
function PausedNote({ onGetStudio }: { onGetStudio: () => void }) {
  return (
    <div className="rounded-lg border border-line p-cp-3 text-cp-body">
      <p>Your link is paused. Recipes already sent are still here to add.</p>
      <button type="button" className="btn btn-secondary mt-cp-2" onClick={onGetStudio}>
        Get Studio to collect again
      </button>
    </div>
  );
}

/**
 * The link as a QR code image to print: a PNG, so any phone or printer opens
 * it, drawn from the same QR library the gift card uses (qrcode-generator),
 * with the white margin a scanner needs.
 */
async function collectionQrPng(url: string): Promise<string> {
  const { default: qrcode } = await import("qrcode-generator");
  const qr = qrcode(0, "M");
  qr.addData(url);
  qr.make();
  const modules = qr.getModuleCount();
  const margin = 4;
  const cell = Math.max(1, Math.floor(1024 / (modules + margin * 2)));
  const size = cell * (modules + margin * 2);
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("no canvas");
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  context.fillStyle = "#000000";
  for (let row = 0; row < modules; row += 1) {
    for (let col = 0; col < modules; col += 1) {
      if (qr.isDark(row, col)) context.fillRect((col + margin) * cell, (row + margin) * cell, cell, cell);
    }
  }
  return canvas.toDataURL("image/png");
}
