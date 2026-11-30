"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookIcon, ICON_SIZE } from "@/components/icons";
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
 * Purchases: people came to Settings looking for them (Amelia, 2026-11-30).
 * Each opens where it's made. A purchase whose book was since deleted still
 * shows, so the list is the whole record of what was bought.
 */
export function AccountCookbookPurchases({ uid }: { uid: string }) {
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
            No cookbooks bought yet. Each cookbook you buy shows up here.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--cp-line)]">
            {rows.map(({ purchase, project }) => {
              const date = boughtOn(purchase.boughtAtMs);
              const thumb = project?.coverThumbs[0];
              return (
                <li key={purchase.projectId} className="flex items-center gap-cp-3 px-cp-4 py-cp-3 sm:px-cp-5">
                  <CoverThumb src={thumb} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-cp-body font-bold text-ink">
                      {project ? projectListTitle(project) : "A cookbook no longer in your projects"}
                    </p>
                    {date && <p className="text-cp-caption text-ink-soft">Bought {date}</p>}
                  </div>
                  {project && (
                    <Link
                      href={`/print?project=${encodeURIComponent(project.id)}`}
                      className="btn btn-secondary btn-compact shrink-0"
                    >
                      Open
                    </Link>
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

/** The book's cover photo, or the book icon when there is none or it won't load. */
function CoverThumb({ src }: { src: string | undefined }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken) {
    return (
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-page text-ink-soft" aria-hidden>
        <BookIcon size={ICON_SIZE.md} />
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      referrerPolicy="no-referrer"
      onError={() => setBroken(true)}
      className="h-10 w-10 shrink-0 rounded-lg object-cover"
    />
  );
}
