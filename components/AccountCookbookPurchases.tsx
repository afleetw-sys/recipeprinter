"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowRightIcon, ICON_SIZE } from "@/components/icons";
import { loadCookbookPurchases, type CookbookPurchase } from "@/lib/cookbookUnlocks";
import { projectListTitle } from "@/lib/projectLibrary";
import type { PrintProjectSummary } from "@/types/recipe";

function boughtOn(ms: number | null): string | null {
  return ms === null
    ? null
    : new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(ms);
}

/**
 * The cookbooks this account has bought, under the plan in Settings'
 * Purchases: a record of what was paid for (name and day), not a second way
 * into the books. Projects is where a book is opened and worked on, so the
 * list ends in one link there (Amelia, 2026-11-30: Settings shouldn't compete
 * with Projects). A purchase whose book was since deleted still shows.
 */
export function AccountCookbookPurchases({ uid, onlyIfBought = false }: { uid: string; onlyIfBought?: boolean }) {
  const [rows, setRows] = useState<Array<{ purchase: CookbookPurchase; project: PrintProjectSummary | null }> | null>(
    null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    setFailed(false);
    void (async () => {
      try {
        const [purchases, { loadPrintProjectSummaries }] = await Promise.all([
          loadCookbookPurchases(uid),
          import("@/lib/printProjects"),
        ]);
        const projects = purchases.length > 0 ? await loadPrintProjectSummaries(uid).catch(() => []) : [];
        const byId = new Map(projects.map((project) => [project.id, project]));
        if (alive) setRows(purchases.map((purchase) => ({ purchase, project: byId.get(purchase.projectId) ?? null })));
      } catch {
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [uid]);

  // A partner's cookbooks are free, so the section only appears for one they actually paid for
  // (before the partnership); until that's known, nothing shows, so nothing appears and vanishes.
  if (onlyIfBought && (failed || rows === null || rows.length === 0)) return null;

  return (
    <div className="mt-cp-5">
      <h3 className="mb-cp-2 text-cp-body font-extrabold text-ink">Cookbooks</h3>
      <div className="rounded-xl border border-line bg-card">
        {failed ? (
          <p className="p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">We couldn&rsquo;t load your cookbooks. Try again in a moment.</p>
        ) : rows === null ? (
          <p className="p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="p-cp-4 text-cp-small text-ink-soft sm:p-cp-5">
            No cookbooks bought yet. Each cookbook you buy is listed here.
          </p>
        ) : (
          <>
            <ul className="divide-y divide-[var(--cp-line)]">
              {rows.map(({ purchase, project }) => {
                const date = boughtOn(purchase.boughtAtMs);
                return (
                  <li
                    key={purchase.projectId}
                    className="flex items-baseline justify-between gap-cp-3 px-cp-4 py-cp-3 sm:px-cp-5"
                  >
                    <span className="min-w-0 truncate text-cp-small font-bold text-ink">
                      {project ? projectListTitle(project) : "A cookbook no longer in your projects"}
                    </span>
                    {date && <span className="shrink-0 text-cp-caption text-ink-soft">Bought {date}</span>}
                  </li>
                );
              })}
            </ul>
            <div className="border-t border-line px-cp-4 py-cp-3 sm:px-cp-5">
              <Link
                href="/projects?view=projects"
                className="inline-flex items-center gap-cp-1 text-cp-small font-bold text-ink underline-offset-2 hover:underline"
              >
                See your cookbooks in Projects
                <ArrowRightIcon size={ICON_SIZE.sm} />
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
