"use client";

import { Switch } from "@/components/Controls";
import { useProjectMetaStore } from "@/app/print/state/stores";
import { pageFootShown } from "@/lib/recipeFields";

/**
 * A cookbook's page numbers, on or off for the whole book. The chapter name
 * beside the number goes with it: nobody wants one without the other (Amelia,
 * 2026-12-23). Stored with the book's field switches, so every page,
 * measurer and the PDF export read the same answer.
 */
export function PageNumbersField() {
  const projectMeta = useProjectMetaStore();
  return (
    <label className="recipe-design-words__switch">
      <span>Page numbers</span>
      <Switch
        label="Page numbers"
        checked={pageFootShown(projectMeta.meta.fieldSwitches)}
        onChange={projectMeta.setPageFootShown}
      />
    </label>
  );
}
