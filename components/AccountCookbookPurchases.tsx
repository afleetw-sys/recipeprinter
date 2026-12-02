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
 * section has one link there, beside its title (Amelia, 2026-11-30: Settings
 * shouldn't compete with Projects). A book since deleted isn't listed.
 */
export function AccountCookbookPurchases({ uid, onlyIfBought = false }: { uid: string; onlyIfBought?: boolean }) {
  const [rows, setRows] = useState<Array<{ purchase: CookbookPurchase; project: PrintProjectSummary }> | null>(null);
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
        // Not caught: without the projects every purchase would look deleted
        // and the list would wrongly read empty. It says it couldn't load.
        const projects = purchases.length > 0 ? await loadPrintProjectSummaries(uid) : [];
        const byId = new Map(projects.map((project) => [project.id, project]));
        // A book since deleted can't be opened or used again, so it isn't
        // listed (Amelia, 2026-12-01).
        const listed = purchases.flatMap((purchase) => {
          const project = byId.get(purchase.projectId);
          return project ? [{ purchase, project }] : [];
        });
        if (alive) setRows(listed);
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
      {/* The link sits beside the title, not in the table (Amelia, 2026-12-01). */}
      <div className="mb-cp-2 flex items-baseline justify-between gap-cp-3">
        <h3 className="text-cp-body font-extrabold text-ink">Cookbooks</h3>
        {rows && rows.length > 0 && (
          <Link
            href="/projects?view=projects"
            className="inline-flex shrink-0 items-center gap-cp-1 text-cp-small font-bold text-ink underline-offset-2 hover:underline"
          >
            See all
            <ArrowRightIcon size={ICON_SIZE.sm} />
          </Link>
        )}
      </div>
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
          <ul className="divide-y divide-[var(--cp-line)]">
            {rows.map(({ purchase, project }) => {
              const date = boughtOn(purchase.boughtAtMs);
              return (
                <li
                  key={purchase.projectId}
                  className="flex items-baseline justify-between gap-cp-3 px-cp-4 py-cp-3 sm:px-cp-5"
                >
                  <span className="min-w-0 truncate text-cp-small font-bold text-ink">
                    {projectListTitle(project)}
                  </span>
                  {date && (
                    <span className="shrink-0 text-cp-caption text-ink-soft">
                      {purchase.gift ? "Gifted" : "Bought"} {date}
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
