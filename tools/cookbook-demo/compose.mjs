// Turns record.mjs's raw screencast into the homepage demo: the real
// designer edge to edge (the page frames it, on its own blue panel), the
// camera easing in on each action and back out, then the finished spread
// held. Not a raw screen
// recording, and not a redrawn mockup: what's on screen is the app as it
// drew itself (Amelia, 2026-12-11).
//
//   node tools/cookbook-demo/compose.mjs
//
// Writes frames to $TMPDIR/cookbook-demo/out/ and encodes them into
// public/videos/cookbook-designer.mp4 with its -start and -end posters, then
// prints the beat times for lib/cookbookDemo.ts.
import { chromium } from "playwright";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const APP = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const D = join(tmpdir(), "cookbook-demo");
const { W, H, frames, steps } = JSON.parse(fs.readFileSync(join(D, "steps.json"), "utf8"));
const t0 = frames[0][1];
const at = (name) => steps.find((s) => s.name === name);
const time = (name) => at(name).at - t0;
const FPS = 30;
// The ending (Amelia, 2026-12-11): the cover, then the printed book in the
// homepage photo faded in over it, lined up page on page, which then moves
// to the left half so the page's start button can sit on the right.
const PHOTO_AT = time("spread") + .9;    // the crossfade into the photo
const SLIDE_AT = PHOTO_AT + .7;          // then over to the left half
const SLIDE_END = SLIDE_AT + .8;
const T = SLIDE_END + .8;                // held, before the video stops on it
// The book in public/images/cookbook.jpeg (1600×2400): its crop with the
// spiral, and where the printed cover sits inside that crop.
const BOOK = { x: 150, y: 663, w: 1112, h: 1372 };
const BOOK_COVER = { x: 35, y: 0, w: 1135, h: 1357 }; // measured on the photo
// The homepage panel's blue (globals.css .rp-cookbook-demo-figure), so the
// last frame sits on the page with no edge.
const PANEL = "rgb(232,236,244)";

// Pace: real speed throughout (Amelia, 2026-12-11: sped up, it read as too
// fast). The video is kept short by doing less, not by doing it quicker.
const timeline = [];
for (let r = 0; r <= T; r += 1 / FPS) timeline.push(r);
const outputTime = (rec) => timeline.findIndex((r) => r >= rec) / FPS;

// Camera: where the window looks, as [time, scale, focus x, focus y] in the
// recording's 0–1 space. Between keys it eases; scale 1 is the whole app.
const keys = [
      [0, 1, .5, .5],
      // Import: in on the link box, then across to the page it became.
      [time("add-recipes") + .1, 1, .5, .5],
      [time("add-recipes") + .6, 1.15, .5, .44],
      [time("add") + .3, 1.15, .5, .44],
      [time("add") + 1.1, 1.18, .48, .55],
      [time("organize") - .5, 1.18, .48, .55],
      // Chapters: the whole list, then in on the drag.
      [time("organize") + .2, 1, .5, .5],
      [time("drag") - .3, 1, .5, .5],
      [time("drag") + .3, 1.15, .45, .58],
      [time("drop") + .5, 1.15, .45, .6],
      [time("back") - .1, 1, .5, .5],
      // Customize, on the cover: the cover and the panel together, then in
      // on the cover and its colours while they change.
      [time("theme") - .3, 1, .5, .5],
      [time("customize-open") + .2, 1.1, .6, .45],
      [time("customize-open") + .7, 1.3, .6, .42],
      [time("accent") + .8, 1.3, .6, .42],
      // Ready: in on the finished spread, its editing marks gone, and held.
      [time("spread") + .05, 1, .5, .5],
      [time("spread") + 1.1, ...spreadView()],
      [T, ...spreadView()],
    ];
// The camera that fills the window with the finished spread, a margin round it.
function spreadView() {
  const b = at("spread").box;
  const scale = Math.min(1.9, 0.96 / b.w, 0.96 / b.h);
  return [scale, b.x + b.w / 2, b.y + b.h / 2];
}
// Focus: the part of the app each moment is about stays sharp; the rest is
// blurred and washed light, so a busy designer reads as one thing at a time
// (Amelia, 2026-12-11: "less overwhelming"). Rects as [time, x, y, w, h] in
// the recording's 0–1 space, easing between keys like the camera. The whole
// frame is no focus at all.
// A focus may be an L: its right-hand part from nx across only nh deep, so
// the page and the colour row above Layout and Fonts can be sharp together.
const r = (x, y, w, h, nx = x + w, nh = h) => [x, y, w, h, nx, nh];
const ALL = r(-.05, -.05, 1.1, 1.1);
const pad = (b, p = .015) => r(b.x - p, b.y - p, b.w + 2 * p, b.h + 2 * p);
const DIALOG = r(.275, .195, .45, .61); // Add recipes, from the recording
const DESK = r(.195, .265, .515, .545); // the new recipe's spread
const RAIL = r(.003, .09, .19, .91);
// The themes and the cover together, so the cover is seen to change.
const THEMES_TOP = Math.min(at("spread").box.y, at("theme").box.y - .25) - .015;
const THEMES = r(at("spread").box.x - .015, THEMES_TOP, 1.02 - at("spread").box.x, 1.05 - THEMES_TOP);
const LIST = r(.005, .2, .99, .79);
const DRAG = r(.005, .47, .99, .51);
const CB = at("spread").box; // the cover, as the video ends on it
const COVER = pad(CB);
// The cover, and the colour row beside it.
const COLOUR = r(CB.x - .015, CB.y - .015, 1 - CB.x + .01, CB.h + .03, CB.x + CB.w + .015, .41 - CB.y);
const focusKeys = [
  [0, ...ALL],
  [time("add-recipes") - .6, ...ALL],
  [time("add-recipes") - .1, ...pad(at("add-recipes").box)],
  [time("add-recipes") + .3, ...pad(at("add-recipes").box)],
  [time("add-recipes") + .7, ...DIALOG],
  [time("add") + .2, ...DIALOG],
  [time("add") + 1.1, ...DESK],
  [time("organize") - .6, ...DESK],
  // Chapters: the list, then the recipe and the chapter it goes to.
  [time("organize") + .3, ...LIST],
  [time("drag") - .3, ...LIST],
  [time("drag") + .2, ...DRAG],
  [time("back") - .1, ...DRAG],
  // Customize: the cover in the rail, the cover, the themes, then the
  // cover and its colours together.
  [time("back") + .3, ...RAIL],
  [time("open-cover") + .1, ...RAIL],
  [time("open-cover") + .5, ...COVER],
  [time("theme") - .9, ...COVER],
  [time("theme") - .4, ...THEMES],
  [time("customize-open") + .1, ...THEMES],
  [time("customize-open") + .6, ...COLOUR],
  [time("accent") + .8, ...COLOUR],
  [time("spread") + .05, ...pad(at("spread").box, .01)],
  [T, ...pad(at("spread").box, .01)],
];
const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function along(keys, t) {
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, ...ka] = keys[i], [b, ...kb] = keys[i + 1];
    if (t <= b) {
      const k = b > a ? ease(Math.min(1, Math.max(0, (t - a) / (b - a)))) : 1;
      return ka.map((v, j) => v + (kb[j] - v) * k);
    }
  }
  return keys.at(-1).slice(1);
}
const camera = (t) => along(keys, t);

// The stage: output size over its pixel ratio.
const S = { w: 1200, h: 750, dpr: 1.2 };
const winW = S.w, winH = S.h;
const html = `<!doctype html><html><head><style>
html,body{margin:0;width:${S.w}px;height:${S.h}px;overflow:hidden;background:#e2e9f5}
#win{position:absolute;inset:0;overflow:hidden;background:#fff}
.layer{position:absolute;inset:0}
#back{filter:blur(5px) saturate(.7)}
#back::after{content:"";position:absolute;inset:0;background:rgba(255,255,255,.45)}
#sharp{clip-path:inset(0)}
#back img,#sharp img{position:absolute;left:0;top:0;width:${winW}px;height:${winH}px;transform-origin:0 0}
.g{opacity:0}
#book{position:absolute;left:0;top:0}
</style></head><body><div id="win"><div class="layer" id="pbg" style="background:${PANEL};opacity:0;z-index:2"></div><img id="book" style="z-index:3;opacity:0;transform:none;border-radius:4px;box-shadow:0 10px 28px rgba(20,30,50,.22)"><div class="layer" id="back"><img class="f"><img class="g"></div><div class="layer" id="sharp"><img class="f"><img class="g"></div></div></body></html>`;
// Leaving Organize, the rail slides from full width back to its column in a
// quarter second; the screencast catches two or three frames of it, which
// read as a glitch. A quick crossfade across it instead: any longer and the
// two screens sit on top of each other.
// Opening a spread from the rail moves the desk to it in one frame; the same
// short crossfade reads as turning to the page.
const fades = [
  [time("back") + .1, time("back") + .45],
  [time("open-cover") + .05, time("open-cover") + .45],
];
const out = join(D, "out");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(join(D, "compose.html"), html);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: S.w, height: S.h }, deviceScaleFactor: S.dpr });
await page.goto(`file://${join(D, "compose.html")}`);
// The printed book, cropped from the homepage photo.
execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", join(APP, "public/images/cookbook.jpeg"), "-vf", `crop=${BOOK.w}:${BOOK.h}:${BOOK.x}:${BOOK.y}`, "-q:v", "3", join(D, "book.jpg")]);
await page.evaluate((u) => { window.BOOK_SRC = u; }, `file://${join(D, "book.jpg")}`);
let fi = 0;
const n = timeline.length - 1;
for (let i = 0; i <= n; i++) {
  const t = timeline[i];
  while (fi + 1 < frames.length && frames[fi + 1][1] - t0 <= t) fi++;
  const [s, fx, fy] = camera(t);
  // Keep the zoomed view inside the app: no edge of the window shows past it.
  const tx = Math.min(0, Math.max(winW - winW * s, winW / 2 - fx * winW * s));
  const ty = Math.min(0, Math.max(winH - winH * s, winH / 2 - fy * winH * s));
  const frameAt = (sec) => { let k = 0; while (k + 1 < frames.length && frames[k + 1][1] - t0 <= sec) k++; return frames[k][0]; };
  let src = frames[fi][0], over = null, k = 0;
  const fade = fades.find(([a, b]) => t >= a && t <= b);
  if (fade) {
    src = frameAt(fade[0]); over = frameAt(fade[1]);
    k = ease((t - fade[0]) / (fade[1] - fade[0]));
  }
  // The focus, through the camera, in window pixels.
  const [rx, ry, rw, rh, nx, nh] = along(focusKeys, t);
  const px = (v) => (tx + v * winW * s).toFixed(1), py = (v) => (ty + v * winH * s).toFixed(1);
  const focus = `polygon(${px(rx)}px ${py(ry)}px, ${px(rx + rw)}px ${py(ry)}px, ${px(rx + rw)}px ${py(ry + nh)}px, ${px(nx)}px ${py(ry + nh)}px, ${px(nx)}px ${py(ry + rh)}px, ${px(rx)}px ${py(ry + rh)}px)`;
  // The photo: on the cover at first, then to the left half.
  let book = null;
  if (t >= PHOTO_AT) {
    const [cs, cx, cy] = spreadView();
    const ctx = Math.min(0, Math.max(winW - winW * cs, winW / 2 - cx * winW * cs));
    const cty = Math.min(0, Math.max(winH - winH * cs, winH / 2 - cy * winH * cs));
    const b = at("spread").box;
    const k0 = (b.h * winH * cs) / BOOK_COVER.h;
    // Centre on centre, height on height: the photo's page is a touch wider
    // than the page on screen, seen from a little above.
    const g0 = [
      ctx + (b.x + b.w / 2) * winW * cs - (BOOK_COVER.x + BOOK_COVER.w / 2) * k0,
      cty + b.y * winH * cs - BOOK_COVER.y * k0,
      k0,
    ];
    const k1 = (winH * .84) / BOOK.h;
    const g1 = [winW * .29 - (BOOK.w * k1) / 2, (winH - BOOK.h * k1) / 2, k1];
    const m = ease(Math.min(1, Math.max(0, (t - SLIDE_AT) / (SLIDE_END - SLIDE_AT))));
    const [bx, by, bk] = g0.map((v, j) => v + (g1[j] - v) * m);
    book = { x: bx, y: by, w: BOOK.w * bk, h: BOOK.h * bk, o: ease(Math.min(1, (t - PHOTO_AT) / .7)), bg: m };
  }
  await page.evaluate(async ([src, over, k, tx, ty, s, focus, book]) => {
    const set = async (el, u) => { if (el.dataset.src !== u) { el.src = u; el.dataset.src = u; await el.decode().catch(() => {}); } };
    for (const f of document.querySelectorAll(".f")) await set(f, src);
    for (const g of document.querySelectorAll(".g")) {
      if (over) { await set(g, over); g.style.opacity = k; } else g.style.opacity = 0;
    }
    const bookEl = document.getElementById("book"), bg = document.getElementById("pbg");
    if (book) {
      if (!bookEl.dataset.src) { bookEl.src = bookEl.dataset.src = BOOK_SRC; await bookEl.decode().catch(() => {}); }
      Object.assign(bookEl.style, { left: book.x + "px", top: book.y + "px", width: book.w + "px", height: book.h + "px", opacity: book.o });
      bg.style.opacity = book.bg;
    } else { bookEl.style.opacity = 0; bg.style.opacity = 0; }
    for (const el of document.querySelectorAll("#back img, #sharp img")) el.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
    document.getElementById("sharp").style.clipPath = focus;
  }, [`file://${src}`, over && `file://${over}`, k, tx, ty, s, focus, book]);
  await page.screenshot({ path: join(out, `${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality: 92 });
}
await browser.close();

const V = join(APP, "public/videos");
// The frames are full-range JPEGs: converted to TV range and tagged BT.709,
// or browsers stretch them and every colour comes out washed light.
const enc = ["-c:v", "libx264", "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p",
  "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709", "-movflags", "+faststart", "-an"];
const ff = (...a) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...a]);
ff("-framerate", String(FPS), "-i", join(out, "%05d.jpg"), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2:in_range=pc:out_range=tv:out_color_matrix=bt709", ...enc, join(V, "cookbook-designer.mp4"));
ff("-i", join(out, "00000.jpg"), "-q:v", "6", join(V, "cookbook-designer-start.jpg"));
ff("-i", join(out, `${String(n).padStart(5, "0")}.jpg`), "-q:v", "6", join(V, "cookbook-designer-end.jpg"));
// The titles' timing, for lib/cookbookDemo.ts: each beat from its first
// action, the first from the start.
const beats = steps.filter((s) => s.name.startsWith("beat:"))
  .map((s, i) => [s.name.slice(5), i === 0 ? 0 : Math.round(outputTime(s.name === "beat:ready" ? SLIDE_END - .3 : s.at - t0) * 10) / 10]);
console.log("frames", n + 1, "seconds", (n / FPS).toFixed(1));
console.log("beats:", JSON.stringify(beats));
