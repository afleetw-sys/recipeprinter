// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CookbookReadyDialog } from "@/components/CookbookReadyDialog";
import type { PreparedCookbookPages } from "@/lib/cookbookPdfExport";
import { COOKBOOK_PRESETS } from "@/lib/cookbookPresets";
import { wrapSpecFor } from "@/lib/coverWrap";
import {
  PHOTOS_HELP,
  PRINT_DESTINATIONS,
  getPrintDestination,
  type PrintDestinationId,
} from "@/lib/printDestinations";

afterEach(cleanup);

function renderDialog(onExport: (presetId: "hardcover-8x10" | "hardcover-us-letter" | "us-letter" | "coil-us-letter", photoFinish: "standard" | "edge") => void = () => {}) {
  return render(
    <CookbookReadyDialog
      open
      justPurchased={false}
      onClose={() => {}}
      onExport={onExport}
      onPrinterClick={() => {}}
      exportingPreset={null}
      exportError={null}
    />,
  );
}

function renderExportingDialog(
  recipeCount: number,
  exportProgress: "preparing" | "rendering-pages" | "rendering-cover" = "preparing",
) {
  return render(
    <CookbookReadyDialog
      open
      justPurchased={false}
      onClose={() => {}}
      onExport={() => {}}
      onPrinterClick={() => {}}
      exportingPreset="hardcover-8x10"
      exportProgress={exportProgress}
      exportError={null}
      recipeCount={recipeCount}
    />,
  );
}

function renderFinishedDialog() {
  const onDownloadFile = vi.fn();
  return render(
    <CookbookReadyDialog
      open
      justPurchased={false}
      onClose={() => {}}
      onExport={() => {}}
      onPrinterClick={() => {}}
      exportingPreset={null}
      exportError={null}
      lastExport={{
        presetId: "hardcover-8x10",
        files: [
          { name: "Family-Hardcover-8x10.pdf", downloadUrl: "https://storage.example/pages.pdf", role: "pages" },
          { name: "Family-Cover-Hardcover-8x10.pdf", downloadUrl: "https://storage.example/cover.pdf", role: "cover" },
        ],
      }}
      onExportAnother={() => {}}
      onDownloadFile={onDownloadFile}
    />,
  );
}

function fakePages(preset: PreparedCookbookPages["preset"] = "hardcover-8x10"): PreparedCookbookPages {
  return {
    project: { id: "book-1", sections: [] } as unknown as PreparedCookbookPages["project"],
    preset,
    file: { name: "Family-Hardcover-8x10.pdf", downloadUrl: "https://storage.example/pages.pdf", role: "pages" },
    pageCount: 148,
  };
}

function renderAwaitingCoverDialog(
  onDownloadCover: (sheet?: unknown) => void = () => {},
  preset: PreparedCookbookPages["preset"] = "hardcover-8x10",
) {
  return render(
    <CookbookReadyDialog
      open
      justPurchased={false}
      onClose={() => {}}
      onExport={() => {}}
      onPrinterClick={() => {}}
      exportingPreset={null}
      exportError={null}
      awaitingCover={fakePages(preset)}
      onDownloadCover={onDownloadCover}
      onExportAnother={() => {}}
    />,
  );
}

const pill = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
// The shortcut is a menu: open it, then pick a row. An empty id clears it.
const fillInFor = (id: string) => {
  fireEvent.click(screen.getByRole("button", { name: /fill in for/i }));
  const name = id ? getPrintDestination(id as PrintDestinationId).name : "None";
  fireEvent.click(screen.getByRole("menuitemradio", { name }));
};
const save = () => screen.getByRole("button", { name: /download pdf/i }) as HTMLButtonElement;

describe("the cookbook print dialog", () => {
  it("shows a dedicated cover-only progress view, once the interior has already downloaded", () => {
    renderExportingDialog(148, "rendering-cover");
    expect(screen.getByRole("heading", { name: "Creating your cookbook PDF" })).toBeTruthy();
    expect(screen.getByText("Creating the cover PDF").closest("li")?.getAttribute("aria-current")).toBe("step");
    expect(screen.getByRole("status").textContent).toMatch(/Sizing the cover and spine/);
    // The cover renders on its own now, as a later click, never bundled into
    // the pages steps — there is nothing here about laying out recipes.
    expect(screen.queryByText("Creating the pages PDF")).toBeNull();
    expect(screen.queryByText("Laying out your recipes")).toBeNull();
    expect(screen.getByRole("dialog").textContent).not.toMatch(/\d+%/);
  });

  it("keeps the long pages render visibly active without claiming false completion", () => {
    vi.useFakeTimers();
    try {
      renderExportingDialog(148, "rendering-pages");
      expect(screen.getByRole("status").textContent).toMatch(/Building the page layout for 148 recipes/);
      expect(screen.queryByText(/Preparing your cookbook/)).toBeNull();

      act(() => vi.advanceTimersByTime(7_000));
      expect(screen.getByText("Placing photos").closest("li")?.className).toContain("is-current");
      expect(screen.getByRole("status").textContent).toMatch(/Fitting recipe photos/);

      act(() => vi.advanceTimersByTime(14_000));
      expect(screen.getByRole("status").textContent).toMatch(/Large cookbooks can take a little longer/);
      expect(screen.getByText("Creating the pages PDF").closest("li")?.className).toContain(
        "is-current",
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("puts each repeat download at the far right of its completed file row", () => {
    renderFinishedDialog();
    expect(screen.getByRole("heading", { name: "Download started" })).toBeTruthy();
    expect(screen.getByText("Interior pages PDF downloaded").closest("li")?.className).toContain(
      "is-done",
    );
    expect(screen.getByText("Cover PDF downloaded").closest("li")?.className).toContain("is-done");
    const interior = screen.getByRole("button", { name: "Download interior pages PDF again" });
    const cover = screen.getByRole("button", { name: "Download cover PDF again" });
    expect(interior.closest("li")?.textContent).toContain("Interior pages PDF downloaded");
    expect(cover.closest("li")?.textContent).toContain("Cover PDF downloaded");
    expect(screen.queryByRole("button", { name: "Download interior again" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Download cover again" })).toBeNull();
    expect(screen.queryByRole("button", { name: /ZIP/ })).toBeNull();
    expect(screen.queryByText(/Both PDFs downloaded separately/)).toBeNull();
    expect(screen.getByRole("button", { name: "Choose another format" })).toBeTruthy();
    expect(document.querySelector(".cookbook-next__settings")).toBeNull();
  });

  it("prompts for the cover size once the interior has already downloaded", () => {
    const download = vi.fn();
    renderAwaitingCoverDialog(download);
    expect(screen.getByRole("heading", { name: "Download your cover next" })).toBeTruthy();
    expect(screen.getByText("Interior pages PDF downloaded")).toBeTruthy();
    expect(screen.getByText(/copy its required cover dimensions and spine width/i)).toBeTruthy();
    expect(screen.getByText("Cover size")).toBeTruthy();
    const coverButton = screen.getByRole("button", { name: "Download cover" }) as HTMLButtonElement;
    // Pressed before the sizes are in, it says why instead of being disabled.
    fireEvent.click(coverButton);
    expect(download).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toBeTruthy();
    const width = screen.getByLabelText("Cover width in inches") as HTMLInputElement;
    const height = screen.getByLabelText("Cover height in inches") as HTMLInputElement;
    const spine = screen.getByLabelText("Spine width in inches") as HTMLInputElement;
    expect(width.value).toBe("");
    expect(height.value).toBe("");
    expect(spine.value).toBe("");
    fireEvent.change(width, { target: { value: "19.688 inches" } });
    fireEvent.change(height, { target: { value: "12x.75" } });
    fireEvent.change(spine, { target: { value: "spine 0.938in" } });
    expect(width.value).toBe("19.688");
    expect(height.value).toBe("12.75");
    expect(spine.value).toBe("0.938");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.click(coverButton);
    expect(download).toHaveBeenCalledWith({
      widthIn: 19.688,
      heightIn: 12.75,
      spineWidthIn: 0.938,
    });
  });

  // A spiral book's cover is one fixed size with no spine (Lulu: "Spine Width:
  // 0in"), yet it was asked for width, height and spine, and the spine box
  // refused the 0 Lulu gives, so the cover could not be downloaded at all.
  // Only a cover whose spine depends on the book asks the printer's numbers.
  it("asks for a cover size only when the spine depends on the book", () => {
    for (const preset of COOKBOOK_PRESETS.filter((candidate) => candidate.wrapRequired)) {
      const download = vi.fn();
      renderAwaitingCoverDialog(download, preset.id);
      const fixed = wrapSpecFor(preset).fixedSpineIn !== undefined;
      expect(Boolean(screen.queryByLabelText("Spine width in inches")), preset.id).toBe(!fixed);
      fireEvent.click(screen.getByRole("button", { name: "Download cover" }));
      if (fixed) {
        expect(download, preset.id).toHaveBeenCalledWith(undefined);
      } else {
        expect(download, preset.id).not.toHaveBeenCalled();
      }
      cleanup();
    }
  });

  it("offers every place as an optional shortcut, with no price", () => {
    renderDialog();
    const dialog = screen.getByRole("dialog");
    expect(dialog.textContent).not.toMatch(/[$£€]|\bfrom about\b|\bcost/i);
    fireEvent.click(screen.getByRole("button", { name: /fill in for/i }));
    for (const destination of PRINT_DESTINATIONS) {
      expect(screen.getByRole("menuitemradio", { name: destination.name })).toBeTruthy();
    }
    // Optional: it starts on nothing, and the questions are all there without it.
    expect(screen.getByRole("button", { name: /fill in for/i }).textContent).toContain("Choose a printer");
    expect(screen.getByRole("radiogroup", { name: "How it will be bound" })).toBeTruthy();
  });

  it("defaults printer shortcuts to standard photos without losing printer geometry", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: /fill in for/i }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Lulu" }));
    expect(pill("Standard").checked).toBe(true);
    expect(save().disabled).toBe(false);
  });

  it("starts small: two questions, nothing explained, nothing to save yet", () => {
    renderDialog();
    // It read as a wall of text. The panel is a handful of pills until someone
    // answers, and this length is the guard against it quietly growing back.
    expect(screen.getByRole("dialog").textContent!.length).toBeLessThan(300);
    expect(screen.queryByText("Size")).toBeNull();
    expect(screen.queryByText("Photos")).toBeNull();
    // Download PDF stays pressable (docs/design-system.md, Disabled controls):
    // pressed now, it marks the binding question rather than downloading.
    expect(save().disabled).toBe(false);
    fireEvent.click(save());
    expect(document.querySelector('[data-error="book-kind"]')).not.toBeNull();
  });

  it("asks a hardcover for both its size and photo finish", () => {
    const onExport = vi.fn();
    renderDialog(onExport);
    fireEvent.click(pill("Hardcover"));
    expect(screen.getByText("Size")).toBeTruthy();
    expect(screen.getByText("Photos")).toBeTruthy();
    expect(pill("Standard").checked).toBe(true);
    // Pressed before the size is chosen, it asks for the size and exports nothing.
    fireEvent.click(save());
    expect(document.querySelector('[data-error="book-size"]')).not.toBeNull();
    expect(onExport).not.toHaveBeenCalled();
    fireEvent.click(pill("8 × 10 in"));
    expect(document.querySelector('[data-error="book-size"]')).toBeNull();
    fireEvent.click(save());
    // No printer named, so one file with the covers inside.
    expect(onExport).toHaveBeenCalledWith("hardcover-8x10", "standard", true);
  });

  it("asks a lay-flat book about its photos, and explains the answer chosen", () => {
    renderDialog();
    fireEvent.click(pill("Spiral, comb or 3-ring"));
    expect(screen.getByText("Photos")).toBeTruthy();
    expect(screen.queryByText("Size")).toBeNull();
    expect(pill("Standard").checked).toBe(true);
    expect(save().disabled).toBe(false);
    expect(screen.getByText(PHOTOS_HELP.standard)).toBeTruthy();
    fireEvent.click(pill("Edge to edge"));
    expect(screen.getByText(PHOTOS_HELP.edge)).toBeTruthy();
    expect(screen.queryByText(PHOTOS_HELP.standard)).toBeNull();
    expect(save().disabled).toBe(false);
  });

  it("fills every answer in from a destination and leaves each one open", () => {
    renderDialog();
    fillInFor("blurb");
    expect(pill("Hardcover").checked).toBe(true);
    expect(pill("8 × 10 in").checked).toBe(true);
    fillInFor("home");
    expect(pill("Spiral, comb or 3-ring").checked).toBe(true);
    expect(pill("Standard").checked).toBe(true);
    // Not a lock: change one answer and the rest stay as they were.
    fireEvent.click(pill("Edge to edge"));
    expect(pill("Edge to edge").checked).toBe(true);
    expect(save().disabled).toBe(false);
  });

  it("clears the shortcut once an answer no longer suits it, rather than leaving a stale claim", () => {
    renderDialog();
    fillInFor("home");
    fireEvent.click(pill("Edge to edge"));
    // "Fill in for Home" sitting over a file Home can't use would be a claim
    // the file doesn't back up. Resetting it is more honest than a note under
    // controls that still say "Home".
    expect(screen.getByRole("button", { name: /fill in for/i }).textContent).toContain(
      "Choose a printer",
    );
    expect(screen.queryByText(/cut off/)).toBeNull();
    // Not a lock either direction: the book itself is untouched.
    expect(pill("Edge to edge").checked).toBe(true);
    expect(save().disabled).toBe(false);
  });

  it("leaves the shortcut alone when the new answer is still a book that destination makes", () => {
    renderDialog();
    // Lulu offers both of its own books — switching between them is not a
    // disagreement, so the shortcut should survive it.
    fillInFor("lulu");
    fireEvent.click(pill("Hardcover"));
    fireEvent.click(screen.getByRole("button", { name: /fill in for/i }));
    expect(screen.getByRole("menuitemradio", { name: "Lulu" }).getAttribute("aria-checked")).toBe(
      "true",
    );
  });

  it("never calls the book a product we guessed at, whoever is printing it", () => {
    renderDialog();
    for (const destination of PRINT_DESTINATIONS) {
      fillInFor(destination.id);
      expect(screen.getByRole("dialog").textContent).not.toMatch(/spiral cookbook|hardcover book/i);
    }
  });

  it("puts the way out to the place's site under the menu once one is chosen", () => {
    renderDialog();
    expect(screen.queryByRole("button", { name: /^open /i })).toBeNull();
    fillInFor("copy-shop");
    expect(screen.getByRole("button", { name: /open staples/i })).toBeTruthy();
    fillInFor("home");
    expect(screen.queryByRole("button", { name: /^open /i })).toBeNull();
  });

  it("closes the menu when a choice is made, and on Escape", () => {
    renderDialog();
    fireEvent.click(screen.getByRole("button", { name: /fill in for/i }));
    expect(screen.getByRole("menu")).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    fillInFor("lulu");
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("hands focus back to the trigger when Tab leaves the menu, past the dialog's focus trap", () => {
    renderDialog();
    const trigger = screen.getByRole("button", { name: /fill in for/i });
    fireEvent.click(trigger);
    const rows = screen.getAllByRole("menuitemradio");
    fireEvent.keyDown(rows[0], { key: "Tab" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("keeps the answers when the shortcut is cleared", () => {
    renderDialog();
    fillInFor("blurb");
    fillInFor("");
    expect(pill("Hardcover").checked).toBe(true);
    expect(pill("8 × 10 in").checked).toBe(true);
  });

});
