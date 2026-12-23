// Lightweight inline icons (RecipePrinter has no icon dependency). Stroke-based
// to echo the weight of CookPilot's Phosphor icons.
import type { SVGProps } from "react";

// Shared icon-size scale so nearby components land on the same value instead
// of each picking its own close-enough number (this replaced e.g. XIcon
// close buttons at both 16 and 17, and meta icons split between 13 and 14).
// Icons that intentionally stand out on their own — empty-state graphics,
// the upload dropzone glyph — size themselves directly instead of using this.
// Which step a given icon takes is decided by WHAT IT SITS IN, not by the call
// site, or the same button ends up with a 16px glyph on one side and a 14px one
// on the other (the rail's Add carried exactly that pair):
//   - a LEADING icon takes its control's size — `md` inside any .btn, so Save,
//     Print, Add recipes and Add cover all match;
//   - a TRAILING disclosure chevron takes the TEXT's size (`sm`), because it
//     belongs to the label rather than to the button;
//   - meta icons beside small text are `sm`; glyphs inside a status chip `xs`.
export const ICON_SIZE = {
  xs: 12, // micro badges, inline chip checkmarks
  sm: 14, // meta icons (clock/servings/external-link), trailing chevrons
  md: 16, // leading icons in buttons, close icons, standard controls
  lg: 18, // default size — nav/toolbar icons, matches Base's own default
} as const;

type IconProps = SVGProps<SVGSVGElement> & { size?: number };

function Base({ size = 18, children, ...props }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      {children}
    </svg>
  );
}

// A dial with its needle: usage, before there is any to draw. The free-import
// button shows this until the first import, then its ring.
export const GaugeIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M5.6 18a9 9 0 1112.8 0" />
    <path d="M12 13.5l3.6-4.6" />
    <circle cx="12" cy="13.5" r="1.1" />
  </Base>
);

// The homepage's snow button; struck through while the snow is off.
export const SnowflakeIcon = ({ off = false, ...p }: IconProps & { off?: boolean }) => (
  <Base strokeWidth="1.25" {...p}>
    <path d="M12 2v20M3.3 7l17.4 10M3.3 17l17.4-10" />
    <path d="M9.6 3.3L12.0 5.7L14.4 3.3M18.3 5.6L17.5 8.8L20.7 9.7M20.7 14.3L17.5 15.1L18.3 18.4M14.4 20.7L12.0 18.3L9.6 20.7M5.7 18.4L6.5 15.2L3.3 14.3M3.3 9.7L6.5 8.8L5.7 5.6" />
    {off && <path d="M3.5 3.5l17 17" stroke="var(--cp-page)" strokeWidth="5" />}
    {off && <path d="M3.5 3.5l17 17" />}
  </Base>
);

// An open eye: "show what's typed" on a password field.
export const EyeIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
    <circle cx="12" cy="12" r="3" />
  </Base>
);

// The same eye, struck through: "hide it again".
export const EyeOffIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M9.9 5.7A9.6 9.6 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 01-2.6 3.4" />
    <path d="M6.1 7.3C3.8 9 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1.1" />
    <path d="M9.9 9.9a3 3 0 004.2 4.2" />
    <path d="M3.5 3.5l17 17" />
  </Base>
);

export const LinkIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M9 15l6-6" />
    <path d="M11 6l1-1a4 4 0 015.7 5.7l-2 2" />
    <path d="M13 18l-1 1a4 4 0 01-5.7-5.7l2-2" />
  </Base>
);

export const CameraIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 8.5A2.5 2.5 0 0 1 6.5 6h1.6l1.4-2h5l1.4 2h1.6A2.5 2.5 0 0 1 20 8.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 17.5z" />
    <circle cx="12" cy="13" r="3.2" />
  </Base>
);

export const ImageIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="4" width="18" height="16" rx="2.5" />
    <circle cx="8.5" cy="9.5" r="1.6" />
    <path d="M21 16l-5-5L5 20" />
  </Base>
);

export const TextIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 5h14" />
    <path d="M5 10h14" />
    <path d="M5 15h9" />
    <path d="M5 20h6" />
  </Base>
);

export const SearchIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="M16 16l4 4" />
  </Base>
);

export const XIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 6l12 12" />
    <path d="M18 6L6 18" />
  </Base>
);

export const MinusIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 12h14" />
  </Base>
);

export const PlusIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 5v14" />
    <path d="M5 12h14" />
  </Base>
);

export const ChevronLeftIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M15 6l-6 6 6 6" />
  </Base>
);

export const ChevronRightIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M9 6l6 6-6 6" />
  </Base>
);

export const UndoIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M9 14L4 9l5-5" />
    <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
  </Base>
);

/** Start over: a circle that turns back to its start. Same construction
    as Lucide's rotate-ccw (ISC). The homepage's cookbook demo uses it. */
export const ReplayIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
    <path d="M3 3v5h5" />
  </Base>
);

/** Pause and play, for the homepage's cookbook demo. Same construction as
    Lucide's pause and play (ISC). */
export const PauseIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="6" y="4" width="4" height="16" rx="1" />
    <rect x="14" y="4" width="4" height="16" rx="1" />
  </Base>
);

export const PlayIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 3l14 9-14 9V3z" />
  </Base>
);

/** Full screen and back, for the homepage's cookbook demo. Same construction
    as Lucide's maximize and minimize (ISC). */
export const ExpandIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M8 3H5a2 2 0 0 0-2 2v3" />
    <path d="M21 8V5a2 2 0 0 0-2-2h-3" />
    <path d="M3 16v3a2 2 0 0 0 2 2h3" />
    <path d="M16 21h3a2 2 0 0 0 2-2v-3" />
  </Base>
);

export const ShrinkIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M8 3v3a2 2 0 0 1-2 2H3" />
    <path d="M21 8h-3a2 2 0 0 1-2-2V3" />
    <path d="M3 16h3a2 2 0 0 1 2 2v3" />
    <path d="M16 21v-3a2 2 0 0 1 2-2h3" />
  </Base>
);

export const ArrowLeftIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M19 12H5" />
    <path d="M11 6l-6 6 6 6" />
  </Base>
);

export const ArrowRightIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 12h14" />
    <path d="M13 6l6 6-6 6" />
  </Base>
);

/* Undo (UndoIcon, above) mirrored: redo. */
export const RedoIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M15 14l5-5-5-5" />
    <path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" />
  </Base>
);

/* Two arrows swapping places: "move this to the other chapter". A folder read
   as filing the whole project away and a single arrow as navigation; the pair
   says the thing changes which group it is in. */
export const MoveToSectionIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 8h13" />
    <path d="M14 5l3 3-3 3" />
    <path d="M20 16H7" />
    <path d="M10 13l-3 3 3 3" />
  </Base>
);

export const ChevronDownIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 9l6 6 6-6" />
  </Base>
);

// A bulleted and a numbered list, as a document editor's list buttons draw them.
export const BulletListIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <circle cx="5" cy="6" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="5" cy="12" r="1.2" fill="currentColor" stroke="none" />
    <circle cx="5" cy="18" r="1.2" fill="currentColor" stroke="none" />
  </Base>
);
export const NumberListIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M10 6h10M10 12h10M10 18h10" />
    <path d="M4 4.5l1.3-.8V8M3.6 8h3.2" strokeWidth="1.3" />
    <path d="M3.7 11.2a1.3 1.3 0 0 1 2.5.5c0 .9-2.5 2.2-2.5 3h2.7" strokeWidth="1.3" />
  </Base>
);
export const MoreVerticalIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none" />
  </Base>
);

export const MoreHorizontalIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
  </Base>
);

export const CookPilotLogoIcon = ({
  size = 18,
  className = "",
}: {
  size?: number;
  className?: string;
}) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img
    src="/images/cookpilot-logo.png"
    alt=""
    aria-hidden
    className={className}
    style={{ width: size, height: size, objectFit: "contain" }}
  />
);

export const UploadIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 16V4" />
    <path d="M7 9l5-5 5 5" />
    <path d="M4 17v2a1 1 0 001 1h14a1 1 0 001-1v-2" />
  </Base>
);

export const DownloadIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 4v12" />
    <path d="M7 11l5 5 5-5" />
    <path d="M4 20h16" />
  </Base>
);

/**
 * A file of a named format: a page with a folded corner and the format on a
 * band across it, the way a desktop shows a PDF or a PNG. PDF, PNG and JPG have
 * no shared glyph of their own (the one real logo is Adobe's), so the letters
 * are what make each one recognisable. One colour, like every other icon here.
 */
export function FileTypeIcon({
  label,
  size = 22,
  ...props
}: IconProps & { label: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden {...props}>
      <path
        d="M14.5 2.75H7A1.75 1.75 0 0 0 5.25 4.5v15A1.75 1.75 0 0 0 7 21.25h10a1.75 1.75 0 0 0 1.75-1.75V7z"
        fill="var(--cp-card)"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      <path d="M14.5 2.75V7h4.25" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
      <rect x="1.5" y="10.5" width="21" height="8.5" rx="2" fill="currentColor" />
      <text
        x="12"
        y="17.1"
        textAnchor="middle"
        fontSize="6.4"
        fontWeight="800"
        letterSpacing="0.3"
        fill="var(--cp-card)"
        fontFamily="inherit"
      >
        {label}
      </text>
    </svg>
  );
}

export const PrintIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M7 9V3h10v6" />
    <path d="M7 19H5a2 2 0 01-2-2v-4a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2h-2" />
    <rect x="7" y="15" width="10" height="6" rx="1" />
  </Base>
);

export const CropIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M6 2v14a2 2 0 0 0 2 2h14" />
    <path d="M18 22V8a2 2 0 0 0-2-2H2" />
  </Base>
);

export const PencilIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
  </Base>
);

export const TrashIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 7h16" />
    <path d="M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2" />
    <path d="M6 7l1 13a1 1 0 001 1h8a1 1 0 001-1l1-13" />
  </Base>
);

// Two sheets, one over the other: copy to the clipboard.
export const CopyIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15H4.5A1.5 1.5 0 013 13.5v-9A1.5 1.5 0 014.5 3h9A1.5 1.5 0 0115 4.5V5" />
  </Base>
);

export const CheckIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 13l4 4L19 7" />
  </Base>
);

// A tick in a circle: done, and ready for the next one.
export const CheckCircleIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 12.2l2.4 2.4 4.6-4.8" />
  </Base>
);

// The save cloud's two states (SaveCloudButton). The cloud is open at the
// bottom and the arrow or check drops through the gap at full size: drawn
// inside a closed cloud, both were too small to read at header size
// (Amelia, 2026-11-22). Same construction as Lucide's cloud icons (ISC).
export const CloudCheckIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 17.74A7 7 0 1 1 15.71 10h1.79a4.5 4.5 0 0 1 1.5 8.74" />
    <path d="M9 18l2.5 2.5L17 15" />
  </Base>
);

// Not saved yet: the same open cloud with an arrow going UP into it, to put
// the project in Projects. The arrow pointed down until 2026-12-18, Lucide's
// cloud-download, and people who wanted a file pressed it as Download.
export const CloudUploadIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4.39 15.27A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.44 8.28" />
    <path d="M12 13v8" />
    <path d="M8 17l4-4 4 4" />
  </Base>
);

// A classic filled crown — three points topped with small jewels, sitting on
// a rounded band — the "requires Pro" mark (ProBadge). The familiar
// "king's crown" silhouette rather than an abstract shape, filled solid so
// it stays legible at very small sizes. Wider than tall (about 21 x 15) with
// the outer points at the edges: an earlier draw was 16 x 18 with inward-
// leaning needle points and read as tall and skinny.
export const CrownIcon = (p: IconProps) => (
  <Base {...p} fill="currentColor" stroke="none">
    <path d="M3.5 17L3 8.5L8 12.5L12 6.5L16 12.5L21 8.5L20.5 17Z" />
    <rect x="3.5" y="16" width="17" height="3" rx="1" />
    <circle cx="3" cy="7.8" r="1.4" />
    <circle cx="12" cy="5.6" r="1.5" />
    <circle cx="21" cy="7.8" r="1.4" />
  </Base>
);

// Paprika's own mark, desaturated, the same treatment CookPilot's gets above.
//
// A drawn pepper was tried first and read as generic fruit at 18px, which is
// the size that matters — the row it names is an integrations list, where a
// product's real icon is what people scan for. Nominative use: it identifies
// whose recipes the row imports, nothing more, and the greyscale keeps it a
// label rather than a badge implying they had anything to do with this.
export const PaprikaLogoIcon = ({
  size = 18,
  className = "",
}: {
  size?: number;
  className?: string;
}) => (
  // eslint-disable-next-line @next/next/no-img-element
  <img
    src="/images/paprika-logo.png"
    alt=""
    aria-hidden
    className={className}
    // No `borderRadius` here any more. The greyscale asset was a full-bleed
    // square that needed CSS to round it; this one is the real app icon, whose
    // corners are part of the artwork, and rounding it again cut into them.
    style={{ width: size, height: size, objectFit: "contain" }}
  />
);

// The "Recipe apps" import tab: the libraries you can bring recipes over from.
// Deliberately source-neutral — it stands for CookPilot, Paprika and whatever
// comes next, so it can't be any one of their marks.
export const AppsIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
  </Base>
);

/** Every page laid out small, side by side: PowerPoint's Slide Sorter view.
    Opens the cookbook's page structure on mobile. */
export const PagesIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="4.5" width="7.5" height="6" rx="1.2" />
    <rect x="13.5" y="4.5" width="7.5" height="6" rx="1.2" />
    <rect x="3" y="13.5" width="7.5" height="6" rx="1.2" />
    <rect x="13.5" y="13.5" width="7.5" height="6" rx="1.2" />
  </Base>
);

/** Two sliders, each with its knob: options for the thing beside it. The
    organizer search's Find / Replace and where-to-look menu (after Figma's
    find). Not FilterIcon, the funnel that narrows which recipes show. */
export const SlidersIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M8 4v16" />
    <path d="M16 4v16" />
    <circle cx="8" cy="9" r="2.2" fill="var(--cp-card, #fff)" />
    <circle cx="16" cy="15" r="2.2" fill="var(--cp-card, #fff)" />
  </Base>
);

/** A magnifier with an arrow curling out of it: find, then put something in
    its place. The organizer's Find and replace. Not SwapIcon, which already
    means moving a recipe to another chapter. */
export const ReplaceIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="9" cy="8.5" r="5" />
    <path d="M12.6 12.1L15 14.5" />
    <path d="M5 16.5c0 2 1.3 3.5 3.5 3.5H19" />
    <path d="M16.5 17.5L19 20l-2.5 2.5" />
  </Base>
);

/** Two arrows passing each other: one thing swapped for another. Print a
    different recipe in place of the one on the page. */
export const SwapIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 8h14" />
    <path d="M15 5l3 3-3 3" />
    <path d="M20 16H6" />
    <path d="M9 13l-3 3 3 3" />
  </Base>
);

/** A page with a plus: pages the book gains (dedication, contents). */
export const PagePlusIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M14 3.5H7A2 2 0 005 5.5v13a2 2 0 002 2h10a2 2 0 002-2V8.5z" />
    <path d="M14 3.5v5h5" />
    <path d="M12 11.5v6M9 14.5h6" />
  </Base>
);

export const GiftIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="8" width="18" height="4" rx="1" />
    <path d="M12 8v13" />
    <path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7" />
    <path d="M7.5 8a2.5 2.5 0 0 1 0-5A4.8 8 0 0 1 12 8a4.8 8 0 0 1 4.5-5 2.5 2.5 0 0 1 0 5" />
  </Base>
);

export const BookIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 5.5C4 4.67 4.67 4 5.5 4H12v16H5.5A1.5 1.5 0 014 18.5v-13z" />
    <path d="M20 5.5c0-.83-.67-1.5-1.5-1.5H12v16h6.5a1.5 1.5 0 001.5-1.5v-13z" />
  </Base>
);

/** A shopfront under an awning — the copy shop you walk into, as opposed to a
    service you upload to. */
export const StorefrontIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M3.5 9.5L5.5 4.5h13l2 5z" />
    <path d="M5.5 9.5v10a1 1 0 001 1h11a1 1 0 001-1v-10" />
    <path d="M9.5 20.5v-6h5v6" />
  </Base>
);

/** Anywhere else on the internet. */
export const GlobeIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M3.5 12h17" />
    <path d="M12 3.5c2.2 2.3 3.3 5.1 3.3 8.5S14.2 18.2 12 20.5c-2.2-2.3-3.3-5.1-3.3-8.5S9.8 5.8 12 3.5z" />
  </Base>
);

export const ExternalIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M14 5h5v5" />
    <path d="M19 5l-7 7" />
    <path d="M19 14v4a1 1 0 01-1 1H6a1 1 0 01-1-1V6a1 1 0 011-1h4" />
  </Base>
);

export const InfoIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5" />
    <path d="M12 7.6v.6" />
  </Base>
);

/** A warning triangle, for an import that did not become a recipe. */
export const AlertIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M10.3 4.3a2 2 0 013.4 0l7 11.9A2 2 0 0119 19.2H5a2 2 0 01-1.7-3L10.3 4.3z" />
    <path d="M12 9.5v4" />
    <path d="M12 16.3v.6" />
  </Base>
);

/** A wall calendar: a week planned ahead. */
export const CalendarIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="2" />
    <path d="M3.5 10h17" />
    <path d="M8 3v4" />
    <path d="M16 3v4" />
  </Base>
);

/** A heart: the people a recipe is for. */
export const HeartIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.2a4.3 4.3 0 0 1 7.5 2.6C19.5 15.4 12 20 12 20z" />
  </Base>
);

/** A four-pointed sparkle: something of your own invention. */
export const SparkleIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12 3.5l1.9 5.6 5.6 1.9-5.6 1.9-1.9 5.6-1.9-5.6-5.6-1.9 5.6-1.9z" />
    <path d="M18.5 16v4" />
    <path d="M16.5 18h4" />
  </Base>
);

export const ClockIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 1.8" />
  </Base>
);

export const UsersIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="9" cy="8" r="3.2" />
    <path d="M3.5 19a5.5 5.5 0 0111 0" />
    <path d="M16 5.5a3.2 3.2 0 010 6" />
    <path d="M17 14.5a5.5 5.5 0 013.5 4.5" />
  </Base>
);

// A waving hand: hello and thank you (the partner welcome).
export const WaveIcon = (p: IconProps) => (
  <Base {...p}>
    <g transform="rotate(-12 13 13)">
      <path d="M18 11V6.5a1.8 1.8 0 00-3.6 0" />
      <path d="M14.4 10V4.8a1.8 1.8 0 00-3.6 0V6" />
      <path d="M10.8 10.5V6.8a1.8 1.8 0 00-3.6 0V14" />
      <path d="M18 8.6a1.8 1.8 0 013.6 0V14a7.5 7.5 0 01-7.5 7.5h-1.6c-2.6 0-4.2-.8-5.6-2.2l-3.3-3.3a1.8 1.8 0 012.6-2.6L7.2 15" />
    </g>
    <path d="M2.5 6.5c.4-1.6 1.4-2.8 3-3.5" />
    <path d="M2.2 10c.1-.7.3-1.3.6-1.8" />
  </Base>
);

export const AccountIcon = (p: IconProps) => (
  <Base {...p}>
    <circle cx="12" cy="8" r="4" />
    <path d="M4.5 21a7.5 7.5 0 0115 0" />
  </Base>
);

export const SizeIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 9V4h5" />
    <path d="M20 9V4h-5" />
    <path d="M4 15v5h5" />
    <path d="M20 15v5h-5" />
  </Base>
);

// Sort: three rules of decreasing length. Reads as "put these in an order"
// without committing to a direction the way an arrow glyph would.
export const SortIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M5 7h14" />
    <path d="M5 12h9" />
    <path d="M5 17h5" />
  </Base>
);

// Side panels: a window with its sidebar ruled off, the glyph every desktop
// app uses for "show or hide the panels".
export const SidePanelsIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3" y="5" width="18" height="14" rx="2.5" />
    <path d="M9 5v14" />
  </Base>
);

// Filter: a funnel, so it never reads as Sort's stacked rules beside it.
export const FilterIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M4 5h16l-6 7.5V19l-4-2v-4.5L4 5z" />
  </Base>
);

export const GripIcon = (p: IconProps) => (
  <Base {...p} fill="currentColor" stroke="none">
    <circle cx="9" cy="6" r="1.4" />
    <circle cx="15" cy="6" r="1.4" />
    <circle cx="9" cy="12" r="1.4" />
    <circle cx="15" cy="12" r="1.4" />
    <circle cx="9" cy="18" r="1.4" />
    <circle cx="15" cy="18" r="1.4" />
  </Base>
);

export const TemplateIcon = (p: IconProps) => (
  <Base {...p}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="2.5" />
    <path d="M3.5 9.5h17" />
    <path d="M9.7 9.5v11" />
  </Base>
);

export const SettingsIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
    <circle cx="12" cy="12" r="3" />
  </Base>
);

export const LogoutIcon = (p: IconProps) => (
  <Base {...p}>
    <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
    <path d="M16 17l5-5-5-5" />
    <path d="M21 12H9" />
  </Base>
);

export const SpinnerIcon = ({ size = 18, className = "", ...p }: IconProps) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    className={`spin ${className}`.trim()}
    aria-hidden
    {...p}
  >
    <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
    <path d="M21 12a9 9 0 00-9-9" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
  </svg>
);

/** Google's four-colour G, drawn rather than fetched — the sign-in dialog is
    the only place it appears, and a remote asset there would be a blank square
    on the slowest connections. */
export function GoogleIcon({ size = ICON_SIZE.md }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" aria-hidden focusable="false">
      <path fill="#4285F4" d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.49h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.63Z" />
      <path fill="#34A853" d="M9 18c2.43 0 4.47-.8 5.96-2.17l-2.92-2.26c-.81.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18Z" />
      <path fill="#FBBC05" d="M3.97 10.73a5.4 5.4 0 0 1 0-3.46V4.94H.96a9 9 0 0 0 0 8.12l3.01-2.33Z" />
      <path fill="#EA4335" d="M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.94l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z" />
    </svg>
  );
}

/** The Apple mark, in currentColor so it inherits the button's ink. */
export function AppleIcon({ size = ICON_SIZE.md }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" fill="currentColor" aria-hidden focusable="false">
      <path d="M13.19 9.56c-.02-1.96 1.6-2.9 1.67-2.95-.91-1.33-2.33-1.51-2.83-1.53-1.2-.12-2.35.71-2.96.71-.61 0-1.55-.7-2.55-.68-1.31.02-2.52.76-3.2 1.93-1.36 2.37-.35 5.87 1.98 7.79.71.62 1.55 1.32 2.66 1.28 1.07-.04 1.47-.69 2.76-.69s1.66.69 2.79.67c1.15-.02 1.88-.63 2.58-1.26.81-.73 1.15-1.44 1.17-1.48-.03-.01-2.24-.86-2.27-3.4ZM11.3 3.6c.55-.66.92-1.58.82-2.5-.79.03-1.75.53-2.32 1.19-.51.58-.95 1.52-.83 2.42.88.07 1.78-.45 2.33-1.11Z" />
    </svg>
  );
}
