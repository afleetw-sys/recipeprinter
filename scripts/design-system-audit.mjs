import fs from "node:fs";
import path from "node:path";
import { stripCssComments, stripJsComments } from "./stripComments.mjs";

const root = process.cwd();
const failures = [];

/**
 * Source with its comments blanked out, split into lines.
 *
 * Every rule below is a pattern that only means anything in real code, so a
 * comment that merely NAMES one is not a violation — it is usually the note
 * explaining why the real code nearby is the way it is. Scanning raw text made
 * this audit fail on print.css:2177, a comment describing what `font-size: 0`
 * does to a collapsed label, which it read as a `font-size` declaration.
 *
 * `stripComments` preserves length and line breaks, so `index + 1` is still the
 * line number in the file the developer will open.
 */
function scannableLines(file, source) {
  const stripped = file.endsWith(".css") ? stripCssComments(source) : stripJsComments(source);
  return stripped.split("\n");
}

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const target = path.join(directory, entry.name);
    return entry.isDirectory() ? walk(target) : [target];
  });
}

function report(file, line, message) {
  failures.push(`${path.relative(root, file)}:${line}: ${message}`);
}

/**
 * Clay as a word, allowed by exact line and nowhere else.
 *
 * The blanket ban below is the right default: clay is 3.44:1 on page and
 * 3.7:1 on card, under the 4.5:1 that body text answers to. But WCAG asks
 * 3:1 of LARGE text (bold from 18.66px, regular from 24px), and clay clears
 * that, so the rule is a size rule wearing a colour rule's clothes.
 *
 * A line-based scanner cannot see a font size, so the exceptions are listed
 * here by their exact text with the size that justifies each one. Reformat the
 * line and the allowance lapses, which is the point: the next person to touch
 * it has to come back here and re-state why it is safe.
 */
const allowedClayText = new Map([
  [
    '<span className="text-[var(--cp-accent-warm)]">worth making again.</span>',
    "components/HomeKind.tsx — the homepage h1, 800 weight at 44px desktop / 28px mobile",
  ],
  [
    '<span className="text-[var(--cp-accent-warm)]">worth keeping.</span>',
    "components/HomeKind.tsx — the homepage h1 on the Cookbook tab, same size",
  ],
  [
    'Get <span className="text-[var(--cp-accent-warm)]">50% off</span> your first{" "}',
    "components/ProUpgradeDialog.tsx — the sale title, 800 weight at --cp-fs-dialog-title (1.24rem, 19.8px)",
  ],
]);

const exemptTsx = new Set([
  "app/opengraph-image.tsx", // generated brand artwork
  "app/print/harness/LayoutHarness.tsx", // internal diagnostic UI
  "components/RecipeCardPrint.tsx", // printable theme artwork
  "components/SupportRecipePrinterLink.tsx", // externally branded Buy Me a Coffee treatment
]);

for (const directory of ["app", "components"]) {
  for (const file of walk(path.join(root, directory)).filter((name) => name.endsWith(".tsx"))) {
    const relative = path.relative(root, file);
    if (exemptTsx.has(relative)) continue;
    const lines = scannableLines(file, fs.readFileSync(file, "utf8"));
    lines.forEach((line, index) => {
      if (/text-\[(?:\d|\.\d)/.test(line)) {
        report(file, index + 1, "use a text-cp-* typography token");
      }
      if (/rounded-\[(?:\d|\.\d)/.test(line)) {
        report(file, index + 1, "use the shared radius scale");
      }
      if (/shadow-\[(?!var\(--cp-)/.test(line)) {
        report(file, index + 1, "use a shadow-cp-* elevation token");
      }
      if (/\bshadow(?:-(?:sm|md|lg|xl|2xl))?\b/.test(line) && !/shadow-cp-/.test(line)) {
        report(file, index + 1, "do not use Tailwind's default shadow scale");
      }
      if (/(?:bg|text|border)-\[(?:#|rgba?\()/.test(line)) {
        report(file, index + 1, "use a named color token");
      }
    });
  }
}

// The center of print.css is printable artwork and intentionally owns its own
// physical-unit type, radii, colors, and shadows. Audit only application UI:
// workspace chrome before the themes and modal chrome after them.
const cssTargets = [
  { file: "app/globals.css", ranges: [[1, Infinity]] },
  {
    file: "app/print/print.css",
    ranges: [[1, 2737]],
    // Selectors rather than line numbers: printable artwork legitimately uses
    // physical-unit typography and its own colours, and it grows as themes
    // evolve, so any line number written here goes stale. Each pair is a run of
    // application UI stranded inside that artwork.
    markerRanges: [
      // The image picker — a dialog, not artwork. It sat outside every audited
      // range, which is why its backdrop kept a hand-mixed gray-900 scrim long
      // after --cp-scrim existed to be the one scrim.
      [".image-picker__trigger {", ".recipe-card__cover-photo--grid {"],
      [".print-success-dialog {", "@page rp-card-6x4 {"],
    ],
  },
];

// Spacing written as px in application CSS, counted per file: a ratchet, not
// a ban. Paddings and gaps that sit on the scale (4, 8, 12, 16, 20, 24, 32)
// read `var(--cp-space-N)`; off-scale ones (6, 10, 14...) are real design
// choices that wait for a reviewed change. The count may only go down: a new
// literal fails here, and moving one to a token fails until its limit is
// lowered to match, so the gain can't quietly be spent again.
const spacingLiteralLimits = new Map([
  ["app/globals.css", 80],
  ["app/print/print.css", 77],
]);
const spacingLiteralCounts = new Map();

// Colours a stylesheet may still write by hand, with the reason. Anything else
// belongs to a token: the palette is five values and white, and a literal is
// how a sixth gets in without anyone deciding to add one.
const allowedColorLiterals = new Map([
  // The print reset. Physical paper and near-black toner, deliberately not the
  // UI's card and ink — the screen palette has no say in what a printer does.
  ["background: #fff !important;", "print reset"],
  ["color: #1a1a1a !important;", "print reset"],
]);

for (const target of cssTargets) {
  const file = path.join(root, target.file);
  // Stripped before the marker search too, so a selector quoted in a comment
  // can't be mistaken for the section boundary it names.
  const lines = scannableLines(file, fs.readFileSync(file, "utf8"));
  const at = (marker) => {
    const index = lines.findIndex((line) => line.trim() === marker);
    if (index < 0) throw new Error(`${target.file}: section marker not found: ${marker}`);
    return index + 1;
  };
  const audited = [
    ...target.ranges,
    ...(target.markerRanges ?? []).map(([from, to]) => [at(from), at(to) - 1]),
  ];
  // The property each line belongs to, carried across line breaks. A colour
  // literal means something entirely different depending on its property, and
  // the declaration that owns it is often three lines up: the rail thumbnail's
  // `mask-image` opens on one line and its two gradients sit on the next two,
  // so a line-local check read those masks as four stray blacks.
  const propertyByLine = [];
  let open = null;
  for (const line of lines) {
    const property = open ?? line.match(/([\w-]+)\s*:/)?.[1] ?? null;
    propertyByLine.push(property);
    // A declaration runs until its semicolon, however many lines that takes.
    // Closing on "the line held no colon" instead was wrong in exactly the case
    // this exists for: a mask's second gradient sits on a line with no colon of
    // its own, so the property was dropped one line before it was needed.
    open = /[;{}]/.test(line) ? null : property;
  }
  lines.forEach((line, index) => {
    const lineNumber = index + 1;
    if (!audited.some(([start, end]) => lineNumber >= start && lineNumber <= end)) return;
    const font = line.match(/font-size\s*:\s*([^;]+)/)?.[1].trim();
    // `em` (relative sizing inside printed artwork) is exempt; `rem` is NOT.
    // A bare `endsWith("em")` also matched every `rem` literal in the codebase,
    // which quietly exempted the whole file from the one check this rule
    // exists to make — `font-size: 0.62rem` passed for as long as it stood.
    if (font && !font.startsWith("var(--cp-fs") && font !== "0" && !font.startsWith("clamp(") && !/(^|[\d.])em$/.test(font)) {
      report(file, lineNumber, "use a --cp-fs-* typography token");
    }
    const shadow = line.match(/box-shadow\s*:\s*([^;]+)/)?.[1].trim();
    if (shadow && !shadow.startsWith("var(--cp-") && shadow !== "none" && !shadow.startsWith("0 0 0")) {
      report(file, lineNumber, "use a --cp-shadow-* elevation token");
    }
    // A hand-written colour in application CSS. The .tsx pass has caught
    // `bg-[#...]` for a while; the CSS pass checked type, elevation and
    // undefined var() names but never colour, which is the blind spot five
    // dialog scrims lived in — two off-palette tints (slate-900 and gray-900)
    // across four blur radii, all of them meaning "dim the page behind this".
    //
    // Two properties are exempt by name. A custom property is where a literal
    // BELONGS: `:root` is the palette, and forbidding hex there would leave the
    // colours nowhere to be written down. A mask's #000 is an alpha stencil
    // rather than a colour — nothing about it follows the palette.
    const property = propertyByLine[index] ?? "";
    const exempt = property.startsWith("--") || /mask/.test(property);
    if (!exempt && !allowedColorLiterals.has(line.trim())) {
      const literal = line.match(/#[0-9a-fA-F]{3,8}\b|\brgba?\([^)]*\)/)?.[0];
      if (literal && /(?:background|color|border|outline|fill|stroke|box-shadow|-color)\s*:|color-mix|gradient/.test(line)) {
        report(file, lineNumber, `use a --cp-* colour token, not ${literal}`);
      }
    }
    const spacing = line.match(/(?:^|[{;\s])(?:padding(?:-[a-z-]+)?|gap|row-gap|column-gap)\s*:\s*([^;}]*)/)?.[1];
    if (spacing && /(?<![\w.-])(?:[1-9]\d*(?:\.\d+)?|0?\.\d+)px\b/.test(spacing)) {
      spacingLiteralCounts.set(target.file, (spacingLiteralCounts.get(target.file) ?? 0) + 1);
    }
  });
}
for (const [file, limit] of spacingLiteralLimits) {
  const count = spacingLiteralCounts.get(file) ?? 0;
  if (count > limit) {
    report(path.join(root, file), 0, `${count} paddings/gaps written in px, over the limit of ${limit}: use var(--cp-space-N) for 4/8/12/16/20/24/32px`);
  } else if (count < limit) {
    report(path.join(root, file), 0, `${count} paddings/gaps written in px, under the limit of ${limit}: lower spacingLiteralLimits in scripts/design-system-audit.mjs to ${count}`);
  }
}

// ── Every --cp-* / --rp-* / --z-* a stylesheet READS must be one it DEFINES ──
// `var()` fails silently: a name with a typo, or one that was never added,
// falls through to its fallback (or to nothing) and ships looking almost
// right. `var(--cp-danger, #b42318)` sat in print.css doing exactly that —
// painting the section-delete hover in a red that matched nothing else in the
// product, because the token is called --cp-error.
{
  const sources = ["app/globals.css", "app/print/print.css"].map((name) => ({
    name,
    text: stripCssComments(fs.readFileSync(path.join(root, name), "utf8")),
  }));
  // A custom property counts as defined wherever it is SET — :root, a component
  // selector, a JSX `style` object, or a next/font `variable`. The bug this
  // catches is a name that is set nowhere at all.
  const defined = new Set();
  for (const { text } of sources) {
    for (const match of text.matchAll(/(--[\w-]+)\s*:/g)) defined.add(match[1]);
  }
  // The font names (generated; see app/fonts/README.md).
  for (const match of fs.readFileSync(path.join(root, "app/fonts/more-letters.css"), "utf8").matchAll(/(--font-[\w-]+):/g)) {
    defined.add(match[1]);
  }
  for (const directory of ["app", "components", "lib"]) {
    for (const file of walk(path.join(root, directory)).filter((n) => /\.tsx?$/.test(n))) {
      const text = fs.readFileSync(file, "utf8");
      // Also `["--rp-spine-w" as string]: ...` — the cast sits between the
      // closing quote and the colon, so skip anything up to that colon.
      for (const match of text.matchAll(/["'`](--[\w-]+)["'`][^:,\n]*[:,]/g)) defined.add(match[1]);
      for (const match of text.matchAll(/variable:\s*["'`](--[\w-]+)/g)) defined.add(match[1]);
    }
  }
  for (const { name, text } of sources) {
    text.split("\n").forEach((line, index) => {
      for (const match of line.matchAll(/var\(\s*(--[\w-]+)/g)) {
        if (!defined.has(match[1])) {
          report(path.join(root, name), index + 1, `${match[1]} is not defined in :root`);
        }
      }
    });
  }
  // tailwind.config.ts reads tokens too, and it was the blind spot: `brand.ink`
  // went on pointing at --cp-accent-ink for a while after that token was
  // deleted. An undefined var() fails silently — the declaration is dropped and
  // the element inherits — so `text-brand-ink` looked plausible everywhere it
  // was used and did nothing at eight call sites. Nothing else catches this:
  // it is not a contrast bug, so a rendered-DOM sweep sees a passing colour.
  {
    const file = path.join(root, "tailwind.config.ts");
    stripJsComments(fs.readFileSync(file, "utf8")).split("\n").forEach((line, index) => {
      // Both spellings: a literal `var(--x)` string, and `token("--x")`, which
      // builds the var() at runtime. Matching only the first is why this check
      // stayed silent the first time it was pointed at this file.
      for (const match of line.matchAll(/var\(\s*(--[\w-]+)|["'`](--[\w-]+)["'`]/g)) {
        const name = match[1] ?? match[2];
        if (!defined.has(name)) {
          report(file, index + 1, `${name} is not defined in :root`);
        }
      }
    });
  }
}

// ── A shared component is defined once, in globals.css ──
// print.css loads AFTER globals.css on /print, so any selector it restates
// wins ties on source order alone — silently, and only on this one route. That
// is how the workspace ended up with a second copy of .control-checkbox whose
// own comment noted the layered original had stopped having any effect.
// Page CSS may position and compose; restating a shared component is the bug.
{
  const selectorsOf = (name) => {
    const text = stripCssComments(fs.readFileSync(path.join(root, name), "utf8"));
    const found = new Map();
    // Keyframe steps (`from`, `to`, `50%`) are per-animation, never shared
    // components — two animations legitimately both have a `from`.
    const keyframeStep = /^(from|to|[\d.]+%)$/;
    for (const match of text.matchAll(/([^{}@;][^{}]*?)\{/g)) {
      const selector = match[1].trim();
      if (!selector || selector.includes("@")) continue;
      const line = text.slice(0, match.index).split("\n").length;
      for (const part of selector.split(",")) {
        const one = part.trim();
        if (!one || keyframeStep.test(one)) continue;
        if (!found.has(one)) found.set(one, line);
      }
    }
    return found;
  };
  const shared = selectorsOf("app/globals.css");
  // Layout that the page legitimately owns on top of a shared shell.
  const allowed = new Set([".recipe-print-shell"]);
  for (const [selector, line] of selectorsOf("app/print/print.css")) {
    if (!shared.has(selector) || allowed.has(selector)) continue;
    report(
      path.join(root, "app/print/print.css"),
      line,
      `${selector} is already defined in app/globals.css:${shared.get(selector)} — page CSS must not restate a shared component`,
    );
  }
}

// ── Cornflower vs clay: the rules from docs/color-roles.md, enforced ──
// A doc nobody can run is a doc that drifts. These are the ways the two-accent
// split has actually been broken, each now a build failure.
{
  // The palette. Five values and white — no darkened siblings, which is the
  // point: the rules below are what those siblings used to buy.
  const paletteLiterals = [
    ["#f4f7f3", "--cp-page"],
    ["#22303a", "--cp-ink"],
    ["#5f6f79", "--cp-ink-soft"],
    ["#4a6fa8", "--cp-accent"],
    ["#c96a4c", "--cp-accent-warm"],
  ];

  // 1. A palette colour written as a literal is a copy that stops following
  //    the token. Only :root may hold the values. print.css below the UI
  //    ranges is exempt: printed artwork owns its own `--recipe-*` palette and
  //    legitimately spells colours out (Classic's clay bullet, for one).
  {
    const file = path.join(root, "app/globals.css");
    const lines = scannableLines(file, fs.readFileSync(file, "utf8"));
    const rootEnd = lines.findIndex((line, index) => index > 0 && line.trim() === "}");
    lines.forEach((line, index) => {
      if (index <= rootEnd) return;
      for (const [hex, token] of paletteLiterals) {
        if (line.toLowerCase().includes(hex)) {
          report(file, index + 1, `${hex} is the ${token} palette value — use var(${token})`);
        }
      }
    });
  }
  for (const directory of ["app", "components"]) {
    for (const file of walk(path.join(root, directory)).filter((n) => n.endsWith(".tsx"))) {
      if (exemptTsx.has(path.relative(root, file))) continue;
      scannableLines(file, fs.readFileSync(file, "utf8")).forEach((line, index) => {
        for (const [hex, token] of paletteLiterals) {
          if (line.toLowerCase().includes(hex)) {
            report(file, index + 1, `${hex} is the ${token} palette value — use var(${token})`);
          }
        }
      });
    }
  }

  // 1b. And no colour literal of ANY kind outside :root — not just the five
  //     palette values. The reserved semantics (--cp-error, --cp-premium) live
  //     in :root like everything else, so they are covered by the same rule:
  //     defined once, referenced by name everywhere. The rule the palette is meant to enforce is "no new
  //     colours", and checking only the known five let a NEW one through: a
  //     darkened clay, say, is not a palette value and so matched nothing.
  //     Everything a UI rule paints is a token or a color-mix of tokens.
  //
  //     `@media print` is exempt and has to be: it forces white paper and
  //     near-black ink, which must not follow the screen palette anywhere.
  {
    const file = path.join(root, "app/globals.css");
    const lines = scannableLines(file, fs.readFileSync(file, "utf8"));
    const rootEnd = lines.findIndex((line, index) => index > 0 && line.trim() === "}");
    let printDepth = 0;
    let inPrint = false;
    lines.forEach((line, index) => {
      if (/@media\s+print/.test(line)) { inPrint = true; printDepth = 0; }
      if (inPrint) {
        printDepth += (line.match(/\{/g) ?? []).length - (line.match(/\}/g) ?? []).length;
        if (printDepth <= 0 && /\}/.test(line)) inPrint = false;
        return;
      }
      if (index <= rootEnd) return;
      const literal = line.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([\d\s.,%]+\)/);
      if (literal) {
        report(file, index + 1, `${literal[0]} is a colour literal — paint from a token or a color-mix of tokens`);
      }
    });
  }

  // 2. Clay is never a word. 3.7:1 on card clears the 3:1 a border, a rule or
  //    an ICON answers to, and nothing more — so `color` is allowed only where
  //    the selector is an svg, which is the one case that is provably a glyph.
  //    Text on a clay tint is --cp-ink, 11:1 against it.
  //
  // 3. Cornflower is a word only on plain paper. 5.1:1 on card and 4.7:1 on
  //    page, but 4.4:1 once it sits on any tint — so a rule that paints a
  //    tinted background may not also set cornflower as its colour.
  for (const name of ["app/globals.css", "app/print/print.css"]) {
    const file = path.join(root, name);
    const text = stripCssComments(fs.readFileSync(file, "utf8"));
    for (const block of text.matchAll(/\{([^{}]*)\}/g)) {
      const body = block[1];
      const colour = body.match(/(?:^|[\s;])color\s*:\s*([^;]+)/)?.[1].trim();
      if (!colour) continue;
      const before = text.slice(0, block.index);
      const line = before.split("\n").length;
      const selector = before.split("}").pop().split("*/").pop().trim();

      if (colour === "var(--cp-accent-warm)" && !selector.endsWith("svg")) {
        report(file, line, "clay is a fill, a border and an icon — never a word. Text on a clay tint is var(--cp-ink)");
      }
      const tinted = /background(?:-color)?\s*:\s*(?:var\(--cp-(?:accent-soft|accent-warm-soft)\)|color-mix)/.test(body);
      if (colour === "var(--cp-accent)" && tinted) {
        report(file, line, "cornflower is 4.4:1 on a tint — text on a tinted surface is var(--cp-ink)");
      }
      // 4. Text ON a filled accent takes the on-accent token. The right answer
      //    flips with the accent — against the old teal ink won at 1.95:1;
      //    against cornflower ink is 2.66:1 and white wins — which is how the
      //    signed-in avatar became the least legible text in the app.
      for (const [fill, expected] of [
        ["--cp-accent", "--cp-on-accent"],
        ["--cp-accent-warm", "--cp-on-accent-warm"],
      ]) {
        const filled = new RegExp(`background(?:-color)?\\s*:\\s*var\\(\\s*${fill}\\s*\\)`).test(body);
        if (filled && colour !== `var(${expected})`) {
          report(file, line, `text on a filled ${fill} must be var(${expected}), not ${colour}`);
        }
      }
    }
  }
  for (const directory of ["app", "components"]) {
    for (const file of walk(path.join(root, directory)).filter((n) => n.endsWith(".tsx"))) {
      if (exemptTsx.has(path.relative(root, file))) continue;
      scannableLines(file, fs.readFileSync(file, "utf8")).forEach((line, index) => {
        if (
          /text-\[var\(--cp-accent-warm\)\]/.test(line) &&
          !allowedClayText.has(line.trim())
        ) {
          report(
            file,
            index + 1,
            "clay is a fill, a border and an icon — never a word (large text can be allowlisted in allowedClayText)",
          );
        }
        if (/bg-\[var\(--cp-accent(?:-warm)?-soft\)\]/.test(line) && /text-\[var\(--cp-accent\)\]/.test(line)) {
          report(file, index + 1, "cornflower is 4.4:1 on a tint — text there is var(--cp-ink)");
        }
        if (/bg-\[var\(--cp-accent\)\]/.test(line) && /text-\[var\(--cp-ink\)\]/.test(line)) {
          report(file, index + 1, "text on a filled --cp-accent must be var(--cp-on-accent)");
        }
      });
    }
  }
}

/**
 * Dialogs: one shell, two sizes (docs/design-system.md, "Dialogs").
 *
 * Seven dialogs each set their own width (400 to 820px) and padding, so no two
 * matched. A `sheet` dialog now picks `sheet--sm` or `sheet--lg` and may not
 * set a width of its own; a modal panel built from `panel panel--modal` by
 * hand is allowed only where the list below says why.
 */
{
  const ownModalPanels = new Map([
    ["components/FeedbackButton.tsx", "full screen on a phone, by design: a long form with a keyboard up"],
  ]);
  const ownSheetPanels = new Map([
    ["components/CookbookWelcomeDialog.tsx", "the cookbook tour's own stepped panel (cookbook-tour__panel)"],
  ]);
  // Dialogs from before the sheet, each a centred card of its own making (most
  // repeat "relative w-full max-w-md rounded-2xl border ... shadow-cp-lg").
  // Frozen: a file may keep the number it has and may only go down. A new
  // dialog is a sheet. Moving these onto it changes how they open on a phone,
  // so each is a design call, not a cleanup (docs/design-system.md).
  const preSheetPanels = new Map([
    ["components/AccountGiftPurchases.tsx", 1],
    ["components/AddRecipeDialog.tsx", 1],
    ["components/ConfirmDialog.tsx", 1],
    ["components/CookbookReadyDialog.tsx", 1],
    ["components/CookbookWelcomeDialog.tsx", 1],
    ["components/FeedbackButton.tsx", 1],
    ["components/FoundRecipesDialog.tsx", 1],
    ["components/ImagePicker.tsx", 1],
    ["components/PrintDialogs.tsx", 1],
    ["components/RenameProjectDialog.tsx", 1],
    ["components/gift/GiftPage.tsx", 3],
    ["components/import/RecipeAppsPanel.tsx", 1],
    ["components/print/BookCapDialog.tsx", 1],
    ["components/print/BookDesigner.tsx", 1],
    ["components/print/PrintAsCardsDialog.tsx", 1],
  ]);
  const nonSheetPanels = new Map();
  for (const directory of ["app", "components"]) {
    for (const file of walk(path.join(root, directory)).filter((name) => name.endsWith(".tsx"))) {
      const relative = path.relative(root, file);
      scannableLines(file, fs.readFileSync(file, "utf8")).forEach((line, index) => {
        const panel = line.match(/panelClassName=(?:"([^"]*)"|\{`([^`]*)`\})/);
        const classes = panel ? panel[1] ?? panel[2] : null;
        if (classes && /(^|\s)sheet(\s|$)/.test(classes)) {
          if (/(^|\s)sm:max-w-/.test(classes)) {
            report(file, index + 1, "a sheet takes sheet--sm or sheet--lg, not its own sm:max-w-*");
          } else if (!/sheet--(sm|lg)/.test(classes)) {
            report(file, index + 1, "pick a sheet size: sheet--sm (420px) or sheet--lg (800px)");
          }
        }
        if (/panelClassName=/.test(line) && !/["`{\s]sheet(["`}\s]|$)/.test(line)) {
          const count = (nonSheetPanels.get(relative) ?? 0) + 1;
          nonSheetPanels.set(relative, count);
          if (count > (preSheetPanels.get(relative) ?? 0)) {
            report(file, index + 1, "a new dialog panel is a sheet: panelClassName=\"sheet sheet--sm\" or \"sheet sheet--lg\" (docs/design-system.md)");
          }
        }
        if (/panel--modal/.test(line) && !ownModalPanels.has(relative)) {
          report(file, index + 1, "build a dialog panel from .sheet, not panel--modal (or add this file to ownModalPanels with why)");
        }
        if (/mobile-sheet-panel/.test(line) && !ownSheetPanels.has(relative)) {
          report(file, index + 1, "build a dialog panel from .sheet, not mobile-sheet-panel (or add this file to ownSheetPanels with why)");
        }
      });
    }
  }
}

/**
 * The layout queries (lib/breakpoints.json), spelled out by hand in the CSS.
 *
 * CSS can't import a variable into `@media`, so the phone and desktop blocks
 * of print.css and globals.css each repeat one of these queries. They have to
 * stay exact copies: a block whose query drifted would lay out one device with
 * half of each layout. Any `@media` that mentions the device-size test must
 * equal one of the named queries, with or without `screen and` on each part.
 */
{
  const named = JSON.parse(fs.readFileSync(path.join(root, "lib/breakpoints.json"), "utf8"));
  const normalise = (query) =>
    query
      .split(",")
      .map((part) => part.trim().replace(/^screen and /, "").replace(/\s+/g, " "))
      .join(", ");
  const known = new Set(Object.values(named).map(normalise));
  for (const file of ["app/globals.css", "app/print/print.css"]) {
    const lines = scannableLines(file, fs.readFileSync(path.join(root, file), "utf8"));
    lines.forEach((line, index) => {
      const query = line.match(/@media\s+([^{]*device-(?:width|height)[^{]*)\{/)?.[1];
      if (query && !known.has(normalise(query))) {
        report(path.join(root, file), index + 1, "this layout query is not one of lib/breakpoints.json's: copy it exactly");
      }
    });
  }
}

if (failures.length) {
  console.error("Design-system audit failed:\n");
  console.error(failures.map((failure) => `  ${failure}`).join("\n"));
  process.exit(1);
}

console.log("Design-system audit passed.");
