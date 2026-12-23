import { isCookbookProjectUnlocked } from "@/lib/cookbookUnlocks";
import { listableLocalProjects } from "@/lib/localProjects";
import type { PrintProjectSummary } from "@/types/recipe";

/**
 * What is in this cook's library, as every surface that shows it should agree.
 *
 * `/projects` and the header's account dropdown each used to compose their
 * own answer out of the same three helpers, and disagreed, in the one
 * direction that costs money — signed in, the dropdown listed ONLY the
 * account's projects and never merged the device shelf, so a cookbook bought
 * while signed out (its unlock recorded locally against the local project id,
 * until the webhook lands or the book is adopted) appeared on `/projects` and
 * was missing from the menu. The dropdown no longer carries a projects list
 * of its own at all — it just links to `/projects` now — but the rule stays
 * here, in one place, so the same mistake can't happen again the moment a
 * second caller shows up (the dropdown's own "a cookbook is saved on this
 * device" check is exactly that second caller today).
 *
 * The rules, in one place:
 *
 * 1. Every project the account holds is listed. (An automatic sweep once hid
 *    and deleted "forks" of an old autosave bug; it also caught deliberate
 *    books, and was retired in December 2026.)
 * 2. The device shelf is a safety net, not a list of your saved work, so the
 *    only local-only thing that surfaces is a cookbook that has been PAID FOR.
 *    See `listableLocalProjects` for why that exception is not a half-measure.
 * 3. Newest first.
 *
 * `isPaidCookbook` is injected for the same reason `listableLocalProjects`
 * takes it: the real one reads a localStorage map, and a test about which
 * projects are LISTED should not have to stand that up.
 */
export function libraryProjects({
  accountProjects,
  localProjects,
  isPaidCookbook = isCookbookProjectUnlocked,
}: {
  accountProjects: readonly PrintProjectSummary[];
  /** Signed out this is the whole library; signed in it is checked against the
      account so a book held in both places is listed once. */
  localProjects: readonly PrintProjectSummary[];
  isPaidCookbook?: (projectId: string) => boolean;
}): PrintProjectSummary[] {
  const accountIds = new Set(accountProjects.map((project) => project.id));
  return [...accountProjects, ...listableLocalProjects(localProjects, accountIds, isPaidCookbook)].sort(
    (a, b) => Number(b.updatedAt ?? b.createdAt ?? 0) - Number(a.updatedAt ?? a.createdAt ?? 0),
  );
}

/**
 * What to call a library entry on screen when it has no title of its own.
 *
 * A saved project normally carries one (see `projectDisplayTitle` and the save
 * path in the workspace), so this is the floor rather than the rule. It lived
 * as the same ternary three times on `/projects` — the card's label, its title,
 * and the delete confirmation — and a fourth copy is how one of them ends up
 * saying something different from the others.
 */
export function projectListTitle(project: Pick<PrintProjectSummary, "title" | "kind">): string {
  return project.title || (project.kind === "printProject" ? "Untitled recipe cards" : "Untitled cookbook");
}

/** Where a saved project opens. */
export function savedProjectHref(id: string): string {
  return `/print?project=${encodeURIComponent(id)}`;
}

/**
 * Whether a saved project may be deleted. A cookbook someone paid for may
 * not: the purchase is kept, so its book is too (Amelia, 2026-11-30). Recipe
 * cards are never bought, and an unpaid book is the cook's to delete. A
 * project with no kind is an older cookbook.
 */
export function projectDeletable(project: Pick<PrintProjectSummary, "kind">, purchased: boolean): boolean {
  return project.kind === "printProject" || !purchased;
}

/**
 * The purchase badge on a cookbook in Your projects: "Purchased" for a bought
 * book, "Not purchased" for one that isn't. Never "Not purchased" for a Studio
 * member (Amelia, 2026-12-14): Studio holds every book, so an unbought one is
 * simply theirs and gets no badge. A book bought before Studio still says so.
 */
export function cookbookPurchaseBadge(input: {
  purchased: boolean;
  ownsStudio: boolean;
}): "purchased" | "not_purchased" | null {
  if (input.purchased) return "purchased";
  return input.ownsStudio ? null : "not_purchased";
}
