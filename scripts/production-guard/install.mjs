#!/usr/bin/env node
/**
 * Installs the production guard for every Claude session on this Mac:
 * copies guard.mjs to ~/.claude/hooks/production-guard.mjs and registers it as
 * a PreToolUse hook in ~/.claude/settings.json, keeping every other setting.
 * Run again after changing guard.mjs. `--check` only reports whether the
 * installed copy matches this one (the drift check uses it).
 */
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const source = join(dirname(fileURLToPath(import.meta.url)), "guard.mjs");
const target = join(homedir(), ".claude", "hooks", "production-guard.mjs");
const settingsPath = join(homedir(), ".claude", "settings.json");
const MATCHER = [
  "Bash",
  "mcp__claude-in-chrome__navigate",
  "mcp__claude-in-chrome__tabs_create_mcp",
  "mcp__Claude_Browser__navigate",
  "mcp__Claude_Browser__preview_start",
  "mcp__Claude_Browser__tabs_create",
].join("|");
const COMMAND = `"${process.execPath}" "${target}"`;

const settings = existsSync(settingsPath) ? JSON.parse(readFileSync(settingsPath, "utf8")) : {};
const registered = (settings.hooks?.PreToolUse ?? []).some((entry) =>
  (entry.hooks ?? []).some((hook) => String(hook.command ?? "").includes("production-guard.mjs")),
);
const current = existsSync(target) && readFileSync(target, "utf8") === readFileSync(source, "utf8");

if (process.argv.includes("--check")) {
  console.log(registered && current ? "production guard: installed and current" : `production guard: ${registered ? "out of date" : "not installed"}`);
  process.exit(registered && current ? 0 : 1);
}

mkdirSync(dirname(target), { recursive: true });
copyFileSync(source, target);
if (!registered) {
  settings.hooks ??= {};
  settings.hooks.PreToolUse ??= [];
  settings.hooks.PreToolUse.push({
    matcher: MATCHER,
    hooks: [{ type: "command", command: COMMAND, timeout: 10, statusMessage: "Production guard" }],
  });
  writeFileSync(settingsPath, `${JSON.stringify(settings, null, 2)}\n`);
}
console.log(`production guard: ${target} ${registered ? "updated" : "installed and registered in ~/.claude/settings.json"}`);
