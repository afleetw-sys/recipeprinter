// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { RecipeStackArt } from "@/components/RecipeStackArt";
import { recipeStackPicture } from "@/lib/proUpgradeCopy";

/**
 * The upgrade dialog's picture of the cook's own recipe falls back to its
 * title when there's no photo, or the photo won't load, in both layouts.
 */
describe("the recipe stack picture without a photo", () => {
  afterEach(cleanup);

  it.each(["panel", "row"] as const)("shows the title alone, with room for more (%s)", (variant) => {
    const { container } = render(
      <RecipeStackArt stack={recipeStackPicture("add_more_recipes", [{ title: "Tomato Soup" }])!} variant={variant} />,
    );
    expect(screen.getByRole("img", { name: /Tomato Soup/ })).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelectorAll("[data-stack-recipe]")).toHaveLength(1);
    expect(container.querySelectorAll("[data-open-slot]")).toHaveLength(3);
    expect(container.textContent).toContain("Tomato Soup");
  });

  it.each(["panel", "row"] as const)("drops a photo that fails to load and keeps the title (%s)", (variant) => {
    const { container } = render(
      <RecipeStackArt
        stack={recipeStackPicture("print_button", [{ title: "Soup", image: "https://example.test/x.jpg" }, { title: "Bread" }])!}
        variant={variant}
      />,
    );
    const photo = container.querySelector("img")!;
    expect(photo).toBeTruthy();
    fireEvent.error(photo);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("Soup");
    expect(container.textContent).toContain("Bread");
  });
});
