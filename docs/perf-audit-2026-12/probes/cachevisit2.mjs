import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire("/Users/ameliawinger/Documents/recipeprinter-parent/rp-perf/package.json");
const { chromium } = require("@playwright/test");
const urls = Object.fromEntries(readFileSync("cacheurls.txt", "utf8").trim().split("\n").map((l) => l.split(" ")));
for (const [name, url] of Object.entries(urls)) {
  const b = await chromium.launch(); const ctx = await b.newContext();
  const out = [];
  for (const visit of ["first visit", "reload", "new tab"]) {
    const p = visit === "reload" ? ctx.pages()[0] : await ctx.newPage();
    const cdp = await ctx.newCDPSession(p); await cdp.send("Network.enable");
    const seen = {};
    cdp.on("Network.responseReceived", (e) => { if (e.response.url.includes("audit-cache-check")) seen[e.requestId] = { status: e.response.status, disk: e.response.fromDiskCache, mem: !!e.response.fromMemoryCache }; });
    cdp.on("Network.requestServedFromCache", (e) => { (seen[e.requestId] ??= {}).cache = true; });
    cdp.on("Network.loadingFinished", (e) => { if (seen[e.requestId]) seen[e.requestId].bytes = e.encodedDataLength; });
    if (visit === "reload") await p.goto(`http://127.0.0.1:8765/${name}.html?again`); else await p.goto(`http://127.0.0.1:8765/${name}.html`);
    await p.waitForTimeout(2500);
    const r = Object.values(seen)[0];
    out.push(`${visit}: ${r ? `${r.status}${r.disk ? " disk-cache" : ""}${r.mem || r.cache ? " memory-cache" : ""} ${r.bytes ?? 0} B over the wire` : "no request (memory cache)"}`);
  }
  console.log(name.padEnd(9), "|", out.join(" | "));
  await b.close();
}
