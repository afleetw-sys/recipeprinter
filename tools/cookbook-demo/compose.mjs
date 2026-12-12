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
// public/videos/cookbook-designer.mp4 with its -end poster (the player rests
// on it before and after playing), then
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
const HOLD = 1.2; // the finished frame, before the video stops on it
const T = frames.at(-1)[1] - t0 + HOLD; // in recording time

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
      // Customize: the spread and the panel together, the theme, then
      // Customize and its colours.
      [time("open-spread") + .4, 1, .5, .5],
      [time("theme"), 1.1, .62, .5],
      [time("customize-open") + .2, 1.1, .62, .5],
      // In on the recipe page and the colours together while they change.
      [time("customize-open") + .9, 1.4, .7, .38],
      [time("accent") + 1, 1.4, .7, .38],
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
const ease = (x) => (x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
function camera(t) {
  for (let i = 0; i < keys.length - 1; i++) {
    const [a, ...ka] = keys[i], [b, ...kb] = keys[i + 1];
    if (t <= b) {
      const k = b > a ? ease(Math.min(1, Math.max(0, (t - a) / (b - a)))) : 1;
      return ka.map((v, j) => v + (kb[j] - v) * k);
    }
  }
  return keys.at(-1).slice(1);
}

// The stage: output size over its pixel ratio.
const S = { w: 1200, h: 750, dpr: 1.2 };
const winW = S.w, winH = S.h;
const html = `<!doctype html><html><head><style>
html,body{margin:0;width:${S.w}px;height:${S.h}px;overflow:hidden;background:#e2e9f5}
#win{position:absolute;inset:0;overflow:hidden;background:#fff}
#f,#g{position:absolute;left:0;top:0;width:${winW}px;height:${winH}px;transform-origin:0 0}
#g{opacity:0}
</style></head><body><div id="win"><img id="f"><img id="g"></div></body></html>`;
// Leaving Organize, the rail slides from full width back to its column in a
// quarter second; the screencast catches two or three frames of it, which
// read as a glitch. A quick crossfade across it instead: any longer and the
// two screens sit on top of each other.
// Opening a spread from the rail moves the desk to it in one frame; the same
// short crossfade reads as turning to the page.
const fades = [
  [time("back") + .1, time("back") + .45],
  [time("open-spread") + .05, time("open-spread") + .5],
];
const out = join(D, "out");
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(join(D, "compose.html"), html);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: S.w, height: S.h }, deviceScaleFactor: S.dpr });
await page.goto(`file://${join(D, "compose.html")}`);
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
  await page.evaluate(async ([src, over, k, tx, ty, s]) => {
    const set = async (el, u) => { if (el.dataset.src !== u) { el.src = u; el.dataset.src = u; await el.decode().catch(() => {}); } };
    const f = document.getElementById("f"), g = document.getElementById("g");
    await set(f, src);
    if (over) { await set(g, over); g.style.opacity = k; } else g.style.opacity = 0;
    for (const el of [f, g]) el.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
  }, [`file://${src}`, over && `file://${over}`, k, tx, ty, s]);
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
ff("-i", join(out, `${String(n).padStart(5, "0")}.jpg`), "-q:v", "6", join(V, "cookbook-designer-end.jpg"));
// The titles' timing, for lib/cookbookDemo.ts: each beat from its first
// action, the first from the start.
const beats = steps.filter((s) => s.name.startsWith("beat:"))
  .map((s, i) => [s.name.slice(5), i === 0 ? 0 : Math.round(outputTime(s.at - t0) * 10) / 10]);
console.log("frames", n + 1, "seconds", (n / FPS).toFixed(1));
console.log("beats:", JSON.stringify(beats));
