// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeCustomizePanel, autoLayoutLine } from "@/components/print/ThemeCustomizePanel";
import type { AutoLayoutOutcome, RecipeLayoutChoice } from "@/lib/recipeLayoutChoice";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

afterEach(cleanup);

function renderPanel(recipeLayout: RecipeLayoutChoice, autoLayout: AutoLayoutOutcome, setRecipeLayout = () => {}) {
  render(
    <ThemeCustomizePanel
      cookbook={false}
      proMarked
      photosShown={false}
      fontScale={1}
      setFontScale={() => {}}
      photoScale={1}
      setPhotoScale={() => {}}
      artScale={1}
      setArtScale={() => {}}
      accent={null}
      setAccent={() => {}}
      posterColor={null}
      setPosterColor={() => {}}
      utensil={null}
      setUtensil={() => {}}
      recipeLayout={recipeLayout}
      setRecipeLayout={setRecipeLayout}
      autoLayout={autoLayout}
      background={false}
      setBackground={() => {}}
      titleFont={null}
      setTitleFont={() => {}}
      textFont={null}
      setTextFont={() => {}}
      template="classic"
      customized={false}
      onReset={() => {}}
      onBack={() => {}}
    />,
  );
  return screen.getByRole("radiogroup", { name: "Layout" });
}

const OUTCOMES: AutoLayoutOutcome[] = [
  { kind: "all-side", count: 1 },
  { kind: "all-side", count: 3 },
  { kind: "one-stacked-long" },
  { kind: "one-stacked-notes" },
  { kind: "all-stacked", count: 2 },
  { kind: "mixed", side: 1, stacked: 2 },
];

describe("Customize theme Layout", () => {
  it("offers Auto and Stacked, and picks the one pressed", () => {
    const pick = vi.fn();
    const group = renderPanel("auto", { kind: "none" }, pick);
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(2);
    fireEvent.click(radios[1]);
    expect(pick).toHaveBeenCalledWith("stacked");
  });

  it("says what Auto picked under the tiles, a different line for each outcome, and only while Auto is picked", () => {
    const lines = OUTCOMES.map((outcome) => autoLayoutLine(outcome));
    expect(lines.every(Boolean)).toBe(true);
    expect(new Set(lines).size).toBe(lines.length);
    expect(autoLayoutLine({ kind: "none" })).toBeNull();

    for (const outcome of OUTCOMES) {
      const group = renderPanel("auto", outcome);
      const describedBy = group.getAttribute("aria-describedby");
      expect(describedBy && document.getElementById(describedBy)?.textContent).toBe(autoLayoutLine(outcome));
      cleanup();
    }
    for (const choice of ["side", "stacked"] as const) {
      const group = renderPanel(choice, { kind: "one-stacked-long" });
      expect(group.getAttribute("aria-describedby")).toBeNull();
      cleanup();
    }
  });
});
