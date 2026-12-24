# Fonts

Every face is served from here, with its licence. A font is several files, and a browser fetches one
only when the page draws a character in it:

- `<name>-latin-*`: the basic letters (Western European), declared in `app/layout.tsx` as
  `--font-<name>-base`. Fontsource's packaging of the Google fonts.
- `<name>-more-*`: everything else we support, declared in the generated `more-letters.css`, which also
  defines `--font-<name>` as those letters over the base ones. Styles use `--font-<name>`, never `-base`.

| File | Holds |
| --- | --- |
| `more-latin` | Polish, Czech, Slovak, Hungarian, Romanian, Turkish, Croatian, Baltic, and Vietnamese where the font has it |
| `more-accents` | the same letters, built from the font's own letters and accents, where it was never drawn with them (Caprasimo, Creepster, Gochi Hand) |
| `more-fractions` | ⅓ ⅔ ⅕ ⅖ ⅗ ⅘ ⅙ ⅚ ⅛ ⅜ ⅝ ⅞, built from the font's own ½ and ¾ (or its own glyph, where it has one) |
| `more-vi`, `more-cyrillic`, `more-greek` | those scripts. A font without one borrows it from a similar font at a matching weight |

Hebrew, Arabic, Chinese, Japanese and Korean are not covered: they fall to the device's own fonts.

## Adding or changing a face

1. Copy its latin woff2 and licence here from `@fontsource/<name>`, and declare it in `app/layout.tsx`
   with `variable: "--font-<name>-base"`.
2. Add it to `SOURCES` and `FACES` in `scripts/fonts/build-more-letters.py`, with the same weight as the
   layout, and run the script (its header says how). `lib/selfHostedFonts.test.ts` fails until you do.
3. Look at the new letters in Safari as well as Chrome. Safari ignores `font-weight` in a variable
   font that has no `STAT` table, and draws it at its thinnest.

The generated files are changed versions, so they carry an `RP` name inside, as the licences ask.
