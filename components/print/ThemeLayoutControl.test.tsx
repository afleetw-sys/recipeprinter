// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ThemeCustomizePanel } from "@/components/print/ThemeCustomizePanel";
import { autoLooksStacked, type AutoLayoutOutcome, type RecipeLayoutChoice } from "@/lib/recipeLayoutChoice";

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
  return screen.getByRole("radiogroup", { name: "Ingredients and steps" });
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
  it("offers Auto, Side by side and Stacked, and picks the one pressed", () => {
    const pick = vi.fn();
    const group = renderPanel("auto", { kind: "none" }, pick);
    const radios = within(group).getAllByRole("radio");
    expect(radios).toHaveLength(3);
    fireEvent.click(radios[1]);
    expect(pick).toHaveBeenCalledWith("side");
    fireEvent.click(radios[2]);
    expect(pick).toHaveBeenCalledWith("stacked");
  });

  it("explains Auto under the tiles only while Auto is picked, and pictures what most recipes got", () => {
    for (const outcome of OUTCOMES) {
      const group = renderPanel("auto", outcome);
      expect(group.getAttribute("aria-describedby")).not.toBeNull();
      const autoTile = within(group).getAllByRole("radio")[0].closest("label")!;
      expect(autoTile.querySelector(".recipe-layout-preview__body--stacked") !== null, outcome.kind).toBe(autoLooksStacked(outcome));
      cleanup();
    }
    for (const choice of ["side", "stacked"] as const) {
      const group = renderPanel(choice, { kind: "one-stacked-long" });
      expect(group.getAttribute("aria-describedby")).toBeNull();
      cleanup();
    }
  });
});
