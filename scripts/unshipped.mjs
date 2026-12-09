#!/usr/bin/env node
/**
 * What in a checkout is NOT in production: `npm run unshipped`.
 *
 *   npm run unshipped              this checkout (the main one, usually)
 *   npm run unshipped -- --all     every worktree, the main checkout first
 *
 * Production is whatever `origin/claude/wizardly-brahmagupta-w9htl1` holds
 * (Vercel deploys it). Ships are cherry-picked and squashed PRs, so `git
 * cherry` alone calls most shipped work "missing": on 2026-12-08 it listed 170
 * commits of which three pieces of work were really unshipped, and two
 * customer fixes sat unnoticed among the false alarms for a day.
 *
 * A commit counts as LIVE when any of these holds:
 *   1. `git cherry` matches its patch, or its exact subject is in prod's log.
 *   2. Its diff reverse-applies to prod's tree.
 *   3. Each line it added that the checkout still has (lines a later local
 *      commit replaced don't count) is in prod's file now, or was once
 *      (prod has moved on since). Comment lines are skipped: they get
 *      reworded as work is revised. For an image or other binary file, the
 *      checkout's copy is prod's, or once was.
 * Everything else is printed, grouped by day, with how much of it prod holds.
 * Uncommitted edits are listed after.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const PROD = "origin/claude/wizardly-brahmagupta-w9htl1";
const MIN_LINE = 20; // shorter lines ("}", "return null;") prove nothing

function git(cwd, args, opts = {}) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 1 << 28, stdio: ["pipe", "pipe", "pipe"], ...opts });
  } catch (error) {
    if (opts.allowFail) return null;
    throw error;
  }
}

const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
git(root, ["fetch", "-q", "origin"], { allowFail: true });
const prodSubjects = new Set(git(root, ["log", PROD, "--format=%s"]).split("\n"));

// Prod's tree in a private index, so patches can be test-applied to it
// without touching any checkout.
const scratch = mkdtempSync(join(tmpdir(), "unshipped-"));
const prodIndex = join(scratch, "prod.index");
git(root, ["read-tree", PROD], { env: { ...process.env, GIT_INDEX_FILE: prodIndex } });

const fileCache = new Map();
function show(cwd, rev, path) {
  const key = `${rev}:${path}`;
  if (!fileCache.has(key)) fileCache.set(key, git(cwd, ["show", key], { allowFail: true }));
  return fileCache.get(key);
}
const blobCache = new Map();
function blob(cwd, rev, path) {
  const key = `${rev}:${path}`;
  if (!blobCache.has(key)) blobCache.set(key, git(cwd, ["rev-parse", "-q", "--verify", key], { allowFail: true })?.trim() || null);
  return blobCache.get(key);
}
/** Every version of `path` prod has ever had. */
const historyCache = new Map();
function prodBlobs(cwd, path) {
  if (!historyCache.has(path)) {
    const out = git(cwd, ["log", PROD, "--format=", "--raw", "--no-abbrev", "--", path], { allowFail: true }) ?? "";
    historyCache.set(path, new Set(out.split("\n").map((line) => line.split(/\s+/)[3]).filter(Boolean)));
  }
  return historyCache.get(path);
}
/** The lines of a code or CSS file that sit inside a comment. Comments get
    reworded when work is cherry-picked and revised, so their wording says
    nothing about whether the code shipped. */
const commentCache = new Map();
function commentLines(key, content) {
  if (commentCache.has(key)) return commentCache.get(key);
  const lines = new Set();
  if (/\.(m?[jt]sx?|css)$/.test(key)) {
    let inBlock = false;
    for (const raw of content.split("\n")) {
      const text = raw.trim();
      if (inBlock || /^(\/\/|\/\*|\{\/\*|\*)/.test(text)) lines.add(text);
      for (const m of text.matchAll(/\/\*|\*\//g)) inBlock = m[0] === "/*";
    }
  }
  commentCache.set(key, lines);
  return lines;
}
/** Was this line ever in prod's copy of `path`? (`git log -S`, so slow: last resort.) */
function onceInProd(cwd, path, line) {
  return Boolean(git(cwd, ["log", PROD, "-1", "--format=%h", "-S", line, "--", path], { allowFail: true })?.trim());
}

function addedLines(cwd, commit) {
  const diff = git(cwd, ["diff", "-U0", "--no-color", `${commit}^`, commit]);
  const byFile = new Map();
  const binary = new Set();
  let file = null;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) {
      file = line === "+++ /dev/null" ? null : line.slice(6);
      if (file && !byFile.has(file)) byFile.set(file, []);
    } else if (line.startsWith("Binary files ")) {
      const m = line.match(/ and b\/(.+) differ$/);
      if (m) binary.add(m[1]);
    } else if (file && line.startsWith("+") && !line.startsWith("+++")) {
      const text = line.slice(1).trim();
      if (text.length >= MIN_LINE) byFile.get(file).push(text);
    }
  }
  return { byFile, binary };
}

/** null when live; otherwise "held/total" of its surviving lines prod holds. */
function judge(cwd, commit) {
  const subject = git(cwd, ["log", "-1", "--format=%s", commit]).trim();
  if (prodSubjects.has(subject)) return null;
  const patch = git(cwd, ["diff", "--binary", `${commit}^`, commit]);
  const applies = git(cwd, ["apply", "-R", "--check", "--cached"], {
    input: patch,
    allowFail: true,
    env: { ...process.env, GIT_INDEX_FILE: prodIndex },
  });
  if (applies !== null) return null;

  const { byFile, binary } = addedLines(cwd, commit);
  let total = 0;
  let held = 0;
  for (const path of binary) {
    const mine = blob(cwd, "HEAD", path);
    if (!mine) continue; // replaced or deleted locally since
    total++;
    if (mine === blob(cwd, PROD, path) || prodBlobs(cwd, path).has(mine)) held++;
  }
  for (const [path, lines] of byFile) {
    const mine = show(cwd, "HEAD", path);
    if (mine === null) continue;
    const prod = show(cwd, PROD, path) ?? "";
    const comments = commentLines(`${cwd}:${path}`, mine);
    for (const line of lines) {
      if (!mine.includes(line)) continue; // a later local commit replaced it
      if (comments.has(line)) continue;
      total++;
      if (prod.includes(line) || onceInProd(cwd, path, line)) held++;
    }
  }
  return held === total ? null : `${held}/${total}`;
}

function report(cwd, label) {
  const commits = (git(cwd, ["cherry", PROD, "HEAD"], { allowFail: true }) ?? "")
    .split("\n")
    .filter((line) => line.startsWith("+ "))
    .map((line) => line.slice(2));
  const missing = [];
  for (const commit of commits) {
    const verdict = judge(cwd, commit);
    if (verdict) missing.push({ commit, verdict });
  }
  const status = (git(cwd, ["status", "--porcelain"]) ?? "").split("\n").filter(Boolean);
  const edited = status.filter((line) => !line.startsWith("??"));
  const untracked = status.filter((line) => line.startsWith("??"));
  if (missing.length === 0 && edited.length === 0 && untracked.length === 0) {
    if (!process.argv.includes("--quiet-clean")) console.log(`\n${label}: everything is in production.`);
    return;
  }
  console.log(`\n${label}  (${commits.length} commits git cherry calls new; ${missing.length} really aren't in production)`);
  let day = "";
  for (const { commit, verdict } of missing) {
    const [date, ...rest] = git(cwd, ["log", "-1", "--format=%ad %h %s", "--date=short", commit]).trim().split(" ");
    if (date !== day) console.log(`  ${(day = date)}`);
    console.log(`    ${rest.join(" ")}   [${verdict} of its lines in prod]`);
  }
  if (edited.length) {
    console.log("  Uncommitted edits:");
    for (const line of edited) console.log(`    ${line}`);
  }
  if (untracked.length) {
    console.log(`  Untracked (${untracked.length}):`);
    for (const line of untracked.slice(0, 15)) console.log(`    ${line}`);
    if (untracked.length > 15) console.log(`    ...and ${untracked.length - 15} more`);
  }
}

try {
  if (process.argv.includes("--all")) {
    const trees = git(root, ["worktree", "list", "--porcelain"])
      .split("\n")
      .filter((line) => line.startsWith("worktree "))
      .map((line) => line.slice(9));
    for (const tree of trees) {
      fileCache.clear();
      blobCache.clear();
      commentCache.clear();
      const branch = git(tree, ["branch", "--show-current"], { allowFail: true })?.trim() || "detached";
      report(tree, `${tree} [${branch}]`);
    }
  } else {
    report(root, `${root} [${git(root, ["branch", "--show-current"]).trim()}]`);
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
