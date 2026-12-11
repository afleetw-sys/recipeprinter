// Turns record.mjs's raw screencast into the homepage demo: the real
// designer in a rounded window on a soft canvas, the camera easing in on
// each action and back out, then the finished frame held. Not a raw screen
// recording, and not a redrawn mockup: what's on screen is the app as it
// drew itself (Amelia, 2026-12-11).
//
//   node tools/cookbook-demo/compose.mjs desktop|phone
//
// Writes frames to $TMPDIR/cookbook-demo/out-<cut>/ and encodes them into
// public/videos/cookbook-designer-<cut>.mp4 with its -start and -end posters.
import { chromium } from "playwright";
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const cut = process.argv[2] ?? "desktop";
const phone = cut === "phone";
const APP = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const D = join(tmpdir(), "cookbook-demo");
const { W, H, frames, steps } = JSON.parse(fs.readFileSync(join(D, `steps-${cut}.json`), "utf8"));
const t0 = frames[0][1];
const at = (name) => steps.find((s) => s.name === name);
const time = (name) => at(name).at - t0;
const FPS = 30;
const HOLD = 1.6; // the finished frame, before the video stops on it
const T = frames.at(-1)[1] - t0 + HOLD;

// Camera: where the window looks, as [time, scale, focus x, focus y] in the
// recording's 0–1 space. Between keys it eases; scale 1 is the whole app.
const keys = phone
  // The phone layout has no spare width: any zoom cuts words at both edges.
  ? [[0, 1, .5, .5], [T, 1, .5, .5]]
  : [
      [0, 1, .5, .5],
      [time("theme") - .9, 1, .5, .5],
      [time("theme") - .1, 1.3, .62, .5],
      [time("recipe") - .9, 1.3, .62, .5],
      [time("recipe") - .1, 1, .5, .5],
      [time("customize") - .8, 1, .5, .5],
      [time("customize"), 1.3, .66, .42],
      [time("organize") - .9, 1.3, .66, .42],
      [time("organize") - .1, 1, .5, .5],
      [time("add-chapter") - .7, 1, .5, .5],
      [time("add-chapter"), 1.25, .42, .45],
      [time("drop") + .6, 1.25, .42, .62],
      [time("back") - .2, 1, .5, .5],
      [T, 1, .5, .5],
    ];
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
const S = phone ? { w: 390, h: 680, dpr: 600 / 390, pad: 14, r: 22 } : { w: 1200, h: 750, dpr: 1.2, pad: 30, r: 16 };
const winW = S.w - S.pad * 2, winH = winW * (H / W);
const html = `<!doctype html><html><head><style>
html,body{margin:0;width:${S.w}px;height:${S.h}px;overflow:hidden;background:#e2e9f5}
#win{position:absolute;left:${S.pad}px;top:${(S.h - winH) / 2}px;width:${winW}px;height:${winH}px;border-radius:${S.r}px;overflow:hidden;background:#fff;
  box-shadow:0 0 0 1px rgba(34,48,58,.08),0 24px 60px rgba(34,48,58,.14),0 4px 12px rgba(34,48,58,.06)}
#f{position:absolute;left:0;top:0;width:${winW}px;height:${winH}px;transform-origin:0 0}
</style></head><body><div id="win"><img id="f"></div></body></html>`;
const out = join(D, `out-${cut}`);
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(join(D, `compose-${cut}.html`), html);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: S.w, height: S.h }, deviceScaleFactor: S.dpr });
await page.goto(`file://${join(D, `compose-${cut}.html`)}`);
let fi = 0;
const n = Math.round(T * FPS);
for (let i = 0; i <= n; i++) {
  const t = i / FPS;
  while (fi + 1 < frames.length && frames[fi + 1][1] - t0 <= t) fi++;
  const [s, fx, fy] = camera(t);
  // Keep the zoomed view inside the app: no edge of the window shows past it.
  const tx = Math.min(0, Math.max(winW - winW * s, winW / 2 - fx * winW * s));
  const ty = Math.min(0, Math.max(winH - winH * s, winH / 2 - fy * winH * s));
  await page.evaluate(async ([src, tx, ty, s]) => {
    const f = document.getElementById("f");
    if (f.dataset.src !== src) { f.src = src; f.dataset.src = src; await f.decode().catch(() => {}); }
    f.style.transform = `translate(${tx}px,${ty}px) scale(${s})`;
  }, [`file://${frames[fi][0]}`, tx, ty, s]);
  await page.screenshot({ path: join(out, `${String(i).padStart(5, "0")}.jpg`), type: "jpeg", quality: 92 });
}
await browser.close();

const V = join(APP, "public/videos");
const enc = ["-c:v", "libx264", "-preset", "slow", "-crf", "27", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an"];
const ff = (...a) => execFileSync("ffmpeg", ["-loglevel", "error", "-y", ...a]);
ff("-framerate", String(FPS), "-i", join(out, "%05d.jpg"), "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", ...enc, join(V, `cookbook-designer-${cut}.mp4`));
ff("-i", join(out, "00000.jpg"), "-q:v", "6", join(V, `cookbook-designer-${cut}-start.jpg`));
ff("-i", join(out, `${String(n).padStart(5, "0")}.jpg`), "-q:v", "6", join(V, `cookbook-designer-${cut}-end.jpg`));
console.log(cut, "frames", n + 1, "seconds", T.toFixed(1));
