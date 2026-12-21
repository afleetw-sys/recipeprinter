# Design system: layout, dialogs and spacing

How RecipePrinter's screens adapt to the window, and the shared pieces new UI is
built from. `scripts/design-system-audit.mjs` (run by `npm run verify`) enforces
the parts marked **checked**; the rest is the rule to follow. Colour has its own
page, [color-roles.md](color-roles.md). Copy follows [voice.md](voice.md).

## Layouts

Named, not numbered. `lib/breakpoints.json` is the one source; TypeScript reads it
through `lib/breakpoints.ts`, Tailwind as `compact:`, `expanded:` and `touch:`
variants, and print.css/globals.css spell the queries out by hand.
**Checked:** any `@media` with a device-size test must copy one of them exactly.

| Name | What it is |
|---|---|
| `compact` | The phone layout. Phones, the iPad mini and 11" iPads (by device size, either way up), and any window 820px or narrower. |
| `expanded` | The desktop layout: computers over 820px, and 13" iPads. |
| `expandedNarrow` | The desktop layout in a window under 1120px, **by width alone**. /print's settings panel stops being a column and slides over the page (below). |
| `expandedTouch` | The desktop layout on a touch screen (a 13" iPad). |
| `touch` | Any touch screen. Tap areas follow this, never the width. |

Settled (Amelia): the phone/desktop switch for tablets goes by device size,
not rotation. A new rule should go by available width, like `expandedNarrow`,
and never name a device.

Tailwind's own `sm:` (640px) and `lg:` (1024px) are for content that reflows
(a grid going from one column to two), not for layouts.

## Page gutters

16px on a phone, 20px from 640px. /print keeps its own 12px. Approved
2026-12-13.

## /print's settings panel

- Wide desktop window (1120px and up): a column beside the page, resizable, and
  hidden with the rail by the corner button.
- `expandedNarrow` (821 to 1119px): no column. The page takes the room, and the
  same corner button slides the settings over the page's right side, 340px wide
  at most. It closes with the button, Escape, or a press outside it. Anything
  that reveals the settings (the photo-style tip) opens it. Code:
  `app/print/features/config/useSettingsOverlay.ts`, print.css "Settings over
  the page".
- `compact`: settings are bottom sheets from the phone toolbar. Themes is a
  full-height sheet, three themes to a row.

## Dialogs

Every modal goes through `components/Dialog.tsx` (focus trap, Escape, Back,
scroll lock). A new dialog's look is the shared sheet in globals.css:

- `className="sheet-scrim"` for the backdrop.
- `panelClassName="sheet sheet--sm"` or `"sheet sheet--lg"` for the panel:
  - `sheet--sm`, 420px: one decision (sign in, welcome, a short choice or form).
  - `sheet--lg`, 800px: plans side by side, or words beside a picture. Its
    padding grows with the window (`--cp-dialog-pad-wide`, 20 to 32px), so a
    wide panel doesn't read as a small dialog with margins.
- `sheet--split` adds a picture beside the words from 640px (the words side pads
  and scrolls itself).
- On a phone (below 640px) every sheet is a bottom sheet: full width, slides up,
  stops at 92% of the screen and scrolls inside, clear of the home indicator. On
  a 640px-plus window, including the 11" iPad, it's a centred card.
- `sheet__footer` (optional): wrap the dialog's buttons in it when the content
  above can be longer than a phone screen. It pins them to the bottom of
  whatever scrolls, in the card's own fill, with no line and no shadow, like the
  library picker's pinned Add. Used by the Pro upgrade and Make a cookbook.

**Not on the sheet yet:** about fifteen older dialogs (confirmations, rename,
the gift pages, the image picker, the add-recipe and found-recipes lists, the
book designer) are centred cards of their own making, mostly a repeated
`max-w-md` card. They stay centred on a phone, which is fine for a short
confirmation. Don't copy them. Moving one onto the sheet changes how it opens
on a phone, so it's a design decision per dialog, not a cleanup.

**Checked:** a new dialog panel must be a `sheet`; the older ones are frozen in
the audit (`preSheetPanels`), a count per file that can only go down. A `sheet`
panel must name `sheet--sm` or `sheet--lg` and may not set its own `sm:max-w-*`. A panel built from `panel--modal` or `mobile-sheet-panel`
by hand fails, except the two listed in the audit with their reasons: the
feedback form (full screen on a phone) and the cookbook tour (its own stepped
panel).

### Density in upgrade, purchase and onboarding dialogs

What makes these read well is proportion, not only consistent classes:

- One decision per dialog. The main action is the largest thing after the
  title, and on a phone it never scrolls out of sight (`sheet__footer`).
- Pick the size by the content, not the page: two plans side by side or a
  picture need `sheet--lg`; anything else is `sheet--sm`. A one-column dialog
  at 800px makes long lines and a lot of empty panel.
- In a `sheet--split`, the picture serves the words. If the words side is
  cramped (small type, wrapping titles) while the picture side has empty
  space, give the words more of the width rather than shrinking the type.
- Text sizes come from the `--cp-fs-*` scale (**checked**). Plan lists and fine
  print use the small sizes on purpose; titles and prices don't shrink to fit.

## Disabled controls

Buttons and other controls stay pressable. A press that can't do its job yet
says why, where the cook is looking, and points at the next step (Amelia,
2026-12-21):

- **Missing input** (an empty name, a code, an unanswered question): the press
  shows a `.field-error` under the field or question and moves focus there.
  Forms are `noValidate`; never the browser's own bubble.
- **Nothing to act on** (nothing ticked, an empty deck): the press says what to
  tick, or opens the step that fixes it (Print on an empty deck opens Add
  recipe).
- **A limit** (a full collage): the press says what the limit is and how to make
  room.

Disable only while something is **in flight**: a purchase, checkout, save,
sign-in or a file being made, where a second press would do it twice. Show a
spinner or "Opening…" with it. Three other cases may stay disabled because a
press has nothing useful to say: undo and redo with nothing to undo, the ends
of a range or pager (zoom at its limit, Move chapter up on the first chapter),
and a rule that protects the cook's work (Replace can't empty a recipe, and the
row says so). A countdown that names its wait ("Send a new code in 12s") is
fine too.

Never a control that is always disabled (show a label instead), and never a
reason that only a hover tooltip gives: phones have no hover. An option that's
never available is left out, not shown disabled.

## Spacing

The scale is `--cp-space-1…7`: 4, 8, 12, 16, 20, 24 and 32px (`p-cp-N`, `gap-cp-N`
in Tailwind).

- Space **between separate things** (rows, groups, cards, sections, a dialog's
  padding) is on the scale.
- Space **inside one control** (an icon and its label, a chip's padding, a
  badge) may be smaller and off the scale (2, 3, 5 or 6px): it's optical
  tuning of that control, not layout.
- Never under `@media print`, a card, `@page`, `.recipe-spread` or
  `.recipe-page-deck`: printed artwork has its own measurements.

**Checked:** padding and gap written in px in application CSS are counted per
file and can only go down (`spacingLiteralLimits`). Convert one and the audit
asks you to lower the limit.

## Tap areas

44px on touch (`touch`, whatever the layout), and neighbours' tap areas never
overlap. Drawn controls keep their size; the tap area grows around them.
`e2e/touch-targets.spec.ts` checks it.

## Toolbars

One row, never wrapped and never scrolled sideways. When the controls don't
fit the room on screen (a phone, a narrow window, browser or pinch zoom), the
lowest-priority ones move into a More menu at the bar's end, as many as it
takes, chosen from measured widths so a wide screen never sees More. Controls
keep their touch size; the bar loses controls, not size.

- Page toolbar: `PageToolbar`, priorities on each `PageToolbarItem`.
- Text toolbar (the line being edited): `TextBar` in `TextFieldToolbar`,
  priorities in `PRIORITY`. Text size, then Body/Heading, then title case,
  bold and italic, the list, Add below, and Delete last.

## Surfaces

Flat: hairline borders separate things. Shadows only for what floats over
something else: dialogs, menus, toasts, sheets, the settings overlay, a dragged
item. **Checked:** shadows use `--cp-shadow-*` tokens.
