import { HomeLink } from "@/components/HomeLink";
import type { ReactNode } from "react";
import { LogoMark, Wordmark } from "@/components/Logo";
import { AccountControl, type AccountSaveStatus } from "@/components/AccountControl";
import { FrontDoorUpgradeButton } from "@/components/FrontDoorUpgrade";

// Minimal top bar shared across every page, mirrors CookPilot's cp-topbar.
// The logo is a home link so the product always feels like one focused utility,
// not a sprawling marketing site. Navigation lives in the footer.
export function SiteHeader({
  backHref,
  actions,
  centerActions = false,
  sticky = false,
  chrome = false,
  saveStatus,
  onRetrySave,
  onSave,
  lead,
  center,
  phoneCenter,
  wordmark = true,
  onNavigateHome,
}: {
  backHref?: string;
  actions?: ReactNode;
  /** Center `actions` in the bar (absolute) rather than right-aligning them.
      Superseded by `center`, which lets a page have both. */
  centerActions?: boolean;
  /** Centred on the page, independent of `actions`. The workspace puts the
      project's title and what kind of document it is here — the two facts that
      say WHICH thing you are looking at. On the workspace they sit in the
      brand's place, because there the document IS what the page is about; the
      logo stays beside them as the way home. */
  lead?: ReactNode;
  /** Centred on the page, independent of `actions`. The workspace puts the
      document's name and kind here — the two facts that say WHICH thing you
      are looking at, which belong in the middle rather than queued up with the
      controls that act on it. */
  center?: ReactNode;
  /** The phone's middle, at 820px and under: centred on the bar both ways,
      kept clear of the logo and the account on either side. The homepage's
      tabs go here. */
  phoneCenter?: ReactNode;
  /** Drop the wordmark, keeping just the mark as the home link. For surfaces
      that put something more useful than the product's own name in that
      corner. */
  wordmark?: boolean;
  sticky?: boolean;
  /** Surface for a sticky header. `"page"` matches the page background while
      keeping scrolled content from showing through the bar. */
  chrome?: boolean | "mobile" | "page";
  saveStatus?: AccountSaveStatus | null;
  onRetrySave?: () => void;
  onSave?: () => void;
  /** Intercepts the logo's navigation home. Given by the workspace, which puts
      the open project away (and animates it going) before it leaves, and owns
      the push itself. */
  onNavigateHome?: () => void;
}) {
  const logo = (
    <>
      <LogoMark size={28} rounded={0} />
      {wordmark && (
        /* The mark alone below `sm`. The name next to it is the same word the
           logo already is, and on a phone it was spending a third of the bar
           to repeat it — a bar that also has to hold a CTA on the landing
           pages. Nothing is lost to a screen reader: the mark is `aria-hidden`
           and the link around it is named "RecipePrinter home" (see
           HomeLink). */
        <Wordmark
          className={`hidden sm:inline-flex text-[length:var(--cp-fs-wordmark-header)] text-ink`}
        />
      )}
    </>
  );

  return (
    <header
      /* One bar height everywhere: the workspace and the marketing pages used
         to run 56px and 62px respectively (`compact`), which is the sizing
         mismatch this component now avoids on purpose — every route gets the
         same chrome. On desktop it is 4px shorter than on a phone (Amelia,
         2026-10-11): a little less air above and below the 32px controls.
         At 820px and under it is /print's phone bar exactly (Amelia,
         2026-12-16): 6px above its 38px buttons and 7 below, /print's 6 plus
         its 1px hairline (globals.css has the rest). */
      /* The surface the bar sits on, for anything drawn over its edge that has
         to cut itself out of it (the usage badge on the avatar). */
      style={{
        ["--rp-header-surface" as string]:
          sticky && chrome === true ? "var(--cp-chrome-ground)" : "var(--cp-page)",
      }}
      className={`rp-site-header no-print relative flex items-center justify-between gap-cp-3 sm:gap-cp-4 px-cp-4 sm:px-cp-6 flex-nowrap min-h-[59px] sm:min-h-[55px] max-[820px]:pt-1.5 max-[820px]:pb-[7px] ${
        sticky
          ? /* `--z-sticky` (globals.css), not a bare Tailwind number — this
               header is what establishes the account dropdown's own stacking
               context (it's a positioned descendant of THIS element, not the
               page root), so whatever tier the header sits at is the ceiling
               the dropdown can ever reach, no matter its own z-index. On
               /print, a plain `z-10` here left the dropdown trapped below the
               floating mobile toolbar (z-index 75) and the mobile sheets
               (77-81) — raising the header to the tier the app's own scale
               already reserves for "the workspace header, the rail, the
               mobile bars" clears all of them at once. */
            `sticky top-0 z-[var(--z-sticky)] py-[10px] ${
              /* Marketing pages use the opaque page surface so scrolled
                 content cannot show through. Workspace chrome keeps its
                 separate near-white surface and hairline. */
              chrome === "page"
                ? "bg-page"
                : chrome === "mobile"
                ? "bg-chrome border-b border-line sm:bg-transparent sm:border-b-0"
                : chrome
                  ? "bg-chrome border-b border-line"
                  : ""
            }`
          : ""
      }`}
    >
      {/* The left group: the way home, and — where a page provides one — what
          you are looking at, sitting where the product's name would otherwise
          be. `min-w-0` so the name is what truncates when the bar gets tight,
          rather than shoving the buttons off the end.

          At 820px and under (where /print swaps to its own mobile bar) the
          default upgrade moves to the right group instead, between the page's
          own button ("Go to printer", "Start a cookbook") and the account, as
          the crown sits beside the avatar in /print's mobile bar (Amelia,
          2026-11-13). A page's own `lead` stays here. */}
      <div className="flex items-center gap-cp-3 min-w-0 max-[820px]:flex-1 max-[820px]:justify-between">
        <HomeLink href={backHref ?? "/"} onNavigateHome={onNavigateHome}>
          {logo}
        </HomeLink>
        {/* "Upgrade to Pro" on every page unless the page brings its own (the
            workspace) or asks for none (`lead={null}`, the error pages). */}
        {lead === undefined ? (
          <div className="contents max-[820px]:hidden">
            <FrontDoorUpgradeButton />
          </div>
        ) : (
          lead
        )}
      </div>
      {/* Centred on the PAGE, not between its neighbours — absolutely
          positioned so the title holds still as the buttons beside it change
          width (Buy & Print appears and disappears with the paywall, the save
          state comes and goes). A flex-centred middle column would slide the
          title sideways every time one of those changed, which reads as the
          page twitching. `pointer-events` is restored on the content so the
          full-width box doesn't swallow clicks meant for the bar. */}
      {(center || (actions && centerActions)) && (
        <div className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center px-cp-6">
          <div className="pointer-events-auto flex items-center min-w-0 max-w-[min(44%,26rem)]">
            {center ?? actions}
          </div>
        </div>
      )}
      {/* Over the bar's full width, not between its neighbours, so the
          middle is the bar's middle: 58px clear each side is the widest the
          account ever reaches in (16px padding, 38px button, 4px over) and so
          more than the logo needs. Top to the hairline's line, as /print's
          bar centres its buttons (6px above, 7 below). */}
      {phoneCenter && (
        <div className="rp-phone-center pointer-events-none absolute inset-x-0 top-0 bottom-px hidden px-[58px] max-[820px]:flex justify-center">
          <div className="pointer-events-auto flex h-full w-full min-w-0 justify-center">{phoneCenter}</div>
        </div>
      )}
      <div className="relative z-[1] flex items-center gap-cp-2 sm:gap-cp-3 flex-nowrap justify-end shrink-0">
        {actions && !centerActions ? actions : null}
        {/* The phone's place for the default upgrade: after the page's own
            button, beside the account (see the left group's note). Not
            beside a `phoneCenter` (the homepage's tabs): no crown in a bar
            that carries the tabs (Amelia, 2026-12-16). */}
        {lead === undefined && !phoneCenter && (
          <div className="hidden max-[820px]:contents">
            <FrontDoorUpgradeButton />
          </div>
        )}
        {/* "header" is this bar's own control size — see `AccountControl`,
            which sits between the workspace's 30px chrome and the 34px full
            size neither of which this shared bar uses anymore. */}
        <AccountControl
          compact="header"
          saveStatus={saveStatus}
          onRetry={onRetrySave}
          onSave={onSave}
        />
      </div>
    </header>
  );
}
