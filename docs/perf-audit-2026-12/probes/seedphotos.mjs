// Uploads N per-recipe photos (+ 640px previews) to the Storage emulator,
// named the way lib/photoStorage now names them. node seedphotos.mjs 175
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(`${process.cwd()}/package.json`);
const sharp = require("sharp");
const N = Number(process.argv[2] ?? 175);
const SRC = `${process.cwd()}/public/audit-photos`;
const BUCKET = "demo-recipeprinter.appspot.com";
const previews = new Map();
let pBytes = 0, oBytes = 0;
async function put(path, buf) {
  const r = await fetch(`http://127.0.0.1:9299/v0/b/${BUCKET}/o?name=${encodeURIComponent(path)}`, {
    method: "POST", headers: { Authorization: "Bearer owner", "Content-Type": "image/jpeg" }, body: buf });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
}
for (let i = 0; i < N; i++) {
  const k = (i % 30) + 1;
  const orig = readFileSync(`${SRC}/p${k}.jpg`);
  if (!previews.has(k)) previews.set(k, await sharp(orig).resize(640, 640, { fit: "inside" }).jpeg({ quality: 82 }).toBuffer());
  const base = `recipeprinter/photos/users/audit/r${i + 1}`;
  await put(`${base}.p.jpg`, orig);
  await put(`${base}.p.preview.jpg`, previews.get(k));
  oBytes += orig.length; pBytes += previews.get(k).length;
}
console.log(JSON.stringify({ N, originalsMB: +(oBytes / 1048576).toFixed(1), previewsMB: +(pBytes / 1048576).toFixed(1), avgOrigKB: Math.round(oBytes / N / 1024), avgPreviewKB: Math.round(pBytes / N / 1024) }));
