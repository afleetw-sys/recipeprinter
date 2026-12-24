import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Fonts are served from app/fonts, never fetched from Google Fonts at build
// time: that fetch failed a Vercel deploy outright (2026-10-01) and quietly
// built with fallback faces in CI, which the layout sweep then measured. See
// the note above the fonts in app/layout.tsx.

const SOURCE_DIRS = ["app", "components", "lib"];

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "node_modules" ? [] : sourceFiles(path);
    return /\.(ts|tsx|css)$/.test(name) ? [path] : [];
  });
}

describe("fonts", () => {
  it("are never fetched from Google Fonts at build or run time", () => {
    const offenders = SOURCE_DIRS.flatMap(sourceFiles).filter((file) =>
      /next\/font\/google|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(readFileSync(file, "utf8")),
    );
    expect(offenders.filter((file) => !file.endsWith("selfHostedFonts.test.ts"))).toEqual([]);
  });

  // The download is drawn by Linux Chromium, which has none of a Mac's system
  // faces and answers a request for one with whatever fontconfig calls its
  // stand-in (Liberation Serif for "Times New Roman"), so a card face that
  // names a system font first previews in one face and downloads in another.
  it("on a recipe card start with a bundled face, so a download matches the preview", () => {
    const css = readFileSync("app/print/print.css", "utf8");
    const stacks = Array.from(css.matchAll(/(?:^|[;{\s])(font-family|--recipe-[a-z0-9-]*font)\s*:\s*([^;}]+)/g), (match) => `${match[1]}: ${match[2]!.trim()}`);
    expect(stacks.length).toBeGreaterThan(0);
    expect(stacks.filter((stack) => !/:\s*(var\(--|inherit\b|initial\b|unset\b)/.test(stack))).toEqual([]);
  });

  // Document is "a recipe typed in Times New Roman". That font is Microsoft's and
  // can't be bundled, and Tinos, its stand-in until 2026-11-12, only shares its
  // widths: the letters are a different design, and it read as "not Times". TeX
  // Gyre Termes is a free Times, with the same shapes and the same widths, so
  // nothing moves.
  it("on the Document theme are a Times, bundled", () => {
    const css = readFileSync("app/print/print.css", "utf8");
    const rule = css.match(/\.recipe-template--document\s*\{([^}]*)\}/)?.[1] ?? "";
    for (const property of ["font-family", "--recipe-title-font"]) {
      expect(rule.match(new RegExp(`(?:^|\\s)${property}\\s*:\\s*([^;]+)`))?.[1], property).toMatch(/^var\(--font-termes\)/);
    }
    const layout = readFileSync("app/layout.tsx", "utf8");
    const termes = layout.match(/localFont\(\{([^]*?)variable:\s*"--font-termes-base"/)?.[1] ?? "";
    expect(termes).toMatch(/\.\/fonts\/tex-gyre-termes\/[^"]+-400-normal\.woff2/);
    expect(termes).toMatch(/\.\/fonts\/tex-gyre-termes\/[^"]+-700-normal\.woff2/);
  });

  it("each come with their licence", () => {
    const families = readdirSync("app/fonts").filter((name) => statSync(join("app/fonts", name)).isDirectory());
    expect(families.length).toBeGreaterThan(0);
    for (const family of families) {
      expect(readdirSync(join("app/fonts", family)), family).toContain("LICENSE.txt");
    }
  });

  // Each font had only the basic Latin letters, so a Ż, ř, ğ or ⅓ was drawn in
  // Arial or Times beside them, at another weight (2026-12-24).
  it("each have the letters of every language we support, and the fractions, at the font's own weights", () => {
    const layout = readFileSync("app/layout.tsx", "utf8");
    const css = readFileSync("app/fonts/more-letters.css", "utf8");
    const needed = {
      polish: "ĄąĆćĘęŁłŃńŚśŹźŻż",
      czechSlovak: "ČčĎďĚěŇňŘřŠšŤťŮůŽžĹĺĽľŔŕ",
      hungarian: "ŐőŰű",
      romanian: "ĂăȘșȚțŞşŢţ",
      turkish: "ĞğİŞş",
      croatian: "ČčĆćĐđŠšŽž",
      baltic: "ĀāĒēĢģĪīĶķĻļŅņŪūĖėĮįŲų",
      vietnamese: "ĂăĐđĨĩŨũƠơƯưẠạẢảẤấẦầẨẩẪẫẬậẮắẸẹỆệỊịỘộỢợỤụỰựỲỳỴỵỶỷỸỹ",
      cyrillic: "АБВГДЕЖЗабвгдежзийклмнопрстуфхцчшщъыьэюяЁёЄєІіЇїҐґЎў",
      greek: "ΑΒΓΔΩαβγδεζηθικλμνξοπρςστυφχψωάέήίόύώΆϊϋΐΰ",
      fractions: "⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞",
    };
    const declared = Array.from(layout.matchAll(/localFont\(\{([^]*?)\}\);/g), ([, body]) => ({
      name: body!.match(/variable: "--font-([a-z-]+)-base"/)?.[1],
      weights: Array.from(body!.matchAll(/weight: "([\d ]+)"/g), (match) => match[1]!),
    })).filter((font) => font.name);
    expect(declared.length).toBeGreaterThan(15);

    const problems: string[] = [];
    for (const { name, weights } of declared) {
      if (!css.includes(`--font-${name}:"RP ${name}",var(--font-${name}-base)`)) problems.push(`${name} is not joined to its extra letters`);
      for (const weight of weights) {
        // A face with any other weight is a separate group the browser may never pick.
        const faces = Array.from(css.matchAll(new RegExp(`@font-face\\{font-family:"RP ${name}";font-style:normal;font-weight:${weight};[^}]*url\\("([^"]+)"\\)[^}]*unicode-range:([^}]+)\\}`, "g")));
        const ranges = faces.flatMap((face) =>
          face[2]!.split(",").map((range) => range.replace("U+", "").split("-").map((hex) => parseInt(hex, 16)))
        );
        for (const [language, letters] of Object.entries(needed)) {
          const missing = Array.from(letters).filter((letter) => {
            const code = letter.codePointAt(0)!;
            // The one font whose base file is whole: it has the European letters itself.
            if (name === "grand-hotel" && code <= 0x17f) return false;
            return !ranges.some(([from, to]) => code >= from! && code <= (to ?? from!));
          });
          if (missing.length) problems.push(`${name} ${weight} has no ${language} ${missing.join("")}`);
        }
        for (const face of faces) {
          const file = readFileSync(join("app/fonts", face[1]!));
          // Safari draws a variable font without a STAT table at its thinnest,
          // whatever the weight asked for. (WOFF2 lists that table by name.)
          if (face[1]!.includes("-wght.") && !file.includes("STAT")) problems.push(`${face[1]} has no STAT table`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});
