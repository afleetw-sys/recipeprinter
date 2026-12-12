#!/usr/bin/env node
/**
 * Compares two baseline runs (tools/responsive/out/<label>/) and prints every
 * size that moved by more than a pixel, per device and state.
 *
 *   node tools/responsive/compare.mjs before after [--json]
 *
 * Controls and headings are matched by their label, so a change in order
 * doesn't read as a change in size. Exit code 0 either way: this reports.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [, , a = "before", b = "after", flag] = process.argv;
const root = join(import.meta.dirname, "out");
const left = join(root, a);
const right = join(root, b);
if (!existsSync(left) || !existsSync(right)) {
  console.error(`missing run: ${existsSync(left) ? right : left}`);
  process.exit(1);
}

const read = (file) => (existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null);
const key = (item) => `${item.tag ?? ""}${item.label ?? item.text ?? ""}|${item.cls ?? ""}`;
const moved = (x, y, fields) => fields.filter((f) => Math.abs((x[f] ?? 0) - (y[f] ?? 0)) > 1);

const report = [];
for (const device of readdirSync(left).filter((d) => !d.startsWith("."))) {
  for (const file of readdirSync(join(left, device)).filter((f) => f.endsWith(".json"))) {
    const state = file.replace(/\.json$/, "");
    const x = read(join(left, device, file));
    const y = read(join(right, device, file));
    const changes = [];
    if (!y) changes.push("missing in second run");
    else if (x.error || y.error) {
      if (Boolean(x.error) !== Boolean(y.error)) changes.push(`error: ${x.error ?? "-"} -> ${y.error ?? "-"}`);
    } else {
      if (Math.abs(x.docH - y.docH) > 1) changes.push(`page height ${x.docH} -> ${y.docH}`);
      if (x.deckMobile !== y.deckMobile) changes.push(`layout ${x.deckMobile ? "phone" : "desktop"} -> ${y.deckMobile ? "phone" : "desktop"}`);
      if (x.panel && y.panel) {
        const m = moved(x.panel, y.panel, ["w", "h", "x", "y", "scrollH"]);
        if (m.length || x.panel.pad !== y.panel.pad)
          changes.push(`dialog ${x.panel.w}x${x.panel.h} pad ${x.panel.pad} -> ${y.panel.w}x${y.panel.h} pad ${y.panel.pad}`);
      }
      for (const [kind, fields] of [["headings", ["fs", "w", "h", "x", "y"]], ["controls", ["fs", "w", "h", "x", "y"]]]) {
        const before = new Map(x[kind].map((i) => [key(i), i]));
        for (const after of y[kind]) {
          const prior = before.get(key(after));
          if (!prior) continue;
          const m = moved(prior, after, fields);
          if (m.length)
            changes.push(
              `${kind === "headings" ? after.tag : "control"} "${after.label ?? after.text}": ` +
                m.map((f) => `${f} ${prior[f]} -> ${after[f]}`).join(", "),
            );
        }
      }
    }
    if (changes.length) report.push({ device, state, changes });
  }
}

if (flag === "--json") console.log(JSON.stringify(report, null, 1));
else if (!report.length) console.log(`No size moved by more than 1px between ${a} and ${b}.`);
else
  for (const { device, state, changes } of report) {
    console.log(`\n${device} / ${state}`);
    for (const c of changes.slice(0, 30)) console.log(`  ${c}`);
    if (changes.length > 30) console.log(`  …and ${changes.length - 30} more`);
  }
