// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CoverFace } from "@/components/RecipeCardPrint";
import { StudioFieldGateProvider } from "@/components/print/StudioFieldGate";
import type { CoverConfig } from "@/types/recipe";

afterEach(cleanup);

/**
 * Rewording a cover, dedication or back cover is Studio's; taking a line off
 * never is (Amelia, 2026-12-21). Without Studio the only way to lose a sample
 * line used to be deleting the whole page.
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
  it("come off without Studio, every one, and nothing asks for Studio to do it", () => {
    const { onChange, ask } = page(false);
    const removes = screen.getAllByRole("button", { name: /^Remove/ });
    expect(removes.length).toBeGreaterThanOrEqual(2);
    for (const remove of removes) fireEvent.click(remove);
    expect(ask).not.toHaveBeenCalled();
    const written = onChange.mock.calls.map(([next]) => next as CoverConfig);
    expect(written.some((next) => next.title === "")).toBe(true);
    expect(written.some((next) => next.subtitle === "")).toBe(true);
  });

  it("with Studio, are edited in place as before, with no extra ×", () => {
    page(true);
    expect(screen.queryAllByRole("button", { name: /^Remove/ })).toHaveLength(0);
  });
});
