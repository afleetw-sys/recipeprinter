"use client";

import { Checkbox } from "@/components/Controls";
import { useProjectMetaStore } from "@/app/print/state/stores";
import { extraPrinted, type PrintedExtraId } from "@/lib/recipeFields";

/**
 * The words the app prints on its own, each one the cook can switch off for
 * the whole book (Amelia, 2026-12-21: "we can't force them to keep
 * anything"). Stored with the book's field switches, so every card, page,
 * measurer and the PDF export read the same answer (lib/recipeFields
 * `PrintedExtraId`).
 *
 * A cookbook gets all three; recipe cards only "continued", the one a card
 * prints. Checkboxes only: the caller puts them in its own group. `except`
 * leaves out one the caller offers another way (Recipe design's run-on
 * words carry "continued" on their eyes).
 */
const LABELS: Record<PrintedExtraId, string> = {
  pageNumbers: "Page numbers",
  runningHeader: "Chapter name beside the page number",
  continued: "\u201cContinued\u201d where a recipe runs over",
};

export function PrintedExtrasFields({ cookbook, except = [] }: { cookbook: boolean; except?: PrintedExtraId[] }) {
  const projectMeta = useProjectMetaStore();
  const switches = projectMeta.meta.fieldSwitches;
  const ids = (cookbook ? (["pageNumbers", "runningHeader", "continued"] as PrintedExtraId[]) : (["continued"] as PrintedExtraId[])).filter(
    (id) => !except.includes(id),
  );
  return (
    <>
      {ids.map((id) => (
        <Checkbox
          key={id}
          label={LABELS[id]}
          checked={extraPrinted(switches, id)}
          onChange={(event) => projectMeta.setFieldShown(id, event.target.checked, cookbook)}
        />
      ))}
    </>
  );
}
