"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ButtonToggle } from "@/components/ButtonToggle";
import { CameraIcon, ICON_SIZE, LinkIcon, SpinnerIcon, TextIcon } from "@/components/icons";
import { ContributedRecipeCard } from "@/app/c/ContributedRecipeCard";
import { RecipeForm } from "@/app/c/RecipeForm";
import { track } from "@/lib/analytics";
import { rememberReferringCollection } from "@/lib/collectionReferral";
import {
  EMPTY_SUBMISSION_FORM,
  recipeFromSubmissionForm,
  submissionFormComplete,
  submissionFormFrom,
  submittedFieldsOf,
  type CollectionLink,
  type CollectionState,
  type SubmissionForm,
  type SubmissionMethod,
  type SubmittedRecipe,
} from "@/lib/book/collection";
import {
  collectionStatusFor,
  newCollectionKey,
  reserveCollectionRead,
  submitToCollection,
  type ContributorRefusal,
} from "@/lib/collections";
import type { Recipe } from "@/types/recipe";

/**
 * `/c/{token}`: someone was sent a link to add a recipe to a cookbook. One
 * card, as Amelia's mockup has it: their name, the recipe (a photo, a link or
 * typed), an optional memory or note, and Submit. A photo or link is read
 * first and shown as a form they can correct before it goes. No account, no
 * paywall, no import count. The organizer decides what goes in the book.
 *
 * Reading uses the same parsers as every import (lib/parser.ts), with an
 * import id the collection reserved (`reserveCollectionRead`): its ticket is
 * what lets the parsers read it, and it counts against nobody's allowance.
 * Sending is idempotent: one key per recipe on the page, sent again on a retry.
 */

type Phase = "idle" | "reading" | "read" | "sending" | "done";
type LinkState = CollectionState | "not_found";

const NAME_KEY = "rp_collection_name";

const METHODS = [
  { id: "photo", label: "Photo", icon: CameraIcon },
  { id: "url", label: "Link", icon: LinkIcon },
  { id: "text", label: "Text", icon: TextIcon },
] as const;

const READ_FAILED: Record<SubmissionMethod, string> = {
  photo: "We couldn't read a recipe in those photos. You can type it in below instead.",
  url: "We couldn't read a recipe at that link. You can type it in below instead.",
  text: "We couldn't read that. You can type it in below instead.",
};

/** A refusal that says the link no longer takes recipes, as the page's state. */
function linkStateOf(refusal: ContributorRefusal | "ok" | undefined): LinkState | null {
  return refusal === "closed" || refusal === "paused" || refusal === "full" || refusal === "not_found" ? refusal : null;
}

export function ContributorFlow({ token, link }: { token: string; link: CollectionLink }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [linkState, setLinkState] = useState<LinkState>(link.status === "open" ? "open" : "closed");
  const [method, setMethod] = useState<SubmissionMethod | null>(null);
  const [values, setValues] = useState<SubmissionForm>(EMPTY_SUBMISSION_FORM);
  const [readRecipe, setReadRecipe] = useState<SubmittedRecipe | null>(null);
  const [photos, setPhotos] = useState<string[]>([]);
  const [linkText, setLinkText] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<SubmittedRecipe | null>(null);
  // One per recipe: a retry of the same recipe is stored once.
  const submissionKey = useRef(newCollectionKey());
  const fileInput = useRef<HTMLInputElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const open = linkState === "open";
  const owner = link.ownerName || "The organizer";
  // The form shows once there is a recipe to check, or straight away for Text.
  const showForm = method === "text" || phase === "read" || phase === "sending";

  useEffect(() => {
    track("collection_viewed", { collectionId: link.collectionId, status: link.status });
    rememberReferringCollection(link.collectionId);
    try {
      setName(window.localStorage.getItem(NAME_KEY) ?? "");
    } catch {
      // No storage: they type it.
    }
  }, [link.collectionId, link.status]);

  // The public page knows only the organizer's switch. Whether it is paused or
  // full is the callable's to say; until it answers, it reads as open, and a
  // send is refused there anyway.
  useEffect(() => {
    if (link.status !== "open") return;
    let cancelled = false;
    collectionStatusFor(token).then(
      (state) => {
        if (!cancelled) setLinkState(state);
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [token, link.status]);

  // The thank-you replaces the form; on a phone, bring its top into view.
  useEffect(() => {
    if (phase === "done") cardRef.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [phase]);

  function showRead(nextMethod: SubmissionMethod, recipe: Recipe | null, message?: string) {
    const fields = recipe ? submittedFieldsOf(recipe) : null;
    setValues(fields ? submissionFormFrom(fields) : EMPTY_SUBMISSION_FORM);
    setReadRecipe(fields);
    setNotice(message ?? null);
    // A failed read falls back to typing it, with the photos kept to look at.
    setMethod(fields ? nextMethod : "text");
    setPhase(fields ? "read" : "idle");
  }

  async function read(nextMethod: SubmissionMethod, parse: (importId: string) => Promise<Recipe[]>) {
    setError(null);
    setNotice(null);
    setPhase("reading");
    const importId = newCollectionKey();
    const reserved = await reserveCollectionRead(token, importId);
    if (reserved !== "ok") {
      const state = linkStateOf(reserved);
      if (state) setLinkState(state);
      setPhase("idle");
      setError(
        reserved === "rate_limited"
          ? "Lots of recipes are coming in right now. Try again in a few minutes, or choose Text and type yours in."
          : "We couldn't read it right now. Choose Text and type your recipe in.",
      );
      return;
    }
    try {
      const recipes = await parse(importId);
      const [first] = recipes;
      if (!first) throw new Error("no recipe");
      showRead(
        nextMethod,
        first,
        recipes.length > 1 ? `We found ${recipes.length} recipes. This is the first; you can send the others after.` : undefined,
      );
    } catch {
      showRead(nextMethod, null, READ_FAILED[nextMethod]);
    }
  }

  function choose(next: SubmissionMethod) {
    setError(null);
    setNotice(null);
    setMethod(next);
    if (next !== "text") {
      // Switching away from a read recipe starts that method fresh.
      setPhase("idle");
      setReadRecipe(null);
      setValues(EMPTY_SUBMISSION_FORM);
    }
    if (next !== "photo") setPhotos([]);
    if (next === "photo") fileInput.current?.click();
  }

  async function onPhotosPicked(list: FileList | null) {
    const { partitionImageFiles, validateImageFiles, prepareImageDataUrls, MAX_IMAGE_FILES } = await import(
      "@/lib/imageImport"
    );
    const { images } = partitionImageFiles(list);
    if (images.length === 0) return;
    const invalid = validateImageFiles(images);
    if (invalid) {
      setError(images.length > MAX_IMAGE_FILES ? `Choose up to ${MAX_IMAGE_FILES} photos of one recipe.` : invalid.message);
      return;
    }
    setMethod("photo");
    setPhase("reading");
    const dataUrls = await prepareImageDataUrls(images).catch(() => [] as string[]);
    if (dataUrls.length === 0) {
      setPhase("idle");
      setError("We couldn't open those photos. Try taking them again.");
      return;
    }
    setPhotos(dataUrls);
    const { parseImages } = await import("@/lib/parser");
    await read("photo", (importId) => parseImages(dataUrls, { forCookbook: true, importId }));
  }

  async function onLinkSubmitted() {
    const url = linkText.trim();
    if (!url) return;
    const { parseUrlAll } = await import("@/lib/parser");
    await read("url", (importId) => parseUrlAll(url, { importId }));
  }

  const ready = Boolean(name.trim()) && showForm && submissionFormComplete(values);

  async function send() {
    if (!ready || !method) return;
    setPhase("sending");
    setError(null);
    const recipe = recipeFromSubmissionForm(values, readRecipe);
    try {
      window.localStorage.setItem(NAME_KEY, name.trim());
    } catch {
      // Fine: they type it next time.
    }
    // A failed photo read falls back to Text but still sends the photos, so
    // the organizer has the card itself.
    const sentMethod: SubmissionMethod = photos.length > 0 ? "photo" : method;
    const answer = await submitToCollection({
      token,
      submissionKey: submissionKey.current,
      recipe,
      contributorName: name.trim(),
      note: note.trim(),
      photos,
      method: sentMethod,
    }).catch(() => null);
    if (answer?.status === "ok") {
      track("collection_submitted", {
        collectionId: link.collectionId,
        method: sentMethod,
        photoCount: photos.length,
        edited: readRecipe ? JSON.stringify(submissionFormFrom(readRecipe)) !== JSON.stringify(values) : true,
      });
      setSent(recipe);
      setPhase("done");
      return;
    }
    setPhase(readRecipe ? "read" : "idle");
    const state = linkStateOf(answer?.status);
    if (state) {
      setLinkState(state);
      return;
    }
    setError(
      answer?.status === "rate_limited"
        ? "Lots of recipes are coming in right now. Try again in a few minutes."
        : answer?.status === "invalid"
          ? "Add a recipe name and at least one ingredient or step."
          : "That didn't send. Check your connection and try again.",
    );
  }

  function addAnother() {
    submissionKey.current = newCollectionKey();
    setMethod(null);
    setValues(EMPTY_SUBMISSION_FORM);
    setReadRecipe(null);
    setPhotos([]);
    setLinkText("");
    setNote("");
    setNotice(null);
    setError(null);
    setSent(null);
    setPhase("idle");
  }

  const busy = phase === "reading" || phase === "sending";

  return (
    <div className="min-h-dvh bg-page px-cp-4 py-cp-6 text-ink sm:py-cp-7">
      <main
        ref={cardRef}
        className="mx-auto w-full max-w-xl scroll-mt-cp-4 rounded-2xl border border-line bg-[var(--cp-cream)] p-cp-5 sm:p-cp-7"
      >
        {phase === "done" && sent ? (
          <ThankYou
            name={name.trim()}
            owner={owner}
            recipe={sent}
            collectionId={link.collectionId}
            onAddAnother={addAnother}
          />
        ) : (
          <>
            {link.coverUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={link.coverUrl} alt="" className="mb-cp-5 aspect-[3/2] w-full rounded-xl object-cover" />
            ) : null}
            <header className="text-center">
              <p className="text-cp-caption uppercase tracking-wide text-ink-soft">
                {open ? "You're invited to contribute to" : "Recipes for"}
              </p>
              <h1 className="mt-cp-3 text-cp-hero-sm font-extrabold tracking-[-0.02em] leading-tight">{link.title}</h1>
              {link.message ? <p className="mt-cp-3 whitespace-pre-line text-cp-body">{link.message}</p> : null}
            </header>
            <hr className="my-cp-5 border-line" />

            {!open ? (
              <div className="text-center">
                <NotTaking state={linkState} owner={owner} />
                <ExploreRecipePrinter collectionId={link.collectionId} />
              </div>
            ) : (
              <div className="flex flex-col gap-cp-4">
                <div>
                  <label className="field-label" htmlFor="collection-name">
                    Your name
                  </label>
                  <input
                    id="collection-name"
                    className="field bg-card"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    maxLength={80}
                    autoComplete="name"
                    placeholder="Name"
                    disabled={phase === "sending"}
                  />
                </div>

                <div>
                  <span className="field-label">Add your recipe</span>
                  <ButtonToggle
                    label="How to add your recipe"
                    options={METHODS}
                    value={method}
                    onChange={choose}
                    disabled={busy}
                    className="grid-cols-3"
                    optionClassName="flex-col gap-1 py-cp-3 min-h-[76px]"
                  />
                  <input
                    ref={fileInput}
                    type="file"
                    accept="image/*"
                    multiple
                    className="hidden"
                    onChange={(event) => {
                      void onPhotosPicked(event.target.files);
                      event.target.value = "";
                    }}
                  />
                </div>

                {method === "photo" && phase === "idle" && photos.length === 0 ? (
                  <button type="button" className="btn btn-secondary" onClick={() => fileInput.current?.click()}>
                    Choose photos
                  </button>
                ) : null}

                {method === "url" && phase !== "read" && phase !== "sending" ? (
                  <div className="flex gap-cp-2">
                    <input
                      className="field bg-card"
                      type="url"
                      inputMode="url"
                      aria-label="Recipe link"
                      placeholder="Paste a recipe link"
                      value={linkText}
                      disabled={busy}
                      onChange={(event) => setLinkText(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") void onLinkSubmitted();
                      }}
                    />
                    <button
                      type="button"
                      className="btn btn-secondary shrink-0"
                      disabled={!linkText.trim() || busy}
                      onClick={() => void onLinkSubmitted()}
                    >
                      Read it
                    </button>
                  </div>
                ) : null}

                {phase === "reading" ? (
                  <p className="flex items-center gap-cp-2 text-ink-soft" role="status">
                    <SpinnerIcon size={ICON_SIZE.md} /> Reading your recipe…
                  </p>
                ) : null}

                {photos.length > 0 && phase !== "reading" ? (
                  <div className="flex gap-cp-2">
                    {photos.map((src, index) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={index} src={src} alt="" className="h-16 w-16 rounded-md border border-line object-cover" />
                    ))}
                  </div>
                ) : null}

                {notice ? <p className="rounded-lg border border-line bg-card p-cp-3 text-cp-body">{notice}</p> : null}

                {showForm ? (
                  <div className="rounded-xl border border-line bg-card p-cp-4">
                    {readRecipe ? (
                      <p className="mb-cp-3 text-cp-body text-ink-soft">Here&apos;s what we read. Fix anything that&apos;s off.</p>
                    ) : null}
                    <RecipeForm values={values} onChange={setValues} disabled={phase === "sending"} />
                  </div>
                ) : null}

                <div>
                  <label className="field-label" htmlFor="collection-note">
                    A memory or note (optional)
                  </label>
                  <textarea
                    id="collection-note"
                    className="field bg-card"
                    rows={3}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    maxLength={1000}
                    placeholder="Tell us why this recipe is special"
                    disabled={phase === "sending"}
                  />
                </div>

                {error ? (
                  <p role="alert" className="rounded-lg border border-line bg-card p-cp-3 text-cp-body">
                    {error}
                  </p>
                ) : null}

                <button
                  type="button"
                  className="btn btn-primary min-h-[52px] w-full"
                  disabled={!ready || busy}
                  onClick={() => void send()}
                >
                  {phase === "sending" ? <SpinnerIcon size={ICON_SIZE.md} /> : null}
                  Submit recipe
                </button>
              </div>
            )}

            <p className="mt-cp-5 text-center text-cp-caption text-ink-soft">
              <Link href="/" className="text-ink-soft hover:text-ink">
                Made with RecipePrinter
              </Link>
            </p>
          </>
        )}
      </main>
    </div>
  );
}

function ThankYou({
  name,
  owner,
  recipe,
  collectionId,
  onAddAnother,
}: {
  name: string;
  owner: string;
  recipe: SubmittedRecipe;
  collectionId: string;
  onAddAnother: () => void;
}) {
  return (
    <div className="flex flex-col gap-cp-5">
      <div className="text-center">
        <span className="inline-flex text-[var(--cp-accent)]">
          <CheckCircleBig />
        </span>
        <h1 className="mt-cp-3 text-cp-h2 font-extrabold tracking-tight">Thanks, {name}</h1>
        <p className="mt-cp-1 text-cp-body">{owner} will get your recipe.</p>
      </div>
      <ContributedRecipeCard recipe={recipe} contributor={name} />
      <button type="button" className="btn btn-secondary min-h-[52px] w-full" onClick={onAddAnother}>
        Add another recipe
      </button>
      <ExploreRecipePrinter collectionId={collectionId} />
    </div>
  );
}

/**
 * Why the link takes nothing new. A lapsed plan reads the same as closed: the
 * organizer's plan is theirs, not the contributor's business.
 */
function NotTaking({ state, owner }: { state: LinkState; owner: string }) {
  if (state === "full") {
    return (
      <>
        <p className="font-bold">This collection is full</p>
        <p className="mt-cp-1 text-ink-soft">{owner} has all the recipes this collection can take.</p>
      </>
    );
  }
  if (state === "not_found") {
    return (
      <>
        <p className="font-bold">This link isn&apos;t collecting recipes</p>
        <p className="mt-cp-1 text-ink-soft">Ask whoever sent it for the latest link.</p>
      </>
    );
  }
  return (
    <>
      <p className="font-bold">This collection is closed</p>
      <p className="mt-cp-1 text-ink-soft">{owner} isn&apos;t taking new recipes right now.</p>
    </>
  );
}

function CheckCircleBig() {
  return (
    <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M8.2 12.3l2.6 2.6 5-5.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * The way out for a contributor, as the mockup has it: what RecipePrinter is,
 * and a link to it. Starting a collection of their own sits beside it, for
 * the ones who came here planning a book.
 */
function ExploreRecipePrinter({ collectionId }: { collectionId: string }) {
  return (
    <div className="border-t border-line pt-cp-5 text-left">
      <p className="font-bold">Want to print your own recipes?</p>
      <p className="mt-cp-2 text-cp-body">
        RecipePrinter turns your favorite recipes into printable recipe cards and custom cookbooks.
      </p>
      <div className="mt-cp-3 flex flex-wrap gap-x-cp-5 gap-y-cp-2 text-cp-body">
        <Link
          href="/"
          className="font-semibold text-ink-soft hover:text-ink"
          onClick={() => track("collection_start_own_clicked", { collectionId, target: "print" })}
        >
          Explore RecipePrinter →
        </Link>
        <Link
          href="/?make=cookbook"
          className="font-semibold text-ink-soft hover:text-ink"
          onClick={() => track("collection_start_own_clicked", { collectionId, target: "collection" })}
        >
          Start your own collection →
        </Link>
      </div>
    </div>
  );
}
