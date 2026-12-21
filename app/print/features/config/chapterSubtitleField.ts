import type { PageField } from "@/components/print/PageSettings";
import { SAMPLE_LINES, lineShown } from "@/lib/bookPageSamples";

/**
 * The settings panel's Subtitle field for a chapter opener. It shows what the
 * page prints, the sample line included, and clearing it stores "" (taken off
 * the page): unset would print the sample again (lib/bookPageSamples.ts).
 */
export function chapterSubtitleField(
  section: { id: string; subtitle?: string },
  sampleLines: boolean | undefined,
  updateSection: (sectionId: string, patch: { subtitle?: string }) => void,
): PageField {
  const sample = section.subtitle === undefined && lineShown(undefined, sampleLines);
  return {
    id: "subtitle",
    label: "Subtitle",
    value: sample ? SAMPLE_LINES.subtitle : (section.subtitle ?? ""),
    onCommit: (v) => updateSection(section.id, { subtitle: v }),
  };
}
