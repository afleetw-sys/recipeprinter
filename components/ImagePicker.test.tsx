// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { BookUploadsProvider, ImagePicker } from "@/components/ImagePicker";

// ImagePicker checks the deck's mobile breakpoint on mount (`useIsMobileSheet`),
// which jsdom doesn't implement.
beforeAll(() => {
  window.matchMedia =
    window.matchMedia ||
    ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
});

afterEach(cleanup);

/**
 * The deck unmounts a page's ImagePicker when it scrolls out of the active
 * window and builds a fresh instance when it scrolls back in (see PrintDeck's
 * `isActive && renderActiveControls(...)`). `openSignal` lives in the parent
 * so it survives that teardown — which means a signal the parent never clears
 * looks, to a brand-new instance, exactly like a fresh "open me" request.
 */
function ParentWithSignal({ mounted, requestedTick }: { mounted: boolean; requestedTick: number }) {
  // Mirrors app/print/page.tsx's `photoDialog` state: a tick the parent sets
  // to open the picker, and `clearPhotoDialogSignal`-style consumption that
  // resets it back to nothing once acted on.
  const [consumedTick, setConsumedTick] = useState(0);
  const effectiveSignal = requestedTick > consumedTick ? requestedTick : undefined;
  if (!mounted) return null;
  return (
    <ImagePicker
      current={undefined}
      images={[]}
      onSelect={() => {}}
      openSignal={effectiveSignal}
      onOpenSignalConsumed={() => setConsumedTick(requestedTick)}
    />
  );
}

describe("ImagePicker openSignal", () => {
  it("does not reopen on remount once the signal has been consumed", () => {
    const { rerender } = render(<ParentWithSignal mounted={true} requestedTick={1} />);
    // The signal opens the dialog the first time.
    expect(screen.queryByText("Choose an image")).not.toBe(null);

    // Scroll away: the deck unmounts this page's picker entirely.
    rerender(<ParentWithSignal mounted={false} requestedTick={1} />);
    expect(screen.queryByText("Choose an image")).toBe(null);

    // Scroll back: a brand-new ImagePicker mounts. Without clearing the
    // signal on consumption, this remount would see the same stale tick and
    // reopen the dialog even though nobody clicked anything.
    rerender(<ParentWithSignal mounted={true} requestedTick={1} />);
    expect(screen.queryByText("Choose an image")).toBe(null);
  });

  it("still opens for a genuinely new signal", () => {
    const { rerender } = render(<ParentWithSignal mounted={true} requestedTick={1} />);
    expect(screen.queryByText("Choose an image")).not.toBe(null);
    rerender(<ParentWithSignal mounted={false} requestedTick={1} />);
    rerender(<ParentWithSignal mounted={true} requestedTick={2} />);
    expect(screen.queryByText("Choose an image")).not.toBe(null);
  });
});

/**
 * Every collage-capable slot now goes through the grid unconditionally (see
 * ImagePicker's own note on why there is no single-vs-multiple switch), but a
 * cover or chapter that hasn't been touched since that change can still carry
 * a photo the OLD way — `current`, not `gridImages`. It has to read as one
 * already-ticked tile, not as if the page had no photo at all.
 */
describe("ImagePicker grid selection", () => {
  it("shows a photo stored the old way (current) as already selected", () => {
    render(
      <ImagePicker
        current="a.jpg"
        images={["a.jpg", "b.jpg"]}
        onSelect={() => {}}
        gridImages={[]}
        onGridChange={() => {}}
        openSignal={1}
        onOpenSignalConsumed={() => {}}
      />,
    );
    const tile = screen.getByLabelText("Photo 1, on the page");
    expect(tile.getAttribute("aria-pressed")).toBe("true");
  });

  it("migrates it into gridImages, rather than duplicating it, on the next tap elsewhere", () => {
    const onGridChange = vi.fn();
    render(
      <ImagePicker
        current="a.jpg"
        images={["a.jpg", "b.jpg"]}
        onSelect={() => {}}
        gridImages={[]}
        onGridChange={onGridChange}
        openSignal={1}
        onOpenSignalConsumed={() => {}}
      />,
    );
    fireEvent.click(screen.getByLabelText("Add photo 2 to collage"));
    expect(onGridChange).toHaveBeenCalledWith(["a.jpg", "b.jpg"]);
  });

  it("tapping the already-selected legacy photo keeps it, as the page's only photo", () => {
    const onGridChange = vi.fn();
    render(
      <ImagePicker
        current="a.jpg"
        images={["a.jpg", "b.jpg"]}
        onSelect={() => {}}
        gridImages={[]}
        onGridChange={onGridChange}
        openSignal={1}
        onOpenSignalConsumed={() => {}}
      />,
    );
    fireEvent.click(screen.getByLabelText("Photo 1, on the page"));
    expect(onGridChange).not.toHaveBeenCalled();
  });
});

/**
 * A recipe card's None / In card switch only says whether the card shows its
 * photo. With no photo there is nothing to show or hide, so the switch is not
 * offered at all. A cookbook page keeps its placements without a photo: they
 * decide the page layout before a photo is found.
 */
describe("ImagePicker placement without a photo", () => {
  const options = [
    { id: "none", label: "None" },
    { id: "card", label: "In card" },
  ];
  for (const placement of ["none", "card"]) {
    it(`a card with no photo offers no placement (placement ${placement})`, () => {
      render(
        <ImagePicker
          current={undefined}
          images={[]}
          onSelect={() => {}}
          placement={placement}
          placementOptions={options}
          placementBelow
          onPlacementChange={() => {}}
          openSignal={1}
        />,
      );
      expect(screen.queryByRole("group")).toBe(null);
    });
  }

  it("a card with a photo, and a cookbook page without one, still offer it", () => {
    const { unmount } = render(
      <ImagePicker
        current="https://example.com/a.jpg"
        images={["https://example.com/a.jpg"]}
        onSelect={() => {}}
        placement="card"
        placementOptions={options}
        placementBelow
        onPlacementChange={() => {}}
        openSignal={1}
      />,
    );
    expect(screen.queryByRole("group")).not.toBe(null);
    unmount();
    render(
      <ImagePicker
        current={undefined}
        images={[]}
        onSelect={() => {}}
        placement="none"
        placementOptions={options}
        onPlacementChange={() => {}}
        openSignal={1}
      />,
    );
    expect(screen.queryByRole("group")).not.toBe(null);
  });
});

/**
 * A photo the cook uploaded is never taken away by picking it again (Amelia,
 * 2026-12-03). It only had a tile while it was selected, so tapping it in a
 * cover's or chapter's picker took it off the page AND out of the picker, and
 * in a recipe's picker choosing another photo lost it for good. The book keeps
 * every upload (`BookUploadsProvider`), and each picker offers them whether or
 * not they are on the page.
 */
describe("ImagePicker keeps the cook's uploads", () => {
  function Book({ grid }: { grid: boolean }) {
    const [uploads, setUploads] = useState<string[]>([]);
    const [current, setCurrent] = useState<string | undefined>("upload.jpg");
    const [gridImages, setGridImages] = useState<string[]>(["upload.jpg"]);
    const [signal, setSignal] = useState(1);
    return (
      <BookUploadsProvider photos={uploads} onAdd={(urls) => setUploads((prev) => [...prev, ...urls])}>
        <button type="button" onClick={() => setSignal((tick) => tick + 1)}>
          reopen
        </button>
        {grid ? (
          <ImagePicker
            images={["recipe.jpg"]}
            onSelect={() => {}}
            gridImages={gridImages}
            onGridChange={setGridImages}
            openSignal={signal}
            onOpenSignalConsumed={() => {}}
          />
        ) : (
          <ImagePicker
            current={current}
            images={["recipe.jpg"]}
            onSelect={setCurrent}
            openSignal={signal}
            onOpenSignalConsumed={() => {}}
          />
        )}
      </BookUploadsProvider>
    );
  }
  const tile = (url: string) =>
    Array.from(document.querySelectorAll<HTMLButtonElement>(".image-picker__photo")).find(
      (button) => button.querySelector("img")?.getAttribute("src") === url,
    );

  it("an uploaded photo stays offered, and on the page, when it is picked again", () => {
    // A collage (cover, chapter): tapping the one photo on the page keeps it.
    render(<Book grid />);
    fireEvent.click(tile("upload.jpg")!);
    expect(tile("upload.jpg")?.getAttribute("aria-pressed")).toBe("true");
    // Taken out of a collage that has another photo, its tile stays to put back.
    fireEvent.click(tile("recipe.jpg")!);
    fireEvent.click(tile("upload.jpg")!);
    expect(tile("upload.jpg")).toBeDefined();
    expect(tile("upload.jpg")?.getAttribute("aria-pressed")).toBe("false");
    cleanup();

    // One photo (a recipe): choosing another, then reopening, still offers it.
    render(<Book grid={false} />);
    fireEvent.click(tile("recipe.jpg")!);
    fireEvent.click(screen.getByText("reopen"));
    expect(tile("upload.jpg")).toBeDefined();
  });
});
