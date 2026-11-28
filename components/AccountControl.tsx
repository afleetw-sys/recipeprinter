"use client";

import dynamic from "next/dynamic";
import { retryChunkLoad } from "@/lib/retryChunkLoad";
import { useCallback, useEffect, useState } from "react";
import { IconButton } from "@/components/Controls";
import { CheckIcon, ICON_SIZE, SpinnerIcon } from "@/components/icons";
import { ImportUsageBadge, SignedOutAccountGlyph } from "@/components/ImportUsageBadge";
import { onCookPilotSignedInChange, readCookPilotWasSignedIn } from "@/lib/cookPilotSession";
import { readPendingCode } from "@/lib/emailCodePending";
import { accountMenuLoadAtMount } from "@/lib/accountMenuLoad";
import { hasAuthRedirectPending } from "@/lib/authRedirect";

/**
 * The header's right-hand side: save state, and the way in to your account.
 *
 * Nothing in this file touches Firebase, and that is the point. `SiteHeader`
 * renders on every route, so whatever it can reach statically is shipped to
 * every route — including the homepage, the FAQ, and all sixteen SEO landing
 * pages, which are prerendered content and carry the organic search traffic.
 * Reaching `AccountAvatarButton` from here loaded `firebase/auth` (86 KB)
 * plus the functions and app SDKs on all of them, to draw a circle with a
 * person in it.
 *
 * So it is fetched on demand, and the decision about WHEN uses the one fact
 * available without Firebase: has this browser ever been signed in?
 *
 *  - Yes → fetch it when the browser goes idle, so the avatar is live and
 *    correct by the time anyone looks at it. They have an account; they are
 *    going to need this.
 *  - No → don't fetch it at all until the avatar is actually clicked. A visitor
 *    who has never signed in has no account state to show, and the click is
 *    remembered and replayed (`activateOnReady`), so the menu still opens
 *    from one press.
 *
 * The save status stays here rather than moving with the avatar button: it is
 * driven entirely by props from the print page and has no account dependency
 * at all.
 */

const AccountAvatarButton = dynamic(() => retryChunkLoad(() => import("@/components/AccountAvatarButton")), {
  ssr: false,
  // Nothing, deliberately: the placeholder below stays on screen until the
  // real button has actually mounted (`menuMounted`), rather than being
  // swapped out the instant `showMenu` flips. Rendering a second avatar here
  // would put two of them in the row for as long as the chunk takes to arrive.
  loading: () => null,
});

export type AccountSaveStatus =
  | "saving"
  | "saved"
  | "offline"
  | "error"
  | "conflict"
  | "adoption";

/**
 * Statuses that mean something actually went wrong.
 *
 * The workspace surfaces the save state only for these. Leaving now files the
 * project on the way out, so "Saving…" and "Saved" narrate work nobody asked
 * about — but a failure is the one case where silence costs someone their book,
 * so it still has to be said. Kept beside the labels so the two lists cannot
 * drift into disagreeing about what counts as failure — and it is the same
 * question `SaveStatus` asks below to decide what earns a Retry, deliberately
 * one list rather than two that could answer differently.
 */
export const SAVE_FAILURES = new Set<AccountSaveStatus>([
  "offline",
  "error",
  "conflict",
  "adoption",
]);

export const SAVE_STATUS_LABEL: Record<AccountSaveStatus, string> = {
  saving: "Saving…",
  saved: "Saved",
  offline: "Offline, changes pending",
  error: "Couldn’t save",
  conflict: "Newer version found",
  adoption: "Finish saving to your account",
};

/**
 * What is happening to this document, said where the account is.
 *
 * Two things were wrong with it.
 *
 * It carried `hidden sm:inline-flex`, so below the small breakpoint it did not
 * render at all — a cookbook autosaving on a phone that failed to save said
 * nothing and offered no way to retry. The owner found out when the book was
 * not in their library.
 *
 * And every state looked identical: "Couldn't save" was the same grey caption
 * as "Saved", with no error colour and nothing to suggest an action. A failure
 * on a paid document read exactly like success.
 *
 * It was also always a `<button>`, including for "Saving…" and "Saved", which
 * put a focusable control in the tab order that does nothing when activated.
 * Now it is a button only when there is something to retry.
 */
function SaveStatus({
  status,
  onRetry,
}: {
  status: AccountSaveStatus;
  onRetry?: () => void;
}) {
  const failed = SAVE_FAILURES.has(status);
  const icon =
    status === "saving" ? (
      <SpinnerIcon size={ICON_SIZE.sm} />
    ) : status === "saved" ? (
      <CheckIcon size={ICON_SIZE.sm} />
    ) : null;

  if (!failed || !onRetry) {
    return (
      <span className="rp-save-status" role="status" aria-live="polite">
        {icon}
        {SAVE_STATUS_LABEL[status]}
      </span>
    );
  }

  return (
    <button
      type="button"
      className="rp-save-status rp-save-status--failed"
      onClick={onRetry}
      aria-live="polite"
    >
      {SAVE_STATUS_LABEL[status]}
      <span className="rp-save-status__retry">Retry</span>
    </button>
  );
}

export function AccountControl({
  compact = false,
  saveStatus,
  onRetry,
  onSave,
  hideUsageBadge = false,
}: {
  /** Sizes every control in here to the bar it is in. `true` is the
      workspace's own 30px chrome (the print deck's mobile bar); `"header"` is
      `SiteHeader`'s one shared bar size, 32px, used on every route so /print
      and the marketing pages read as the same control. */
  compact?: boolean | "header";
  saveStatus?: AccountSaveStatus | null;
  onRetry?: () => void;
  /** Save the current project. Given only by surfaces that have something
      savable AND aren't autosaving it — this is the whole save control, sat
      where the "Saved" word already appears rather than as a full-width button
      in a settings panel two columns away. */
  onSave?: () => void;
  /** Leaves the free-import ring off the avatar. Inside a cookbook the ring
      is noise beside the book (Amelia, 2026-11-24); the count is still in the
      menu, one press away. */
  hideUsageBadge?: boolean;
}) {
  const [showMenu, setShowMenu] = useState(false);
  /** A click that landed before the menu chunk did, replayed once it mounts. */
  const [pendingClick, setPendingClick] = useState(false);
  /**
   * Has the real menu actually mounted?
   *
   * `showMenu` only means "start loading it". It used to also swap the
   * placeholder out, and the dynamic import renders nothing while it loads —
   * so on any visit where the chunk was not already cached, clicking the avatar
   * made the avatar vanish until the download finished. The placeholder stays
   * until this says the real one is on screen; `AccountAvatarButton` reports
   * it from a layout effect, so the handover happens before a paint and the
   * two are never both visible.
   */
  const [menuMounted, setMenuMounted] = useState(false);
  const handleMenuMounted = useCallback(() => setMenuMounted(true), []);
  useEffect(() => {
    if (showMenu) return;
    const load = accountMenuLoadAtMount({
      // An emailed code waiting to be typed (the page was reloaded, or the phone
      // dropped the tab while they were in Mail): the menu brings the sign-in
      // dialog back on the code step.
      pendingEmailCode: Boolean(readPendingCode()),
      // Back from Google or Apple on a phone: the menu is what reads the result.
      redirectPending: hasAuthRedirectPending(),
      wasSignedIn: readCookPilotWasSignedIn(),
    });
    if (load === "now") {
      setShowMenu(true);
      return;
    }
    // Everyone else waits for a real click, which is what keeps auth off the
    // content pages.
    if (load === "on-click") return;
    if (typeof window === "undefined") return;
    // Safari has no requestIdleCallback; a short timer is close enough for
    // something whose only job is "not during first paint".
    if (typeof window.requestIdleCallback !== "function") {
      const timer = window.setTimeout(() => setShowMenu(true), 400);
      return () => window.clearTimeout(timer);
    }
    const idle = window.requestIdleCallback(() => setShowMenu(true), { timeout: 2_000 });
    return () => window.cancelIdleCallback(idle);
  }, [showMenu]);

  /**
   * Somebody signed in while this header was already on screen.
   *
   * The decision above is made once, from a fact that was true at mount, and
   * for a browser that has never been signed in the answer is "don't fetch the
   * menu at all". That is right until the moment it stops being right: every
   * sign-in dialog in the app lives somewhere OTHER than this header — the
   * workspace's login dialog, the save prompt, /projects — so a first Google
   * sign-in finished with the popup closing and the avatar still a generic
   * person, with nothing anywhere saying it had worked. Desktop Google is the
   * loudest case only because it is a popup: a redirect sign-in reloads the
   * page and gets the right answer at mount by accident.
   *
   * Fetching the menu is the whole fix — it reads the live auth state itself
   * and draws the initials.
   */
  useEffect(
    () =>
      onCookPilotSignedInChange((signedIn) => {
        if (signedIn) setShowMenu(true);
      }),
    [],
  );

  return (
    <div className="relative flex items-center gap-cp-2">
      {/* The save control and the save STATE are the same thing in the same
          place: "Save" until it's saved, then "Saved". Not hidden on small
          screens the way the bare status text is — it's the only way to save
          a project there. */}
      {!saveStatus && onSave && (
        <button
          type="button"
          className={`btn btn-secondary${
            compact === "header" ? " btn-header" : compact ? " btn-compact" : ""
          }`}
          onClick={onSave}
        >
          Save
        </button>
      )}
      {saveStatus && <SaveStatus status={saveStatus} onRetry={onRetry} />}

      {/* One box for whichever avatar is on screen, so the usage badge sits on
          its corner through the handover and is only ever mounted once. */}
      <div className="rp-account-box relative flex items-center">
      {showMenu && (
        <AccountAvatarButton
          compact={compact}
          activateOnReady={pendingClick}
          onActivated={() => setPendingClick(false)}
          onMounted={handleMenuMounted}
        />
      )}
      {!menuMounted && (
        /* The same control either way, because it is the same control: the way
           in to your account. Signed out it holds a person rather than your
           initials, which is the only honest difference — a button reading
           "Sign in" made the signed-out state a different shape in the row, and
           the shape then had to change again the moment auth resolved.

           `AccountAvatarButton` renders this same button once its chunk
           lands, and this one is removed in the same commit (see
           `menuMounted`), so the handover is invisible. The click is
           remembered and replayed (`activateOnReady`), so the press still
           routes correctly even though the chunk isn't here yet. */
        <IconButton
          data-rp-avatar={compact === "header" ? "header" : compact ? "compact" : "full"}
          // Outlined, not filled (Amelia, 2026-10-11): a hairline box with an
          // ink glyph and no fill.
          className="bg-transparent text-ink"
          aria-label="Open account or sign in"
          title="Open account or sign in"
          onClick={() => {
            setPendingClick(true);
            setShowMenu(true);
          }}
        >
          <SignedOutAccountGlyph />
        </IconButton>
      )}
      {!hideUsageBadge && <ImportUsageBadge />}
      </div>
    </div>
  );
}
