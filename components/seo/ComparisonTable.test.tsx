// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { ComparisonTable } from "@/components/seo/ComparisonTable";
import { SEO_LANDING_PAGES } from "@/lib/seoLandingPages";

afterEach(cleanup);

/**
 * /reciscan-alternative's install row read "Yes Nothing, any browser" to a
 * screen reader and showed a tick beside it: every text cell was drawn as a
 * yes. A row of plain facts answers no yes-or-no question, so none of its
 * cells may tick or say "Yes", on any comparison page.
 */
describe("comparison table", () => {
  it("never ticks a row of plain facts", () => {
    const pages = SEO_LANDING_PAGES.filter((page) => page.comparison?.groups.some((g) => g.rows.some((r) => r.plain)));
    expect(pages.length).toBeGreaterThan(0);
    for (const page of pages) {
      const { container } = render(
        <ComparisonTable competitor={page.comparison!.competitor} groups={page.comparison!.groups} />,
      );
      const rows = page.comparison!.groups.flatMap((g) => g.rows);
      const trs = Array.from(container.querySelectorAll<HTMLTableRowElement>("tbody tr.border-t"));
      trs.forEach((tr, i) => {
        const row = rows[i];
        if (!row?.plain) return;
        for (const td of Array.from(tr.querySelectorAll<HTMLTableCellElement>("td"))) {
          expect(td.textContent, `${page.slug}: ${row.feature}`).not.toContain("Yes");
          expect(td.querySelector("svg"), `${page.slug}: ${row.feature}`).toBeNull();
        }
      });
      cleanup();
    }
  });
});
