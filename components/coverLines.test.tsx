// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoverFace } from "@/components/RecipeCardPrint";
import { StudioFieldGateProvider } from "@/components/print/StudioFieldGate";
import type { CoverConfig } from "@/types/recipe";

afterEach(cleanup);

/**
 * A cover, dedication or back cover shows its words and nothing else. From
 * 2026-12-21 every line carried a × without Studio, to take it off for free;
 * it read as part of the page and confused people, so it's gone (Amelia,
 * 2026-12-22). Changing the lines is Studio's, and pressing one says so.
 */
const cover: CoverConfig = { title: "Our Favorite Recipes", subtitle: "Recipes worth making again and again", template: "bistro" };

function page(studio: boolean) {
  const onChange = vi.fn();
  const ask = vi.fn(() => studio);
  render(
    <StudioFieldGateProvider value={{ ask, has: () => studio, getStudio: () => {} }}>
      <CoverFace cover={cover} side="front" template="bistro" showDecoration={false} inlineEdit={{ cover, onChange }} />
    </StudioFieldGateProvider>,
  );
  return { onChange, ask };
}

describe("a cover's lines", () => {
  it.each([false, true])("carry no × (Studio: %s)", (studio) => {
    page(studio);
    expect(screen.getByText("Our Favorite Recipes")).toBeTruthy();
    expect(screen.queryAllByRole("button", { name: /^Remove/ })).toHaveLength(0);
  });

  it("ask for Studio when pressed without it, and change nothing", () => {
    const { onChange, ask } = page(false);
    fireEvent.click(screen.getByText("Our Favorite Recipes"));
    expect(ask).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });
});
