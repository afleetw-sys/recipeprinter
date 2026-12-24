#!/usr/bin/env python3
"""Builds the letters and fractions the Latin files in app/fonts leave out.

    python3 -m venv .venv && .venv/bin/pip install fonttools brotli
    .venv/bin/python scripts/fonts/build-more-letters.py <folder of source fonts>

Missing sources are downloaded into that folder. Writes app/fonts/<name>/*-more-*.woff2
and app/fonts/more-letters.css. See app/fonts/README.md for what it does and why.
"""
import os
import sys
import unicodedata
import urllib.request
from concurrent.futures import ProcessPoolExecutor

from fontTools import subset
from fontTools.fontBuilder import FontBuilder
from fontTools.misc.transform import Transform
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.pointPen import SegmentToPointPen
from fontTools.pens.recordingPen import DecomposingRecordingPointPen
from fontTools.pens.ttGlyphPen import TTGlyphPen, TTGlyphPointPen
from fontTools.ttLib import TTFont, newTable
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
from fontTools.ttLib.tables.TupleVariation import TupleVariation
from fontTools.varLib import instancer
from fontTools.varLib.models import VariationModel

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, "app", "fonts")
SRC = sys.argv[1]
GF = "https://raw.githubusercontent.com/google/fonts/main/ofl/"
GYRE = "https://mirrors.ctan.org/fonts/tex-gyre/opentype/"


def span(*parts):
    out = set()
    for p in parts:
        a, _, b = p.partition("-")
        out |= set(range(int(a, 16), int(b or a, 16) + 1))
    return out


# What each file is for. 0131, 0152 and 0153 are already in every Latin file.
LATIN = span("100-107", "10A-113", "116-11B", "11E-123", "12A-12B", "12E-130", "136-137", "139-13E", "141-148",
             "14C-14D", "150-151", "154-155", "158-15B", "15E-165", "16A-16B", "16E-173", "178-17E", "218-21B", "1E9E")
VIETNAMESE = span("128-129", "168-169", "1A0-1A1", "1AF-1B0", "1EA0-1EF9")
CYRILLIC = span("401-40C", "40E-44F", "451-45C", "45E-45F", "490-491")
GREEK = span("386", "388-38A", "38C", "38E-3A1", "3A3-3CE")
FRACTIONS = {0x2153: "13", 0x2154: "23", 0x2155: "15", 0x2156: "25", 0x2157: "35", 0x2158: "45",
             0x2159: "16", 0x215A: "56", 0x215B: "18", 0x215C: "38", 0x215D: "58", 0x215E: "78"}

# id: (source url, axes to pin). wght is the only axis the site moves, bar Fraunces's SOFT.
SOURCES = {
    "manrope": (GF + "manrope/Manrope%5Bwght%5D.ttf", {}),
    "playfair-display": (GF + "playfairdisplay/PlayfairDisplay%5Bwght%5D.ttf", {}),
    "gochi-hand": (GF + "gochihand/GochiHand-Regular.ttf", {}),
    "courier-prime": (GF + "courierprime/CourierPrime-Regular.ttf", {}),
    "courier-prime-bold": (GF + "courierprime/CourierPrime-Bold.ttf", {}),
    "tex-gyre-termes": (GYRE + "texgyretermes-regular.otf", {}),
    "tex-gyre-termes-bold": (GYRE + "texgyretermes-bold.otf", {}),
    "cormorant-garamond": (GF + "cormorantgaramond/CormorantGaramond%5Bwght%5D.ttf", {"wght": 700}),
    "nunito-sans": (GF + "nunitosans/NunitoSans%5BYTLC,opsz,wdth,wght%5D.ttf", {"wdth": 100, "opsz": 12, "YTLC": 500}),
    "berkshire-swash": (GF + "berkshireswash/BerkshireSwash-Regular.ttf", {}),
    "grand-hotel": (os.path.join(OUT, "grand-hotel", "grand-hotel-regular.ttf"), {}),
    "anton": (GF + "anton/Anton-Regular.ttf", {}),
    "caprasimo": (GF + "caprasimo/Caprasimo-Regular.ttf", {}),
    "dm-serif-display": (GF + "dmserifdisplay/DMSerifDisplay-Regular.ttf", {}),
    "dm-sans": (GF + "dmsans/DMSans%5Bopsz,wght%5D.ttf", {"opsz": 14}),
    "fraunces": (GF + "fraunces/Fraunces%5BSOFT,WONK,opsz,wght%5D.ttf", {"opsz": 14, "WONK": 0}),
    "figtree": (GF + "figtree/Figtree%5Bwght%5D.ttf", {}),
    "creepster": (GF + "creepster/Creepster-Regular.ttf", {}),
    "lora": (GF + "lora/Lora%5Bwght%5D.ttf", {}),
    "shantell-sans": (GF + "shantellsans/ShantellSans%5BBNCE,INFM,SPAC,wght%5D.ttf", {"BNCE": 0, "INFM": 0, "SPAC": 0}),
    "nunito": (GF + "nunito/Nunito%5Bwght%5D.ttf", {}),
    "jost": (GF + "jost/Jost%5Bwght%5D.ttf", {}),
    "karla": (GF + "karla/Karla%5Bwght%5D.ttf", {}),
    # Only ever stand-ins, for a script a theme's own font was never drawn in.
    "source-serif-4": (GF + "sourceserif4/SourceSerif4%5Bopsz,wght%5D.ttf", {"opsz": 14}),
    "tinos": (GF + "tinos/Tinos-Regular.ttf", {}),
    "tinos-bold": (GF + "tinos/Tinos-Bold.ttf", {}),
    "cousine": (GF + "cousine/Cousine-Regular.ttf", {}),
    "cousine-bold": (GF + "cousine/Cousine-Bold.ttf", {}),
}

# (css variable, source, the font-weight app/layout.tsx declares, stand-ins by script: source or source@weight)
SANS = {"vi": "manrope", "cyrillic": "manrope", "greek": "manrope"}
SERIF = {"vi": "playfair-display", "cyrillic": "playfair-display", "greek": "source-serif-4"}
HEAVY_SANS = {k: "manrope@800" for k in SANS}
BOLD_SERIF = {"vi": "playfair-display@700", "cyrillic": "playfair-display@700", "greek": "source-serif-4@700"}
BLACK_SERIF = {"vi": "playfair-display@900", "cyrillic": "playfair-display@900", "greek": "source-serif-4@900"}
HAND = {"vi": "shantell-sans@400", "cyrillic": "shantell-sans@400", "greek": "manrope@800"}
HEAVY_HAND = {"vi": "shantell-sans@800", "cyrillic": "shantell-sans@800", "greek": "manrope@800"}
MONO = {k: "cousine" for k in SANS}
MONO_BOLD = {k: "cousine-bold" for k in SANS}
TIMES = {k: "tinos" for k in SANS}
TIMES_BOLD = {k: "tinos-bold" for k in SANS}
FACES = [
    ("manrope", "manrope", "200 800", SANS),
    ("playfair", "playfair-display", "400 900", SERIF),
    ("gochi-hand", "gochi-hand", "400", HAND),
    ("courier-prime", "courier-prime", "400", MONO),
    ("courier-prime", "courier-prime-bold", "700", MONO_BOLD),
    ("termes", "tex-gyre-termes", "400", TIMES),
    ("termes", "tex-gyre-termes-bold", "700", TIMES_BOLD),
    ("cormorant", "cormorant-garamond", "700", BOLD_SERIF),
    ("nunito-sans", "nunito-sans", "200 1000", SANS),
    ("berkshire-swash", "berkshire-swash", "400", BOLD_SERIF),
    ("grand-hotel", "grand-hotel", "400", BOLD_SERIF),
    ("anton", "anton", "400", HEAVY_SANS),
    ("caprasimo", "caprasimo", "400", BLACK_SERIF),
    ("dm-serif-display", "dm-serif-display", "400", BOLD_SERIF),
    ("dm-sans", "dm-sans", "100 1000", SANS),
    ("fraunces", "fraunces", "100 900", SERIF),
    ("figtree", "figtree", "300 900", SANS),
    ("creepster", "creepster", "400", HEAVY_HAND),
    ("lora", "lora", "400 700", SERIF),
    ("shantell-sans", "shantell-sans", "300 800", SANS),
    ("nunito", "nunito", "200 900", SANS),
    ("jost", "jost", "100 900", SANS),
    ("karla", "karla", "200 800", SANS),
]

# ---------------------------------------------------------------- sources

_fonts = {}


def fetch(name):
    url = SOURCES[name][0]
    if not url.startswith("http"):
        return url
    path = os.path.join(SRC, name + os.path.splitext(url)[1])
    if not os.path.exists(path):
        os.makedirs(SRC, exist_ok=True)
        urllib.request.urlretrieve(url, path)
    return path


def source(name):
    """A source font as TrueType, down to the axes the site uses. `name@700` is one weight of it."""
    if name in _fonts:
        return _fonts[name]
    base, _, weight = name.partition("@")
    path, pins = fetch(base), SOURCES[base][1]
    font = TTFont(path)
    pins = dict(pins, **({"wght": int(weight)} if weight else {}))
    if pins:
        font = instancer.instantiateVariableFont(font, pins)
    if "CFF " in font:
        to_truetype(font)
    _fonts[name] = font
    return font


def to_truetype(font):
    glyphs, order = {}, font.getGlyphOrder()
    outlines = font.getGlyphSet()
    for g in order:
        pen = TTGlyphPen(None)
        outlines[g].draw(Cu2QuPen(pen, 0.5, reverse_direction=True))
        glyphs[g] = pen.glyph()
    font["loca"] = newTable("loca")
    font["glyf"] = glyf = newTable("glyf")
    glyf.glyphOrder, glyf.glyphs = order, glyphs
    for g in order:
        glyphs[g].recalcBounds(glyf)
        font["hmtx"][g] = (font["hmtx"][g][0], getattr(glyphs[g], "xMin", 0))
    maxp = font["maxp"]
    maxp.tableVersion = 0x00010000
    for k in ("maxZones", "maxTwilightPoints", "maxStorage", "maxFunctionDefs", "maxInstructionDefs",
              "maxStackElements", "maxSizeOfInstructions", "maxComponentElements"):
        setattr(maxp, k, 0)
    maxp.maxZones = 1
    font["post"].formatType = 2.0
    font["post"].extraNames, font["post"].mapping, font["post"].glyphOrder = [], {}, order
    del font["CFF "]
    if "VORG" in font:
        del font["VORG"]
    font.sfntVersion = "\000\001\000\000"


# ---------------------------------------------------------------- outlines: [[(x, y, on-curve)]]


def outline(glyphs, name):
    pen = DecomposingRecordingPointPen(glyphs)
    glyphs[name].drawPoints(pen)
    out = []
    for op, args, _ in pen.value:
        if op == "beginPath":
            out.append([])
        elif op == "addPoint":
            out[-1].append((args[0][0], args[0][1], args[1] is not None))
    return [c for c in out if len(c) > 2]


def box(shape):
    xs = [p[0] for c in shape for p in c]
    ys = [p[1] for c in shape for p in c]
    return min(xs), min(ys), max(xs), max(ys)


def moved(shape, dx=0, dy=0, sx=1, sy=1):
    return [[(x * sx + dx, y * sy + dy, on) for x, y, on in c] for c in shape]


def area(shape):
    return sum(c[i - 1][0] * c[i][1] - c[i][0] * c[i - 1][1] for c in shape for i in range(len(c))) / 2


def stem(shape):
    """Average stroke thickness: twice the ink over its edge."""
    edge = sum(((c[i][0] - c[i - 1][0]) ** 2 + (c[i][1] - c[i - 1][1]) ** 2) ** 0.5 for c in shape for i in range(len(c)))
    return 2 * abs(area(shape)) / edge


def embolden(shape, by):
    """Push every edge out by `by`, keeping the points, so weights still interpolate."""
    side = 1 if area(shape) < 0 else -1
    out = []
    for c in shape:
        n, new = len(c), []
        for i, (x, y, on) in enumerate(c):
            def unit(step):
                j = i
                for _ in range(n):
                    k = (j + step) % n
                    dx, dy = (c[k][0] - x) * step, (c[k][1] - y) * step
                    d = (dx * dx + dy * dy) ** 0.5
                    if d > 0.01:
                        return dx / d, dy / d
                    j = k
                return 0, 0
            (ax, ay), (bx, by_) = unit(-1), unit(1)
            nx, ny = -(ay + by_), ax + bx
            dot = 1 + ax * bx + ay * by_
            k = by * side / max(dot, 0.5)
            new.append((x + nx * k, y + ny * k, on))
        out.append(new)
    return out


def drawn_to(shape, height, thickness, widen=1):
    """A full-size digit at a fraction's size, thickened to match the font's own small digits."""
    lo, hi = 0.0, height * 0.12

    def at(e):
        b = box(shape)
        s = height / (b[3] - b[1])
        fat = embolden(moved(shape, sx=s * widen, sy=s), e)
        f = box(fat)
        k = height / (f[3] - f[1])
        return moved(fat, dy=-f[1] * k, sy=k)

    for _ in range(18):
        mid = (lo + hi) / 2
        lo, hi = (mid, hi) if stem(at(mid)) < thickness else (lo, mid)
    return at(lo)


def pieces(font, glyphs, cp):
    """A fraction's outline as (numerator, slash, denominator)."""
    name = font.getBestCmap()[cp]
    shape, glyph = outline(glyphs, name), font["glyf"][name]
    slash = []
    if glyph.isComposite():
        at = 0
        for part in glyph.components:
            n = len(outline(glyphs, part.glyphName))
            if part.glyphName in ("fraction", "slash"):
                slash = shape[at:at + n]
            at += n
    if not slash:
        # Drawn as one outline: the slash is its longest stroke.
        def reach(c):
            b = box([c])
            return (b[2] - b[0]) ** 2 + (b[3] - b[1]) ** 2
        slash = [max(shape, key=reach)]
        # Caprasimo's is two equal halves, end to end.
        for i, c in enumerate(shape):
            for d in shape[:i]:
                p, q = box([c]), box([d])
                if abs(p[2] - p[0] - q[2] + q[0]) < 4 and abs(p[3] - p[1] - q[3] + q[1]) < 4:
                    slash = [c, d]
    s = box(slash)
    rest = [c for c in shape if c not in slash]

    def above(c):
        """Which side of the slash's own diagonal it sits on."""
        b = box([c])
        return ((b[1] + b[3]) / 2 - s[1]) * (s[2] - s[0]) > ((b[0] + b[2]) / 2 - s[0]) * (s[3] - s[1])
    top = [c for c in rest if above(c)]
    return top, slash, [c for c in rest if c not in top]


def edges(shape, y):
    """Where the outline crosses height y, left to right."""
    xs = []
    for c in shape:
        for i in range(len(c)):
            (x0, y0, _), (x1, y1, _) = c[i - 1], c[i]
            if (y0 <= y) != (y1 <= y):
                xs.append(x0 + (y - y0) * (x1 - x0) / (y1 - y0))
    return sorted(xs)


def between(left, right):
    """The narrowest horizontal space between two shapes, so round and slanted digits clear the slash alike."""
    a, b = box(left), box(right)
    low, high = max(a[1], b[1]), min(a[3], b[3])
    gaps = []
    for i in range(1, 40):
        y = low + (high - low) * i / 40
        l, r = edges(left, y), edges(right, y)
        if l and r:
            gaps.append(r[0] - l[-1])
    return min(gaps) if gaps else b[0] - a[2]


NAMES = dict(zip("12345678", "one two three four five six seven eight".split()))
SUPERIOR = {"1": 0xB9, "2": 0xB2, "3": 0xB3}


def small_digit(font, digit, denominator):
    """The font's own numerator or denominator glyph, if it was drawn with one."""
    order = font.getReverseGlyphMap()
    kinds = ("dnom", "numr", "sinf", "sups") if denominator else ("numr", "dnom", "sups", "sinf")
    for kind in kinds:
        if f"{NAMES[digit]}.{kind}" in order:
            return f"{NAMES[digit]}.{kind}"
    cmap = font.getBestCmap()
    for cp in (SUPERIOR.get(digit, 0x2070 + int(digit)), 0x2080 + int(digit)):
        if cp in cmap:
            return cmap[cp]
    return None


def fraction(font, glyphs, cp):
    cmap = font.getBestCmap()
    if cp in cmap:
        g = cmap[cp]
        return outline(glyphs, g), glyphs[g].width
    num, den = FRACTIONS[cp]
    half = outline(glyphs, cmap[0xBD])
    one, slash1, two = pieces(font, glyphs, 0xBD)
    three, slash3, four = pieces(font, glyphs, 0xBE)
    wide = {}

    def digit(d, denominator):
        own = {"1": one, "3": three}.get(d) if not denominator else {"2": two, "4": four}.get(d)
        if own:
            return own
        ref, like = (two, "2") if denominator else (three, "3")
        rb = box(ref)
        g, ref_g = small_digit(font, d, denominator), small_digit(font, like, denominator)
        if g and ref_g:
            shape, mark = outline(glyphs, g), box(outline(glyphs, ref_g))
            return moved(shape, dy=rb[1] - mark[1])
        if not wide:
            t, full = box(three), box(outline(glyphs, cmap[ord("3")]))
            wide["x"] = min(1.25, max(0.8, ((t[2] - t[0]) / (t[3] - t[1])) / ((full[2] - full[0]) / (full[3] - full[1]))))
        return moved(drawn_to(outline(glyphs, cmap[ord(d)]), rb[3] - rb[1], stem(three), wide["x"]), dy=rb[1])

    top, bottom = digit(num, False), digit(den, True)
    # Spaced as the font spaces its own ½ and ¾.
    mark, slash = (one, slash1) if num == "1" else (three, slash3)
    top = moved(top, dx=between(top, slash) - between(mark, slash))
    left = box(mark)[0] - box(top)[0]
    bottom = moved(bottom, dx=between(slash1, two) - between(slash, bottom))
    shape = moved(top + slash + bottom, dx=left)
    right = glyphs[cmap[0xBD]].width - box(half)[2]
    width = box(shape)[2] + right
    if font["post"].isFixedPitch or cmap[ord("i")] and glyphs[cmap[ord("i")]].width == glyphs[cmap[ord("m")]].width:
        cell = glyphs[cmap[0xBD]].width
        hb, b = box(half), box(shape)
        s = min(1, (hb[2] - hb[0]) * 1.06 / (b[2] - b[0]))
        shape = moved(shape, sx=s)
        b = box(shape)
        shape, width = moved(shape, dx=(cell - b[0] - b[2]) / 2), cell
    return shape, width


def to_glyph(shape):
    pen = TTGlyphPointPen(None)
    for c in shape:
        pen.beginPath()
        for i, (x, y, on) in enumerate(c):
            pen.addPoint((round(x), round(y)), "line" if on and not c[i - 1][2] is False else ("qcurve" if on else None))
        pen.endPath()
    return pen.glyph()


def coords(shape, width):
    return GlyphCoordinates([(p[0], p[1]) for c in shape for p in c] + [(0, 0), (width, 0), (0, 0), (0, 0)])


def new_font(font, name, drawn, variations=None):
    """A small font of `drawn` ({codepoint: (outline, width)}) with `font`'s size and line height."""
    fb = FontBuilder(font["head"].unitsPerEm, isTTF=True)
    glyphs = {".notdef": to_glyph([])}
    glyphs.update({f"uni{cp:04X}": to_glyph(s) for cp, (s, _) in drawn.items()})
    fb.setupGlyphOrder(list(glyphs))
    fb.setupCharacterMap({cp: f"uni{cp:04X}" for cp in drawn})
    fb.setupGlyf(glyphs)
    widths = {f"uni{cp:04X}": round(w) for cp, (_, w) in drawn.items()}
    fb.setupHorizontalMetrics({g: (widths.get(g, 500), getattr(fb.font["glyf"][g], "xMin", 0)) for g in glyphs})
    fb.setupHorizontalHeader(ascent=font["hhea"].ascent, descent=font["hhea"].descent, lineGap=font["hhea"].lineGap)
    fb.setupNameTable({"familyName": name, "styleName": "Regular"})
    o = font["OS/2"]
    fb.setupOS2(sTypoAscender=o.sTypoAscender, sTypoDescender=o.sTypoDescender, sTypoLineGap=o.sTypoLineGap,
                usWinAscent=o.usWinAscent, usWinDescent=o.usWinDescent, fsSelection=o.fsSelection, usWeightClass=o.usWeightClass)
    fb.setupPost()
    if variations:
        axis = next(a for a in font["fvar"].axes if a.axisTag == "wght")
        fb.setupFvar([("wght", axis.minValue, axis.defaultValue, axis.maxValue, "Weight")], [])
        # Safari ignores font-weight in a variable font with no STAT table.
        fb.setupStat([{"tag": "wght", "name": "Weight", "ordering": 0,
                       "values": [{"value": axis.defaultValue, "name": "Default", "flags": 2}]}])
        fb.setupGvar({f"uni{cp:04X}": v for cp, v in variations.items()})
        if "avar" in font and font["avar"].segments.get("wght"):
            fb.font["avar"] = avar = newTable("avar")
            avar.segments = {"wght": font["avar"].segments["wght"]}
    return fb.font


def drawn_font(font, name, codepoints, draw):
    """A small font of what `draw(font, glyphs, codepoint)` returns, at every weight the source has."""
    if "fvar" not in font:
        glyphs = font.getGlyphSet()
        return new_font(font, name, {cp: draw(font, glyphs, cp) for cp in codepoints})
    # SOFT is 100 wherever the site uses it (Fall), and too fine to see at this size.
    soft = {"SOFT": 1} if any(a.axisTag == "SOFT" for a in font["fvar"].axes) else {}
    peaks = {0.0}
    for tuples in font["gvar"].variations.values():
        peaks |= {round(t.axes["wght"][1], 5) for t in tuples if "wght" in t.axes}
    axis = next(a for a in font["fvar"].axes if a.axisTag == "wght")
    peaks = sorted(p for p in peaks if (p >= 0 or axis.minValue < axis.defaultValue) and (p <= 0 or axis.maxValue > axis.defaultValue))
    masters = [{"wght": p} for p in sorted(peaks, key=lambda p: (p != 0, p))]
    model = VariationModel([{k: v for k, v in m.items() if v} for m in masters])
    sets = [font.getGlyphSet(location=dict(m, **soft), normalized=True) for m in masters]
    drawn, variations = {}, {}
    for cp in codepoints:
        shapes = [draw(font, s, cp) for s in sets]
        assert len({tuple(len(c) for c in s) for s, _ in shapes}) == 1, (name, hex(cp))
        drawn[cp] = shapes[0]
        deltas = model.getDeltas([coords(*s) for s in shapes])
        variations[cp] = [TupleVariation(support, [(round(x), round(y)) for x, y in d])
                          for support, d in list(zip(model.supports, deltas))[1:]]
    return new_font(font, name, drawn, variations)


# ---------------------------------------------------------------- letters a font was never drawn with

MARKS = {"\u0301": "´", "\u030c": "ˇ", "\u0306": "˘", "\u0307": "˙", "\u0328": "˛", "\u030a": "˚", "\u030b": "˝",
         "\u0327": "¸", "\u0326": ",", "\u0304": "¯", "\u0308": "¨"}


def composed(font, glyphs, cp):
    """An accented letter put together from the font's own letter and its own accent."""
    cmap, ch = font.getBestCmap(), chr(cp)

    def shape(c):
        return outline(glyphs, cmap[ord(c)])

    if ch in "łŁđĐ":
        base = {"ł": "l", "Ł": "L", "đ": "d", "Đ": "D"}[ch]
        s, dash = shape(base), shape("-")
        b, d = box(s), box(dash)
        stroke = min((x for x in s), key=lambda c: box([c])[0]) if base in "lL" else s[0]
        width, height = glyphs[cmap[ord(base)]].width, b[3] - b[1]
        thick = (d[3] - d[1]) * 0.8
        if base in "lL":
            # The stem: a slice across the middle of the letter.
            xs = [x for x, y, _ in stroke if b[1] + height * 0.3 < y] or [x for x, _, _ in stroke]
            cx, half, cy = (min(xs) + max(xs)) / 2, (max(xs) - min(xs)) * 0.5 + height * 0.11, b[1] + height * 0.52
            rise = half * 0.55
        else:
            cx = b[2] - height * 0.12 if base == "d" else b[0] + height * 0.12
            half, rise = height * 0.24, 0
            cy = b[1] + height * (0.8 if base == "d" else 0.5)
        x0, x1 = max(cx - half, 0), min(cx + half, width) if base != "L" else cx + half
        bar = [(x0, cy - rise - thick / 2, True), (x0, cy - rise + thick / 2, True),
               (x1, cy + rise + thick / 2, True), (x1, cy + rise - thick / 2, True)]
        if area(s) > 0:
            bar.reverse()
        return s + [bar], width
    parts = unicodedata.normalize("NFD", ch)
    if len(parts) != 2 or parts[1] not in MARKS or ord(parts[0]) not in cmap:
        return None
    base, mark = parts
    # The cedilla letters that are drawn with a comma; g's sits on top, turned over.
    if ch in "ģķļņŗĢĶĻŅŖ":
        mark = "\u0326"
    accent = "’" if ch in "ďťľĽ" else MARKS[mark]
    if ord(accent) not in cmap:
        if accent != "˝" and accent != "˛":
            return None
        accent = "´" if accent == "˝" else "¸"
    letter = {"i": "ı", "j": "ȷ"}.get(base, base) if mark not in "\u0328\u0326" else base
    if ord(letter) not in cmap:
        return None
    s, a = shape(letter), shape(accent)
    width = glyphs[cmap[ord(letter)]].width
    b, m = box(s), box(a)
    upper = base.isupper()
    if accent == "’":
        size = 0.8
        a = moved(a, sx=size, sy=size)
        m = box(a)
        gap = width * 0.02
        width_new = max(width, b[2] + gap + (m[2] - m[0]) + gap) if ch != "Ľ" else width
        return s + moved(a, dx=b[2] + gap - m[0] if ch != "Ľ" else b[0] + (b[2] - b[0]) * 0.62 - m[0], dy=b[3] - m[3]), width_new
    if MARKS[mark] == "˛" and accent == "¸":
        a = [list(reversed(c)) for c in moved(a, sx=-1)]
        m = box(a)
    if ch == "ģ":
        a = [[(-x, -y, on) for x, y, on in c] for c in a]
        m = box(a)
    if mark in "\u0327\u0326\u0328" and ch != "ģ":
        if accent == ",":
            a = moved(a, sx=0.8, sy=0.8)
            m = box(a)
            dy = b[1] - (m[3] - m[1]) * 0.12 - m[3]
        else:
            dy = b[1] - box(shape("c"))[1]
        # An ogonek hangs from the right foot.
        centre = b[2] - (m[2] - m[0]) * 0.55 if mark == "\u0328" else (b[0] + b[2]) / 2
        return s + moved(a, dx=centre - (m[0] + m[2]) / 2, dy=dy), width
    # As far above the letter as é or É keeps its own accent.
    model = shape("É" if upper else "é")
    plain = box(shape("E" if upper else "e"))
    above = [c for c in model if (box([c])[1] + box([c])[3]) / 2 > plain[3]]
    gap = box(above)[1] - plain[3] if above else (plain[3] - plain[1]) * 0.08
    top = b[3]
    return s + moved(a, dx=(b[0] + b[2]) / 2 - (m[0] + m[2]) / 2, dy=top + gap - m[1]), width


# ---------------------------------------------------------------- files

written = {}


def save(font, folder, file, name):
    for rec in font["name"].names if "name" in font else []:
        if rec.nameID in (1, 3, 4, 6, 16):
            rec.string = name.replace(" ", "") if rec.nameID == 6 else name
    font.flavor = "woff2"
    path = os.path.join(OUT, folder, file)
    font["head"].modified = font["head"].created
    font.recalcTimestamp = False
    font.save(path)
    written[f"{folder}/{file}"] = os.path.getsize(path)
    return f"./{folder}/{file}"


def cut(name, chars, file):
    """`chars` of a source font, as a file of its own."""
    import copy
    import io
    buf = io.BytesIO()
    font = source(name)
    flavor, font.flavor = font.flavor, None
    font.save(buf)
    font.flavor = flavor
    buf.seek(0)
    font = TTFont(buf)
    opts = subset.Options(hinting=False, layout_features=["kern"], notdef_outline=True,
                          name_IDs=[0, 1, 2, 3, 4, 5, 6, 13, 14, 16], drop_tables=["DSIG", "MVAR", "meta", "FFTM"])
    s = subset.Subsetter(opts)
    s.populate(unicodes=chars)
    s.subset(font)
    folder = folder_of(name)
    return save(font, folder, file, "RP " + folder.replace("-", " ").title())


def folder_of(name):
    return name.partition("@")[0].removesuffix("-bold")


def suffix(name):
    base, _, weight = name.partition("@")
    weight = weight or str(SOURCES[base][1].get("wght", ""))
    return "-" + (weight or ("700" if base.endswith("-bold") else "wght" if "fvar" in source(name) else "400"))


def css_range(chars):
    runs, chars = [], sorted(chars)
    for c in chars:
        if runs and c == runs[-1][1] + 1:
            runs[-1][1] = c
        else:
            runs.append([c, c])
    return ",".join(f"U+{a:X}" + (f"-{b:X}" if b > a else "") for a, b in runs)


rules, files = [], {}


def shared(name, script, wanted):
    """A stand-in's file for a script, made once however many fonts lean on it."""
    key = (name, script)
    if key not in files:
        files[key] = cut(name, wanted & set(source(name).getBestCmap()), f"{folder_of(name)}-more-{script}{suffix(name)}.woff2")
    return files[key]


def build(face_of):
    """One font's files, as (css rules, {file: size})."""
    variable, name, weight, stand_ins = face_of
    font, folder = source(name), folder_of(name)
    cmap = set(font.getBestCmap())
    face = lambda url, chars: rules.append(
        f'@font-face{{font-family:"RP {variable}";font-style:normal;font-weight:{weight};font-display:swap;'
        f'src:url("{url}") format("woff2");unicode-range:{css_range(chars)}}}')

    made = [cp for cp in sorted(LATIN - cmap) if composed(font, font.getGlyphSet(), cp)]
    if made:
        face(save(drawn_font(font, "RP " + folder, made, composed), folder, f"{folder}-more-accents{suffix(name)}.woff2", "RP " + folder), made)
    own = LATIN | VIETNAMESE if VIETNAMESE <= cmap else LATIN
    own = own & cmap
    # Grand Hotel's own file already has its accents.
    if name != "grand-hotel" and own:
        face(cut(name, own, f"{folder}-more-latin{suffix(name)}.woff2"), own)
    for script, wanted in (("vi", VIETNAMESE), ("cyrillic", CYRILLIC), ("greek", GREEK)):
        if script == "vi" and VIETNAMESE <= cmap:
            continue
        who = name if wanted <= cmap else stand_ins[script]
        lacking = wanted - set(source(who).getBestCmap())
        assert not lacking, (name, script, who, [chr(c) for c in lacking])
        face(shared(who, script, wanted), wanted)
    missing = LATIN - cmap - set(made) - {0x1E9E}
    assert not missing, (name, "".join(map(chr, sorted(missing))))
    face(save(drawn_font(font, "RP " + folder, FRACTIONS, fraction), folder, f"{folder}-more-fractions{suffix(name)}.woff2", "RP " + folder), FRACTIONS)
    return rules, written


def main():
    for name in SOURCES:
        fetch(name)
    # A stand-in shared by two fonts is built by each, to the same bytes.
    rules, written = [], {}
    with ProcessPoolExecutor(max_tasks_per_child=1) as pool:
        for r, w in pool.map(build, FACES):
            rules += r
            written.update(w)
    variables = dict.fromkeys(v for v, *_ in FACES)
    with open(os.path.join(OUT, "more-letters.css"), "w") as out:
        out.write("/* Generated by scripts/fonts/build-more-letters.py. Don't edit. See README.md. */\n")
        out.write("\n".join(rules))
        out.write("\nhtml{" + ";".join(f'--font-{v}:"RP {v}",var(--font-{v}-base)' for v in variables) + "}\n")
    for f, size in sorted(written.items()):
        print(f"{size:7d} {f}")
    print(len(written), "files,", sum(written.values()), "bytes")


if __name__ == "__main__":
    main()
