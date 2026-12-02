// @vitest-environment jsdom
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { CookbookWelcomeDialog } from "@/components/CookbookWelcomeDialog";
import { MakeCookbookDialog } from "@/components/print/MakeCookbookDialog";
import type { CoverConfig } from "@/types/recipe";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

// A partner's cookbooks are free, but the welcome tour and "Make a cookbook"
// still quoted them a price.
test("no cookbook dialog quotes a partner a price", () => {
  const dialogs = [
    () => {
      render(
        <CookbookWelcomeDialog
          open
          cover={{} as CoverConfig}
          price="$15.99"
          hasRecipes={false}
          partner
          onStart={vi.fn()}
          onLookAround={vi.fn()}
          onClose={vi.fn()}
        />,
      );
      // The price is on the tour's last step.
      for (let i = 0; i < 3; i++) fireEvent.click(document.querySelector(".cookbook-tour__next")!);
    },
    () => {
      render(
        <MakeCookbookDialog open onClose={vi.fn()} recipeCount={3} price="$15.99" partner onMake={vi.fn()} />,
      );
    },
  ];
  for (const show of dialogs) {
    show();
    expect(document.querySelector(".cookbook-tour__price")).not.toBeNull();
    expect(document.body.textContent).not.toContain("15.99");
    cleanup();
    document.body.innerHTML = "";
  }
});
