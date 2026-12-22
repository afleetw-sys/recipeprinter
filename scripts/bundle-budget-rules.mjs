/**
 * The rules `scripts/bundle-budget.mjs` applies to a build's first-load JavaScript, kept pure so
 * they are tested (scripts/bundle-budget-rules.test.mjs).
 *
 * Two rules, both in gzipped kB and never rounded:
 *  - jump: a pull request may not add more than `jumpKb` to any page that production has. This is
 *    what the check is for: a heavy library, or a dialog or other on-demand UI loaded up front
 *    instead of with `next/dynamic` (release F, docs/engineering-roadmap.md).
 *  - ceiling: no page goes over its ceiling. A backstop with real room, moved on purpose.
 */

/** Each page's first-load size in kB: its own scripts plus the shared layout's, each file once. */
export function routeSizes(pages, gzippedBytes) {
  const scripts = (files) => (files ?? []).filter((file) => file.endsWith(".js"));
  const layout = scripts(pages["/layout"]);
  const sizes = {};
  for (const [route, files] of Object.entries(pages)) {
    if (!route.endsWith("/page")) continue;
    const all = new Set([...scripts(files), ...layout]);
    let bytes = 0;
    for (const file of all) bytes += gzippedBytes(file);
    sizes[route] = bytes / 1024;
  }
  return sizes;
}

/**
 * @param {object} input
 * @param {Record<string, number>} input.sizes  this build, kB per route
 * @param {Record<string, number> | null} input.baseline  production's build, or null if unknown
 * @param {Record<string, number>} input.ceilings
 * @param {number} input.defaultCeiling
 * @param {number} input.jumpKb
 * @param {Record<string, string>} input.allowedJumps  branch -> why it may jump
 * @param {string} [input.branch]
 */
export function checkBundle({ sizes, baseline, ceilings, defaultCeiling, jumpKb, allowedJumps, branch }) {
  const jumpAllowed = Boolean(branch && allowedJumps[branch]);
  const rows = [];
  const failures = [];
  for (const [route, kb] of Object.entries(sizes)) {
    const ceiling = ceilings[route] ?? defaultCeiling;
    const baseKb = baseline && route in baseline ? baseline[route] : null;
    const delta = baseKb === null ? null : kb - baseKb;
    rows.push({ route, kb, baseKb, delta, ceiling });
    if (kb > ceiling) failures.push({ route, kind: "ceiling", kb, ceiling });
    if (delta !== null && delta > jumpKb && !jumpAllowed) failures.push({ route, kind: "jump", kb, baseKb, delta });
  }
  rows.sort((a, b) => b.kb - a.kb);
  return { rows, failures, jumpAllowed };
}
