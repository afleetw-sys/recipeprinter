// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test } from "vitest";
import { chapterSubtitleField } from "@/app/print/features/config/chapterSubtitleField";
import { PageSettings } from "@/components/print/PageSettings";
import { lineShown } from "@/lib/bookPageSamples";
import { useProjectMeta } from "@/lib/project";
import type { NavItem } from "@/lib/usePrintSheets";

/**
 * Clearing a chapter's Subtitle in the settings panel put "A few of our
 * favorites" back on the page (found 2026-12-21, after the contents heading
 * did the same): a cleared subtitle was stored as unset, and unset prints the
 * sample line in a new book. The panel also showed a blank box while the page
 * printed the sample, so there was nothing there to clear.
 *
 * The rule: the panel shows what the page prints, and clearing it takes the
 * line off the page, whether it held the cook's words or the sample.
 */

const PAGE = { kind: "divider", recipeId: "s1" } as unknown as NavItem;

function ChapterPanel() {
  const projectMeta = useProjectMeta();
  const section = projectMeta.meta.sections.find((candidate) => candidate.id === "s1");
  if (!section) return null;
  return (
    <>
      <PageSettings page={PAGE} name="Chapter" fields={[chapterSubtitleField(section, projectMeta.meta.sampleLines, projectMeta.updateSection)]} />
      <output data-testid="printed">
        {lineShown(section.subtitle, projectMeta.meta.sampleLines) ? "printed" : "off the page"}
      </output>
    </>
  );
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});
afterEach(cleanup);

test.each([
  { start: "the cook's words", subtitle: "Weeknight dinners", shows: "Weeknight dinners" },
  { start: "the sample line", subtitle: undefined, shows: "A few of our favorites" },
])("clearing a chapter subtitle that held $start takes it off the page", ({ subtitle, shows }) => {
  sessionStorage.setItem(
    "recipeprinter:project-meta:v1",
    JSON.stringify({ cookbookMode: true, sampleLines: true, sections: [{ id: "s1", title: "Dinners", subtitle, itemIds: [] }] }),
  );
  render(<ChapterPanel />);
  const field = screen.getByLabelText("Subtitle") as HTMLInputElement;
  expect(field.value).toBe(shows);
  expect(screen.getByTestId("printed").textContent).toBe("printed");

  act(() => {
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "" } });
    fireEvent.blur(field);
  });

  expect((screen.getByLabelText("Subtitle") as HTMLInputElement).value).toBe("");
  expect(screen.getByTestId("printed").textContent).toBe("off the page");
});
